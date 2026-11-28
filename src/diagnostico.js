// Diagnóstico: verificação do ambiente real (somente leitura) e execução dos testes automatizados.
// Os testes rodam em um servidor isolado (banco, configuração e pastas temporários), sem tocar nos dados reais.
import { spawn, execFile } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, statfsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { platform } from 'node:os';
import { db, getEstado } from './db.js';
import { config, RAIZ, DIR_DADOS } from './config.js';
import { FUNCIONALIDADES } from './funcionalidades.js';
import { statusDispositivos } from './dispositivos.js';
import { resumoLicencas, licenciamentoConfigurado } from './licencas.js';
import { obterConfigBackup, verificarPasta, backupConfigurado } from './backup.js';
import { obterRetencao } from './retencao.js';
import { conferirSenha } from './auth.js';

const ARQ_ULTIMO = join(DIR_DADOS, 'diagnostico-testes.json');
const fmtData = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR') : '—');
const espacoLivre = (caminho) => { try { const s = statfsSync(caminho); return s.bavail * s.bsize; } catch { return null; } };
const gb = (b) => (b / 1024 ** 3).toFixed(1) + ' GB';

function servicoWindows() {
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
  else {
    const fora = s.dispositivos.filter((d) => d.situacao !== 'conectado' && d.situacao !== 'pausado');
    add('F17', 'Leitores conectados', fora.length ? 'erro' : 'ok',
      `${s.conectados} de ${s.ativos} ativo(s) conectado(s)` + (fora.length ? ` · com problema: ${fora.map((d) => `${d.nome} (${d.situacao}${d.erro ? ': ' + d.erro : ''})`).join('; ')}` : ''));
  }
  const lic = resumoLicencas();
  const diasVenc = lic.proximoVencimento ? Math.ceil((new Date(lic.proximoVencimento + 'T23:59:59') - new Date()) / 86400000) : null;
  add('F14', 'Licenças', lic.vencidas ? 'erro' : diasVenc !== null && diasVenc <= 30 ? 'alerta' : 'ok',
    `${lic.total} válida(s), ${lic.emUso} em uso, ${lic.disponiveis} disponível(is)` + (lic.vencidas ? `, ${lic.vencidas} vencida(s)` : '')
    + (diasVenc !== null ? ` · próximo vencimento em ${diasVenc} dia(s)` : ''));
  add('F31', 'Licenciamento configurado', licenciamentoConfigurado() ? 'ok' : 'erro',
    licenciamentoConfigurado() ? 'Chave de assinatura presente no config.json' : 'Execute npm run licenca:configurar');

  // Sincronização com os leitores
  const sync = db.prepare(`SELECT sync_status, COUNT(*) AS n FROM responsaveis WHERE sync_status <> 'remover' GROUP BY sync_status`).all();
  const nErro = sync.find((x) => x.sync_status === 'erro')?.n || 0;
  const nPend = sync.find((x) => x.sync_status === 'pendente')?.n || 0;
  add('F16', 'Pessoas sincronizadas com os leitores', nErro ? 'alerta' : 'ok',
    nErro || nPend ? `${nErro} com erro, ${nPend} pendente(s) — veja a coluna "Leitor" nos cadastros` : 'Todas sincronizadas');

  // Backup
  const bk = obterConfigBackup();
  if (!backupConfigurado()) add('F25', 'Backup configurado', 'erro', 'Execute npm run backup:configurar -- <senha>');
  else {
    let pastaOk = true;
    try { verificarPasta(bk.pasta); } catch { pastaOk = false; }
    add('F25', 'Pasta de backup', pastaOk ? 'ok' : 'erro', `${bk.pasta}${pastaOk ? ' (gravável)' : ' — sem permissão de escrita'}`);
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
  add('F02', 'Senhas a trocar', trocar ? 'alerta' : 'ok', trocar ? `${trocar} usuário(s) ainda com senha inicial ou redefinida` : 'Nenhum');
  const adm = db.prepare("SELECT senha_hash FROM usuarios WHERE login = 'admin' AND oculto = 0").get();
  if (adm && conferirSenha(config.admin.senha, adm.senha_hash)) add('F02', 'Senha padrão do admin', 'erro', 'O usuário admin ainda usa a senha do config.json');

  // LGPD
  const semTermo = db.prepare("SELECT COUNT(*) AS n FROM responsaveis WHERE consentimento_em IS NULL AND sync_status <> 'remover'").get().n;
  add('F28', 'Termos de consentimento', semTermo ? 'alerta' : 'ok', semTermo ? `${semTermo} pessoa(s) sem termo registrado` : 'Todas as pessoas com termo');
  const ret = obterRetencao();
  const horasRet = ret.ultimaExecucao ? (Date.now() - new Date(ret.ultimaExecucao)) / 3600_000 : null;
  add('F27', 'Retenção de dados', horasRet !== null && horasRet < 7 ? 'ok' : 'alerta',
    `${ret.mesesHistorico} meses de histórico, ${ret.diasFotosEventos} dias de fotos · última limpeza: ${fmtData(ret.ultimaExecucao)}`);

  // Implantação
  add('—', 'HTTPS na rede local', config.https?.pfx && existsSync(join(RAIZ, config.https.pfx)) ? 'ok' : 'alerta',
    config.https?.pfx ? `Porta ${config.https.porta || 3443}` : 'Não configurado (npm run https:configurar) — necessário para webcam em outros computadores');
  const svc = await servicoWindows();
  if (svc !== null) add('—', 'Serviço do Windows', svc === 'ausente' ? 'alerta' : 'ok', svc === 'ausente' ? 'Não instalado (npm run servico:instalar, como Administrador)' : `Estado: ${svc}`);

  const resumo = { ok: itens.filter((i) => i.status === 'ok').length, alerta: itens.filter((i) => i.status === 'alerta').length, erro: itens.filter((i) => i.status === 'erro').length };
  return { executadoEm: new Date().toISOString(), resumo, itens };
}

// ---------------- Testes automatizados ----------------
let emExecucao = null;

/** Interpreta a saída TAP do node --test (testes de primeiro nível). */
export function interpretarTap(saida) {
  const linhas = saida.split(/\r?\n/);
  const testes = [];
  for (let i = 0; i < linhas.length; i++) {
    const m = /^(not )?ok \d+ - (.+?)(?: # .*)?$/.exec(linhas[i]);
    if (!m) continue;
    const t = { nome: m[2].trim(), ok: !m[1], ids: [...m[2].matchAll(/\bF\d{2}\b/g)].map((x) => x[0]), duracaoMs: null, erro: null };
    for (let j = i + 1; j < linhas.length && /^\s/.test(linhas[j]); j++) {
      const d = /^\s+duration_ms:\s*([\d.]+)/.exec(linhas[j]); if (d) t.duracaoMs = Math.round(Number(d[1]));
      const e = /^\s+error:\s*(.+)$/.exec(linhas[j]); if (e && !t.erro) t.erro = e[1].replace(/^['|>-]\s*/, '').replace(/'$/, '').trim();
      if (/^\s+expected:|^\s+actual:/.test(linhas[j]) && t.erro) t.erro += ' · ' + linhas[j].trim();
    }
    testes.push(t);
  }
  return testes;
}

export function coberturaFuncionalidades(testes = []) {
  return FUNCIONALIDADES.map((f) => {
    const relacionados = testes.filter((t) => t.ids.includes(f.id));
    return { ...f, testes: relacionados.length, status: !relacionados.length ? 'sem_teste' : relacionados.every((t) => t.ok) ? 'passou' : 'falhou' };
  });
}

export function ultimoResultado() {
  return existsSync(ARQ_ULTIMO) ? JSON.parse(readFileSync(ARQ_ULTIMO, 'utf8')) : null;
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
    const limite = setTimeout(() => filho.kill(), 5 * 60_000);
    filho.on('close', (codigo) => {
      clearTimeout(limite);
      const testes = interpretarTap(saida);
      const r = {
        executadoEm: new Date(inicio).toISOString(), duracaoMs: Date.now() - inicio, codigoSaida: codigo,
        total: testes.length, passou: testes.filter((t) => t.ok).length, falhou: testes.filter((t) => !t.ok).length,
        testes, saidaResumida: testes.length ? null : saida.slice(-4000),
      };
      try { writeFileSync(ARQ_ULTIMO, JSON.stringify(r, null, 2)); } catch {}
      emExecucao = null;
      resolver(r);
    });
  });
  return emExecucao;
}

export const testesEmExecucao = () => !!emExecucao;
