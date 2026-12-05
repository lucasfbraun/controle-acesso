// Aplica o pacote de atualização assinado deixado pelo servidor em data/atualizacao/pendente.sipre.
// Roda como ROOT pela unidade systemd sipre-atualizar.service (disparada por sipre-atualizar.path).
//
// 1. confere a assinatura com a chave pública de /etc/sipre/chave-publica (o serviço não consegue alterá-la)
//    e recusa pacotes que não sejam mais novos que o instalado (sem "voltar versão" por pacote antigo);
// 2. guarda o programa atual em .anterior/, coloca o novo, ajusta permissões, roda linux/pos-atualizacao.sh (se vier);
// 3. reinicia o serviço e espera ele responder; se não responder em 90 s, restaura a versão anterior.
// data/, config.json e node/ nunca são tocados. Resultado em data/atualizacao/estado.json (visto no admin).
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, renameSync, readdirSync, chownSync, chmodSync, statSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { abrirPacote, lerBuild, ENTRADAS } from '../src/atualizacao-formato.js';

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const agora = () => new Date().toISOString();

/** Troca o programa em `destino` pelo do pacote. Funções externas injetáveis (testes). */
export async function aplicar({ destino, chavePublica, reiniciar, saudavel, ajustarPermissoes = () => {}, posAtualizacao = () => {}, log = console.log }) {
  const dirAt = join(destino, 'data', 'atualizacao');
  const pendente = join(dirAt, 'pendente.sipre');
  const estadoArq = join(dirAt, 'estado.json');
  if (!existsSync(pendente)) return null;
  const processando = join(dirAt, 'processando.sipre');
  renameSync(pendente, processando); // tira do caminho vigiado (não dispara de novo)
  const anterior = existsSync(join(destino, 'BUILD')) ? lerBuild(readFileSync(join(destino, 'BUILD'), 'utf8')) : { versao: null, build: null };
  const estado = (e) => { writeFileSync(estadoArq, JSON.stringify({ ...e, de: anterior, em: agora() }, null, 2)); return e; };
  let pacote;
  try {
    pacote = abrirPacote(readFileSync(processando), chavePublica);
    if (anterior.build && pacote.build <= anterior.build) throw new Error(`pacote ${pacote.build} não é mais novo que o instalado ${anterior.build}`);
  } catch (e) {
    rmSync(processando, { force: true });
    log(`[atualização] recusada: ${e.message}`);
    return estado({ situacao: 'recusada', erro: e.message });
  }
  const nova = join(destino, '.nova'), velha = join(destino, '.anterior');
  rmSync(nova, { recursive: true, force: true }); rmSync(velha, { recursive: true, force: true });
  for (const [c, buf] of pacote.arquivos) { const alvo = join(nova, ...c.split('/')); mkdirSync(dirname(alvo), { recursive: true }); writeFileSync(alvo, buf); }
  if (!existsSync(join(nova, 'BUILD'))) writeFileSync(join(nova, 'BUILD'), JSON.stringify({ versao: pacote.versao, build: pacote.build }));
  ajustarPermissoes(nova);
  mkdirSync(velha);
  const trocar = (de, para) => { for (const e of ENTRADAS) if (existsSync(join(de, e))) renameSync(join(de, e), join(para, e)); };
  const voltar = async (motivo) => {
    log(`[atualização] ${motivo}: restaurando ${anterior.versao || 'versão anterior'}`);
    for (const e of ENTRADAS) rmSync(join(destino, e), { recursive: true, force: true });
    trocar(velha, destino);
    try { await reiniciar(); } catch {}
    return estado({ situacao: 'revertida', versao: pacote.versao, build: pacote.build, erro: motivo });
  };
  trocar(destino, velha);
  trocar(nova, destino);
  rmSync(nova, { recursive: true, force: true });
  log(`[atualização] ${anterior.versao || '?'} → ${pacote.versao} (${pacote.build}) instalada; reiniciando o serviço`);
  try {
    if (existsSync(join(destino, 'linux', 'pos-atualizacao.sh'))) posAtualizacao(join(destino, 'linux', 'pos-atualizacao.sh'));
    await reiniciar();
    if (!(await saudavel())) return await voltar('o servidor não respondeu após a atualização');
  } catch (e) { return await voltar(e.message); } finally { rmSync(processando, { force: true }); }
  log('[atualização] concluída');
  return estado({ situacao: 'aplicada', versao: pacote.versao, build: pacote.build });
}

// ---------------- Execução como serviço (root) ----------------
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const destino = process.env.SIPRE_DESTINO || '/opt/sipre';
  const chavePublica = readFileSync(process.env.SIPRE_CHAVE_PUBLICA || '/etc/sipre/chave-publica', 'utf8').trim();
  let porta = 3000;
  try { porta = JSON.parse(readFileSync(join(destino, 'config.json'), 'utf8')).servidor?.porta || 3000; } catch {}
  const conta = (() => { try { return execFileSync('id', ['-u', 'sipre'], { encoding: 'utf8' }).trim(); } catch { return null; } })();
  const grupo = (() => { try { return execFileSync('id', ['-g', 'sipre'], { encoding: 'utf8' }).trim(); } catch { return null; } })();
  const permissoes = (raiz) => { // código: root:sipre, 750/640 (o usuário da tela não lê)
    const andar = (p) => {
      const s = statSync(p);
      if (grupo) chownSync(p, 0, Number(grupo));
      if (s.isDirectory()) { chmodSync(p, 0o750); for (const f of readdirSync(p)) andar(join(p, f)); }
      else chmodSync(p, p.endsWith('.sh') ? 0o750 : 0o640);
    };
    for (const f of readdirSync(raiz)) andar(join(raiz, f));
  };
  const r = await aplicar({
    destino, chavePublica, ajustarPermissoes: permissoes,
    posAtualizacao: (sh) => execFileSync('bash', [sh], { stdio: 'inherit', timeout: 180_000 }),
    reiniciar: async () => execFileSync('systemctl', ['restart', 'sipre'], { stdio: 'inherit' }),
    saudavel: async () => {
      for (let i = 0; i < 45; i++) {
        await esperar(2000);
        try { if ((await fetch(`http://127.0.0.1:${porta}/api/identidade`)).ok) return true; } catch {}
      }
      return false;
    },
  });
  if (r && conta) { try { chownSync(join(destino, 'data', 'atualizacao', 'estado.json'), Number(conta), Number(grupo)); } catch {} }
  // Scripts e ícone da tela ficam fora do /opt/sipre (legíveis pelo usuário da tela): renova a cópia
  if (r?.situacao === 'aplicada' || r?.situacao === 'revertida') {
    try {
      for (const [f, modo] of [['abrir-painel.sh', 0o755], ['abrir-admin.sh', 0o755], ['sipre.png', 0o644]]) {
        const de = join(destino, 'linux', f);
        if (existsSync(de)) { mkdirSync('/usr/local/lib/sipre', { recursive: true }); writeFileSync(join('/usr/local/lib/sipre', f), readFileSync(de)); chmodSync(join('/usr/local/lib/sipre', f), modo); }
      }
    } catch (e) { console.log('[atualização] aviso: scripts da tela não renovados: ' + e.message); }
  }
  try { unlinkSync(join(destino, 'data', 'atualizacao', 'processando.sipre')); } catch {}
  process.exit(r && r.situacao !== 'aplicada' ? 1 : 0);
}
