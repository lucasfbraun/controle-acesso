// Diagnóstico: verificação do ambiente real (somente leitura) e execução dos testes automatizados.
// Os testes rodam em um servidor isolado (banco, configuração e pastas temporários), sem tocar nos dados reais.
import { spawn, execFile } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, statfsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { platform } from 'node:os';
import { db, getEstado } from './db.js';
import { config, RAIZ, DIR_DADOS, lerJsonSeguro } from './config.js';
import { FUNCIONALIDADES } from './funcionalidades.js';
import { statusDispositivos } from './dispositivos.js';
import { resumoLicencas, licenciamentoConfigurado, tipoLicenciamento, codigoInstalacao } from './licencas.js';
import { obterConfigBackup, situacaoPasta, backupConfigurado } from './backup.js';
import { obterRetencao } from './retencao.js';
import { conferirSenha } from './auth.js';

const ARQ_ULTIMO = join(DIR_DADOS, 'diagnostico-testes.json');
const fmtData = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR') : '—');
const espacoLivre = (caminho) => { try { const s = statfsSync(caminho); return s.bavail * s.bsize; } catch { return null; } };
const gb = (b) => (b / 1024 ** 3).toFixed(1) + ' GB';

/** Linux: estado do serviço systemd "sipre" (instalador/linux/instalar.sh). */
function servicoLinux() {
  return new Promise((ok) => execFile('systemctl', ['is-active', 'sipre'], { timeout: 5000, encoding: 'utf8' }, (e, saida) => ok(String(saida || '').trim() || null)));
}

function servicoWindows() {
  if (platform() === 'linux') return servicoLinux();
  if (platform() !== 'win32') return Promise.resolve(null);
  return new Promise((ok) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "$t = Get-ScheduledTask -TaskName 'RetiradaEscolar' -ErrorAction SilentlyContinue; if ($t) { $t.State } else { 'ausente' }"],
    { timeout: 8000, encoding: 'utf8' }, (e, saida) => ok(e ? null : String(saida).trim()));
  });
}

/** Verificações rápidas do ambiente em uso. Não altera nada. */
export async function verificarSistema() {
  const itens = [];
  const add = (funcionalidade, nome, status, detalhe) => itens.push({ funcionalidade, nome, status, detalhe });

  // Banco de dados
  const integridade = db.prepare('PRAGMA quick_check').get();
  const okBanco = Object.values(integridade)[0] === 'ok';
  add('—', 'Integridade do banco de dados', okBanco ? 'ok' : 'erro', okBanco ? 'Sem problemas (PRAGMA quick_check)' : JSON.stringify(integridade));
  const livreDados = espacoLivre(DIR_DADOS);
  if (livreDados !== null) add('—', 'Espaço livre no disco dos dados', livreDados < 1024 ** 3 ? 'alerta' : 'ok', `${gb(livreDados)} livres em ${DIR_DADOS}`);

  // Leitores e licenças
  const s = statusDispositivos();
  if (!s.total) add('F15', 'Leitores cadastrados', 'alerta', 'Nenhum leitor cadastrado');
  else if (!s.ativos) add('F17', 'Leitores conectados', 'erro', `Nenhum leitor ativo: ${s.dispositivos.map((d) => `${d.nome} (${d.situacao})`).join('; ')}`);
  else {
    const fora = s.dispositivos.filter((d) => d.situacao !== 'conectado' && d.situacao !== 'pausado');
    add('F17', 'Leitores conectados', fora.length ? 'erro' : 'ok',
      `${s.conectados} de ${s.ativos} ativo(s) conectado(s)` + (fora.length ? ` · com problema: ${fora.map((d) => `${d.nome} (${d.situacao}${d.erro ? ': ' + d.erro : ''})`).join('; ')}` : ''));
  }
  const lic = resumoLicencas();
  add('F14', 'Licenças', lic.inativas ? 'erro' : 'ok',
    `${lic.total} ativa(s), ${lic.emUso} em uso, ${lic.disponiveis} disponível(is)` + (lic.inativas ? `, ${lic.inativas} inativa(s) — contate o fornecedor` : ''));
  add('F31', 'Licenciamento configurado', licenciamentoConfigurado() ? 'ok' : 'erro',
    licenciamentoConfigurado() ? ({ escola: 'Chave pública Ed25519 (só confere tokens)', fornecedor: 'Chave Ed25519 do fornecedor (gera tokens)', legado: 'Chave legada HMAC (CA1): migre para Ed25519 com npm run licenca:configurar' }[tipoLicenciamento()]) + ` · código da instalação ${codigoInstalacao()}` : 'Execute npm run licenca:configurar');

  // Sincronização com os leitores
  const sync = db.prepare(`SELECT sync_status, COUNT(*) AS n FROM responsaveis WHERE sync_status NOT IN ('remover', 'excluido') GROUP BY sync_status`).all();
  const nErro = sync.find((x) => x.sync_status === 'erro')?.n || 0;
  const nPend = sync.find((x) => x.sync_status === 'pendente')?.n || 0;
  add('F16', 'Pessoas sincronizadas com os leitores', nErro || nPend ? 'alerta' : 'ok',
    nErro || nPend ? `${nErro} com erro, ${nPend} pendente(s) — veja a coluna "Leitor" nos cadastros` : 'Todas sincronizadas');

  // Backup
  const bk = obterConfigBackup();
  if (!backupConfigurado()) add('F25', 'Backup configurado', 'erro', 'Execute npm run backup:configurar -- <senha>');
  else {
    const sp = situacaoPasta(bk.pasta); // não cria nada
    const pastaOk = sp.gravavel;
    add('F25', 'Pasta de backup', pastaOk ? 'ok' : sp.existe ? 'erro' : 'alerta',
      `${sp.caminho}${pastaOk ? ' (gravável)' : sp.existe ? ' — sem permissão de escrita' : ' — ainda não existe (será criada no próximo backup)'}`);
    const livreBk = pastaOk ? espacoLivre(bk.pasta) : null;
    if (livreBk !== null) add('F25', 'Espaço livre na pasta de backup', livreBk < 1024 ** 3 ? 'alerta' : 'ok', gb(livreBk));
    const horasUltimo = bk.ultimo ? (Date.now() - new Date(bk.ultimo)) / 3600_000 : null;
    const limite = bk.periodicidade === 'intervalo' ? bk.intervaloHoras * 2 : bk.periodicidade === 'semanal' ? 24 * 8 : 26;
    add('F25', 'Backup automático', !bk.ativo ? 'alerta' : horasUltimo === null || horasUltimo > limite ? 'erro' : 'ok',
      !bk.ativo ? 'Desligado — ative em Admin → Backup' : `Último: ${fmtData(bk.ultimo)} · próximo: ${fmtData(bk.proximo)}${bk.ultimoErro ? ' · último erro: ' + bk.ultimoErro : ''}`);
    if (pastaOk && /^[a-z]:\\/i.test(bk.pasta) && bk.pasta.toLowerCase().startsWith(RAIZ.slice(0, 3).toLowerCase())) {
      add('F25', 'Backup em outro disco', 'alerta', 'A pasta de backup está no mesmo disco do sistema; prefira disco externo ou pasta sincronizada');
    }
  }

  // Acesso
  const trocar = db.prepare('SELECT COUNT(*) AS n FROM usuarios WHERE trocar_senha = 1 AND oculto = 0 AND ativo = 1').get().n;
  add('F63', 'Modo demonstração', getEstado('modo_demonstracao') === '1' ? 'alerta' : 'ok', getEstado('modo_demonstracao') === '1' ? 'Ligado: o painel permite apagar passagens. Na escola, desligue em Diagnóstico → Modo demonstração' : 'Desligado');
  add('F02', 'Senhas a trocar', trocar ? 'alerta' : 'ok', trocar ? `${trocar} usuário(s) ainda com senha inicial ou redefinida` : 'Nenhum');
  const comPadrao = db.prepare('SELECT login, senha_hash FROM usuarios WHERE oculto = 0 AND ativo = 1').all().filter((u) => conferirSenha(config.admin.senha, u.senha_hash));
  if (comPadrao.length) add('F02', 'Senha inicial do sistema em uso', 'erro', `Usuário(s) com a senha do config.json: ${comPadrao.map((u) => u.login).join(', ')}`);

  // LGPD
  const semTermo = db.prepare("SELECT COUNT(*) AS n FROM responsaveis WHERE consentimento_em IS NULL AND sync_status NOT IN ('remover', 'excluido')").get().n;
  add('F28', 'Termos de consentimento', semTermo ? 'alerta' : 'ok', semTermo ? `${semTermo} pessoa(s) sem termo registrado` : 'Todas as pessoas com termo');
  const ret = obterRetencao();
  const horasRet = ret.ultimaExecucao ? (Date.now() - new Date(ret.ultimaExecucao)) / 3600_000 : null;
  add('F27', 'Retenção de dados', horasRet !== null && horasRet < 7 ? 'ok' : 'alerta',
    `${ret.mesesHistorico} meses de histórico, ${ret.diasFotosEventos} dias de fotos · última limpeza: ${fmtData(ret.ultimaExecucao)}`);

  // Implantação
  add('F40', 'HTTPS na rede local', config.https?.ativo ? 'ok' : config.https?.pfx ? 'erro' : 'alerta',
    config.https?.ativo ? `Ativo na porta ${config.https.porta || 3443}`
      : config.https?.pfx ? `Configurado, mas não está funcionando${config.https.erro ? ': ' + config.https.erro : ''} (veja o certificado e a porta)`
        : 'Não configurado (npm run https:configurar) — necessário para webcam em outros computadores');
  const svc = await servicoWindows();
  const supervisor = existsSync(join(DIR_DADOS, 'supervisor.pid'));
  if (svc !== null) {
    const okSvc = svc === 'Ready' || svc === 'Running' || svc === 'active';
    add('F39', 'Início automático', okSvc || supervisor ? 'ok' : 'alerta',
      okSvc ? (svc === 'active' ? 'Serviço systemd "sipre": ativo' : `Serviço do Windows: ${svc}`) : supervisor ? `Supervisor em execução (atalho/inicialização)${svc !== 'ausente' ? ` · serviço: ${svc}` : ''}`
        : svc === 'ausente' ? 'Sem serviço e sem supervisor: use instalar-atalhos.bat ou npm run servico:instalar'
          : platform() === 'linux' ? `Serviço systemd "sipre" em estado ${svc} (instale com instalar.sh do pacote Linux)` : `Serviço do Windows em estado ${svc}`);
  }

  const resumo = { ok: itens.filter((i) => i.status === 'ok').length, alerta: itens.filter((i) => i.status === 'alerta').length, erro: itens.filter((i) => i.status === 'erro').length };
  return { executadoEm: new Date().toISOString(), resumo, itens };
}

// ---------------- Testes automatizados ----------------
let emExecucao = null;

/**
 * Interpreta a saída TAP do node --test.
 * - inclui subtestes (indentados), para que um [Fxx] falhando dentro de outro teste seja contado;
 * - "# SKIP" vira pulado (não conta como aprovado); "# TODO" que falha não reprova;
 * - captura mensagens de erro em YAML de várias linhas (error: |-).
 */
export function interpretarTap(saida) {
  const linhas = saida.split(/\r?\n/);
  const testes = [];
  for (let i = 0; i < linhas.length; i++) {
    const m = /^(\s*)(not )?ok \d+ - (.+?)(?:\s+#\s*(SKIP|TODO)\b.*)?$/i.exec(linhas[i]);
    if (!m) continue;
    const nivel = m[1].length;
    const diretiva = (m[4] || '').toUpperCase();
    const t = { nome: m[3].trim(), nivel, ok: !m[2], pulado: diretiva === 'SKIP', todo: diretiva === 'TODO',
      ids: [...m[3].matchAll(/\[(F\d{2})\]/g)].map((x) => x[1]), duracaoMs: null, erro: null };
    if (t.todo) t.ok = true;
    // bloco YAML do teste: linhas mais indentadas até o "..."
    for (let j = i + 1; j < linhas.length; j++) {
      const l = linhas[j];
      if (/^\s*\.\.\.\s*$/.test(l) || /^(\s*)(not )?ok \d+ - /.test(l)) break;
      const d = /^\s+duration_ms:\s*([\d.]+)/.exec(l); if (d) t.duracaoMs = Math.round(Number(d[1]));
      const e = /^(\s+)error:\s*(.*)$/.exec(l);
      if (e && !t.erro) {
        let msg = e[2].trim();
        if (/^[|>][-+]?$/.test(msg)) { // bloco de várias linhas
          const ind = e[1].length;
          const partes = [];
          for (let k = j + 1; k < linhas.length && (linhas[k].match(/^\s*/)[0].length > ind || !linhas[k].trim()); k++) partes.push(linhas[k].trim());
          msg = partes.filter(Boolean).join(' ');
        }
        t.erro = msg.replace(/^'|'$/g, '');
      }
      if (/^\s+(expected|actual):/.test(l) && t.erro) t.erro += ' · ' + l.trim();
    }
    testes.push(t);
  }
  return testes;
}

export function coberturaFuncionalidades(testes = []) {
  return FUNCIONALIDADES.map((f) => {
    const relacionados = testes.filter((t) => t.ids.includes(f.id));
    const executados = relacionados.filter((t) => !t.pulado);
    const status = !relacionados.length ? (f.validacaoManual ? 'manual' : 'sem_teste')
      : executados.some((t) => !t.ok) ? 'falhou' : !executados.length ? 'pulado' : 'passou';
    return { ...f, testes: relacionados.length, status };
  });
}

export function ultimoResultado() {
  return lerJsonSeguro(ARQ_ULTIMO, null);
}

/** Executa npm test (servidor isolado). Uma execução por vez. */
export function executarTestes() {
  if (emExecucao) return emExecucao;
  const inicio = Date.now();
  emExecucao = new Promise((resolver) => {
    const env = { ...process.env };
    delete env.DIR_DADOS; delete env.CONFIG; delete env.PORTA; // o teste cria os seus
    const arquivos = readdirSync(join(RAIZ, 'test')).filter((f) => f.endsWith('.test.js')).map((f) => join('test', f));
    const filho = spawn(process.execPath, ['--no-warnings=ExperimentalWarning', '--test', '--test-reporter=tap', ...arquivos], { cwd: RAIZ, env, windowsHide: true });
    let saida = '';
    filho.stdout.on('data', (d) => { saida += d; });
    filho.stderr.on('data', (d) => { saida += d; });
    let esgotado = false;
    const limite = setTimeout(() => {
      esgotado = true;
      // No Windows, kill() não encerra os filhos (servidor do teste): encerra a árvore inteira.
      if (platform() === 'win32') execFile('taskkill', ['/PID', String(filho.pid), '/T', '/F'], () => {});
      else filho.kill('SIGKILL');
    }, 5 * 60_000);
    filho.on('close', (codigo) => {
      clearTimeout(limite);
      const todos = interpretarTap(saida);
      const principais = todos.filter((t) => t.nivel === 0);
      const r = {
        executadoEm: new Date(inicio).toISOString(), duracaoMs: Date.now() - inicio, codigoSaida: codigo, tempoEsgotado: esgotado,
        total: principais.length, passou: principais.filter((t) => t.ok && !t.pulado).length,
        falhou: principais.filter((t) => !t.ok).length, pulados: principais.filter((t) => t.pulado).length,
        // execução com problema mesmo sem falha listada (ex.: erro de sintaxe em um arquivo de teste)
        execucaoComErro: esgotado || (codigo !== 0 && !principais.some((t) => !t.ok)),
        testes: todos, saidaResumida: esgotado || codigo !== 0 || !principais.length ? saida.slice(-4000) : null,
      };
      try { writeFileSync(ARQ_ULTIMO, JSON.stringify(r, null, 2)); } catch {}
      emExecucao = null;
      resolver(r);
    });
  });
  return emExecucao;
}

export const testesEmExecucao = () => !!emExecucao;
