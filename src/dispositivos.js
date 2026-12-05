// Cadastro de dispositivos (leitores faciais) licenciados e gerenciamento das conexões.
import { db } from './db.js';
import { config } from './config.js';
import { LeitorIntelbras, parseChaveValor } from './intelbras.js';
import { cifrar, decifrar, estaCifrado } from './cripto.js';
import { vincularLicenca, liberarLicenca, licencaDoDispositivo, licencaValida } from './licencas.js';
import { sincronizarPendentes, sincronizarResponsavel, recuperarEventos, atualizarTodosAgregados, marcarParaResincronizar, idsDispositivosAtivos } from './sincronizacao.js';

/**
 * Modelos homologados: linha de faciais Intelbras listada na documentação oficial
 * (docs/intelbras) com cadastro de faces em lote (AccessFace insertMulti) e
 * consulta de acessos (recordFinder AccessControlCardRec).
 * SS 7520/7530 (API de face diferente) e modelos BIO (só digital) não são suportados.
 */
export const MODELOS_HOMOLOGADOS = [
  { modelo: 'SS 3531 MF Lite', validadoEmCampo: true },
  { modelo: 'SS 3541 MF Lite' },
  { modelo: 'SS 3532 MF' },
  { modelo: 'SS 3532 MF W' },
  { modelo: 'SS 3542 MF W' },
  { modelo: 'SS 5531 MF W' },
  { modelo: 'SS 5531 MF EX' },
  { modelo: 'SS 5541 MF W' },
  { modelo: 'SS 5532 MF W' },
  { modelo: 'SS 5542 MF W' },
];

db.exec(`
  CREATE TABLE IF NOT EXISTS dispositivos (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    nome      TEXT NOT NULL,
    modelo    TEXT NOT NULL,
    ip        TEXT NOT NULL,
    porta     INTEGER NOT NULL DEFAULT 80,
    usuario   TEXT NOT NULL,
    senha     TEXT NOT NULL,
    local     TEXT,
    ativo     INTEGER NOT NULL DEFAULT 1,
    serial    TEXT,
    firmware  TEXT,
    criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);
// Migração: senhas dos leitores passam a ficar cifradas no banco.
for (const d of db.prepare('SELECT id, senha FROM dispositivos').all()) {
  if (!estaCifrado(d.senha)) db.prepare('UPDATE dispositivos SET senha = ? WHERE id = ?').run(cifrar(d.senha), d.id);
}
// Eventos passam a registrar de qual dispositivo vieram.
if (!db.prepare('PRAGMA table_info(eventos)').all().some((c) => c.name === 'dispositivo_id')) {
  db.exec('ALTER TABLE eventos ADD COLUMN dispositivo_id INTEGER');
}

const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const IP = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const HOST = /^[a-z0-9.-]{1,253}$/i;

function validar(d, parcial) {
  if (!d.nome?.trim()) throw erro('Informe um nome (ex.: Portaria principal)');
  if (!MODELOS_HOMOLOGADOS.some((m) => m.modelo === d.modelo)) throw erro('Selecione um modelo homologado');
  if (!IP.test(d.ip || '') && !HOST.test(d.ip || '')) throw erro('Endereço IP inválido');
  const porta = Number(d.porta || 80);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw erro('Porta inválida');
  if (!d.usuario?.trim()) throw erro('Informe o usuário do dispositivo');
  if (!parcial && !d.senha) throw erro('Informe a senha do dispositivo');
  return porta;
}

// ---------------- Conexões ----------------
const conexoes = new Map(); // id -> { leitor, conectado, erro, ultimoContato, info, hora, falhas, timer }
let ouvintes = { status: () => {} };
export const aoMudarStatus = (fn) => { ouvintes.status = fn; };

function publico(d) {
  const c = conexoes.get(d.id);
  const lic = licencaDoDispositivo(d.id);
  const { senha, ...resto } = d;
  return {
    ...resto,
    temSenha: !!senha,
    licenca: lic ? { id: lic.id, vencimento: lic.vencimento, valida: licencaValida(lic) } : null,
    conectado: !!c?.conectado,
    erro: c?.erro ?? null,
    ultimoContato: c?.ultimoContato ?? null,
    hora: c?.hora ?? null,
    situacao: !d.ativo ? 'pausado' : !licencaValida(lic) ? 'licenca_vencida' : c?.reiniciandoAte > Date.now() ? 'reiniciando' : c?.conectado ? 'conectado' : 'desconectado',
  };
}

export function listarDispositivos() {
  return db.prepare('SELECT * FROM dispositivos ORDER BY nome').all().map(publico);
}

export function statusDispositivos() {
  const lista = listarDispositivos();
  const ativos = lista.filter((d) => d.situacao !== 'pausado' && d.situacao !== 'licenca_vencida');
  return { total: lista.length, ativos: ativos.length, conectados: ativos.filter((d) => d.conectado).length,
    dispositivos: lista.map(({ id, nome, modelo, situacao, conectado, erro, ultimoContato }) => ({ id, nome, modelo, situacao, conectado, erro, ultimoContato })) };
}

function parar(id) {
  const c = conexoes.get(id);
  if (!c) return;
  clearInterval(c.timer); clearInterval(c.timerSync); clearInterval(c.timerHora);
  conexoes.delete(id);
}

function iniciar(d) {
  parar(d.id);
  if (!d.ativo || !licencaValida(licencaDoDispositivo(d.id))) return;
  let senha;
  try { senha = decifrar(d.senha); }
  catch (e) { conexoes.set(d.id, { conectado: false, erro: e.message, falhas: 0 }); console.warn(`[dispositivo ${d.nome}] ${e.message}`); return; }
  const leitor = new LeitorIntelbras({ ip: d.ip, porta: d.porta, usuario: d.usuario, senha });
  const c = { leitor, conectado: false, erro: null, ultimoContato: null, falhas: 0 };
  conexoes.set(d.id, c);

  const marcar = async (ok, msg) => {
    c.erro = ok ? null : msg;
    if (!ok && c.reiniciandoAte) c.aguardandoVolta = true;
    if (ok && c.aguardandoVolta) { c.reiniciandoAte = 0; c.aguardandoVolta = false; ouvintes.status(); }
    if (ok === c.conectado) return;
    c.conectado = ok;
    console.log(`[dispositivo ${d.nome}] ${ok ? 'conectado' : 'desconectado: ' + msg}`);
    ouvintes.status();
    if (ok) {
      try {
        const i = await leitor.info();
        const sn = parseChaveValor(await leitor.req('magicBox.cgi?action=getSerialNo')).sn || null;
        db.prepare('UPDATE dispositivos SET serial = ?, firmware = ? WHERE id = ?').run(sn, i.firmware, d.id);
      } catch {}
      try { c.hora = await leitor.sincronizarHora(); } catch {}
      sincronizarPendentes(leitor, d.id);
    }
  };

  // Fonte de eventos: leitura dos registros a cada ~1,5s (o firmware não envia AccessControl pelo attach).
  c.timer = setInterval(async () => {
    // Licença venceu ou foi revogada com o sistema ligado: desliga o dispositivo.
    if (!licencaValida(licencaDoDispositivo(d.id))) { console.warn(`[dispositivo ${d.nome}] licença inválida (vencida ou revogada)`); parar(d.id); atualizarTodosAgregados(); ouvintes.status(); return; }
    try {
      const r = await recuperarEventos(leitor, d.id);
      if (r === null) return; // ainda aguardando a consulta anterior
      c.falhas = 0; c.ultimoContato = new Date();
      await marcar(true);
      if (r.novos) console.log(`[dispositivo ${d.nome}] ${r.novos} acesso(s) novo(s)`);
    } catch (e) {
      if (++c.falhas >= 3) await marcar(false, e.message);
    }
  }, config.leitor?.intervaloConsultaMs || 1500);
  c.timerSync = setInterval(() => c.conectado && sincronizarPendentes(leitor, d.id), 60_000);
  // Relógio do leitor: além de acertar ao conectar, confere a cada 6 horas (evita desvio em uso contínuo).
  c.timerHora = setInterval(() => { if (c.conectado) leitor.sincronizarHora().then((h) => { c.hora = h; }).catch(() => {}); }, 6 * 3600_000);
}

/** Inicia as conexões de todos os dispositivos ativos e licenciados. */
export function iniciarTodos() {
  for (const id of [...conexoes.keys()]) parar(id); // permite reiniciar (ex.: após importar backup)
  for (const d of db.prepare('SELECT * FROM dispositivos').all()) iniciar(d);
  atualizarTodosAgregados();
  ouvintes.status();
}

/** Reaplica as licenças (após revogar ou reativar um token): para quem perdeu, inicia quem voltou a ter. */
export function aplicarLicencas() {
  for (const d of db.prepare('SELECT * FROM dispositivos').all()) {
    const valida = d.ativo && licencaValida(licencaDoDispositivo(d.id));
    if (!valida && conexoes.has(d.id)) parar(d.id);
    else if (valida && !conexoes.has(d.id)) iniciar(d);
  }
  atualizarTodosAgregados();
  ouvintes.status();
}

const obter = (id) => {
  const d = db.prepare('SELECT * FROM dispositivos WHERE id = ?').get(id);
  if (!d) throw erro('Dispositivo não encontrado', 404);
  return d;
};

// ---------------- CRUD ----------------
export function criarDispositivo(dados) {
  const porta = validar(dados, false);
  let id;
  db.exec('BEGIN');
  try {
    const r = db.prepare('INSERT INTO dispositivos (nome, modelo, ip, porta, usuario, senha, local, ativo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(dados.nome.trim(), dados.modelo, dados.ip.trim(), porta, dados.usuario.trim(), cifrar(dados.senha), dados.local?.trim() || null, dados.ativo === false ? 0 : 1);
    id = Number(r.lastInsertRowid);
    vincularLicenca(id); // consome 1 licença (falha se não houver)
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  iniciar(obter(id));
  atualizarTodosAgregados();
  ouvintes.status();
  return { id };
}

export function atualizarDispositivo(id, dados) {
  const atual = obter(id);
  const porta = validar(dados, true);
  db.prepare('UPDATE dispositivos SET nome = ?, modelo = ?, ip = ?, porta = ?, usuario = ?, senha = ?, local = ?, ativo = ? WHERE id = ?')
    .run(dados.nome.trim(), dados.modelo, dados.ip.trim(), porta, dados.usuario.trim(), dados.senha ? cifrar(dados.senha) : atual.senha, dados.local?.trim() || null, dados.ativo === false ? 0 : 1, id);
  iniciar(obter(id));
  atualizarTodosAgregados();
  ouvintes.status();
  return { id };
}

/** Remove pessoas (usuário e face) de todos os leitores conectados — usado na redefinição do banco. */
export async function removerPessoasDosDispositivos(ids) {
  let removidos = 0, falhas = 0;
  for (const [, c] of conexoes) {
    if (!c.conectado || !c.leitor) continue;
    for (const id of ids) { try { await c.leitor.removerUsuario(id); removidos++; } catch { falhas++; } }
  }
  return { removidos, falhas };
}

export function excluirDispositivo(id) {
  obter(id);
  parar(id);
  liberarLicenca(id); // a licença volta a ficar disponível
  db.prepare('DELETE FROM responsavel_dispositivo WHERE dispositivo_id = ?').run(id);
  db.prepare('DELETE FROM dispositivos WHERE id = ?').run(id);
  atualizarTodosAgregados();
  ouvintes.status();
}

/** Troca a licença vencida do dispositivo por uma disponível. */
export function renovarLicenca(id) {
  const d = obter(id);
  const atual = licencaDoDispositivo(id);
  if (licencaValida(atual)) throw erro('A licença atual ainda é válida');
  db.exec('BEGIN');
  try { liberarLicenca(id); vincularLicenca(id); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  iniciar(d); atualizarTodosAgregados(); ouvintes.status();
  return { ok: true };
}

/** Testa a conexão com os dados informados (antes ou depois de salvar). */
export async function testarConexao({ id, ip, porta, usuario, senha, modelo }) {
  const salvo = id ? obter(id) : null;
  if (!salvo && (!ip || !usuario || !senha)) throw erro('Informe IP, usuário e senha para testar');
  const mudouDestino = salvo && ((ip && String(ip).trim() !== salvo.ip) || (porta && Number(porta) !== Number(salvo.porta)) || (usuario && String(usuario).trim() !== salvo.usuario));
  if (mudouDestino && !senha) throw erro('Para testar com outro IP, porta ou usuário, informe também a senha do leitor');
  try { return await testar(salvo, { ip, porta, usuario, senha, modelo }); }
  catch (e) { if (e.status) throw e; throw erro(`Não foi possível conectar: ${e.cause?.code || e.message}`); }
}

async function testar(salvo, { ip, porta, usuario, senha, modelo }) {
  const leitor = new LeitorIntelbras({ ip: ip || salvo?.ip, porta: Number(porta || salvo?.porta || 80), usuario: usuario || salvo?.usuario, senha: senha || (salvo ? decifrar(salvo.senha) : undefined) });
  const info = await leitor.info();
  const sn = parseChaveValor(await leitor.req('magicBox.cgi?action=getSerialNo')).sn || null;
  const homologado = MODELOS_HOMOLOGADOS.some((m) => m.modelo.toLowerCase() === String(info.modelo).toLowerCase());
  return { ...info, serial: sn, homologado, confere: !modelo || String(info.modelo).toLowerCase() === String(modelo).toLowerCase() };
}

// ---------------- Operações usadas pelo restante do sistema ----------------
/** Envia um responsável a todos os dispositivos conectados (após cadastro/edição/exclusão). */
export function sincronizarEmTodos(rid) {
  marcarParaResincronizar(rid);
  for (const [id, c] of conexoes) {
    if (c.conectado) sincronizarResponsavel(c.leitor, id, rid).catch((e) => console.warn(`[sync] responsável ${rid} no dispositivo ${id}:`, e.message));
  }
}

export async function sincronizarAgora(rid) {
  marcarParaResincronizar(rid);
  const conectados = [...conexoes].filter(([, c]) => c.conectado);
  if (!conectados.length) throw erro('Nenhum dispositivo conectado no momento. O envio acontece assim que um dispositivo conectar.');
  const falhas = [];
  for (const [id, c] of conectados) {
    try { await sincronizarResponsavel(c.leitor, id, rid); } catch (e) { falhas.push(e.message); }
  }
  if (falhas.length) throw erro(falhas.join(' | '));
}

export async function acaoDispositivo(id, acao) {
  const c = conexoes.get(Number(id));
  if (!c || !c.leitor) throw erro(c?.erro || 'Dispositivo pausado, sem licença válida ou não encontrado');
  if (acao === 'hora') { const h = await c.leitor.sincronizarHora(0); c.hora = h; return { ...h, agora: new Date().toISOString() }; }
  if (acao === 'reiniciar') {
    await c.leitor.reiniciar();
    c.reiniciandoAte = Date.now() + 4 * 60_000; // situação "reiniciando" até voltar (ou 4 min)
    console.log(`[dispositivo ${id}] reinicialização solicitada`);
    ouvintes.status();
    return { ok: true };
  }
  if (acao === 'recuperar') return (await recuperarEventos(c.leitor, Number(id))) ?? { encontrados: 0, novos: 0, ocupado: true };
  throw erro('Ação desconhecida');
}

export const temDispositivoAtivo = () => idsDispositivosAtivos().length > 0;
