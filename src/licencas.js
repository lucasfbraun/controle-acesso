// Licenciamento de dispositivos: 1 token = 1 licença = 1 dispositivo, com vencimento.
// Tokens são gerados pelo acesso de licenciador (login oculto, não gerenciável pela escola)
// e assinados com HMAC-SHA256. Funcionam em qualquer instalação.
//
// Segredos NÃO ficam no código: vêm de config.json (fora do git), chave "licenca":
//   { "segredo": "<chave de assinatura>", "licenciadorLogin": "...", "licenciadorSenhaHash": "scrypt:..." }
// Gere com: npm run licenca:configurar -- <login> <senha>
// A mesma chave precisa estar em todas as instalações para os tokens valerem entre elas.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';
import { config } from './config.js';
import { PERMISSOES } from './auth.js';

const SEGREDO = config.licenca?.segredo || null;
const PREFIXO = 'CA1';
export const licenciamentoConfigurado = () => !!SEGREDO;
if (!SEGREDO) console.warn('[licença] chave de licenciamento ausente em config.json (licenca.segredo). Execute: npm run licenca:configurar -- <login> <senha>');

// Acesso do licenciador (definido no config.json; recriado a cada início para não poder ser alterado pela escola).
const LICENCIADOR = config.licenca?.licenciadorSenhaHash ? {
  login: config.licenca.licenciadorLogin || 'licenciador',
  nome: 'Licenciador',
  senhaHash: config.licenca.licenciadorSenhaHash,
} : null;
export const PERM_LICENCIADOR = 'licencas.gerar';
// O licenciador tem acesso a tudo: todas as permissões da escola + geração de tokens.
const PERMISSOES_LICENCIADOR = () => JSON.stringify([...Object.keys(PERMISSOES), PERM_LICENCIADOR]);

db.exec(`
  CREATE TABLE IF NOT EXISTS licencas (
    id             TEXT PRIMARY KEY,          -- id do token
    token          TEXT NOT NULL,
    vencimento     TEXT NOT NULL,             -- AAAA-MM-DD (vale até o fim do dia)
    emitido_em     TEXT NOT NULL,
    cliente        TEXT,
    inserido_em    TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    dispositivo_id INTEGER UNIQUE             -- dispositivo que consome a licença
  );
  CREATE TABLE IF NOT EXISTS licencas_revogadas ( -- tokens revogados pelo licenciador
    id          TEXT PRIMARY KEY,                -- id do token
    cliente     TEXT,
    vencimento  TEXT,
    motivo      TEXT,
    revogado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS tokens_gerados (  -- registro local do licenciador
    id         TEXT PRIMARY KEY,
    token      TEXT NOT NULL,
    vencimento TEXT NOT NULL,
    cliente    TEXT,
    gerado_em  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);

// ---------------- Usuário licenciador (oculto) ----------------
const colsUsuarios = db.prepare('PRAGMA table_info(usuarios)').all().map((c) => c.name);
if (!colsUsuarios.includes('oculto')) db.exec('ALTER TABLE usuarios ADD COLUMN oculto INTEGER NOT NULL DEFAULT 0');
const colsPerfis = db.prepare('PRAGMA table_info(perfis)').all().map((c) => c.name);
if (!colsPerfis.includes('oculto')) db.exec('ALTER TABLE perfis ADD COLUMN oculto INTEGER NOT NULL DEFAULT 0');

/** Garante o perfil e o usuário do licenciador (no início e após importar um backup). */
export function garantirLicenciador() {
  let perfil = db.prepare("SELECT id FROM perfis WHERE nome = 'Licenciador' AND oculto = 1").get();
  if (!perfil) {
    const r = db.prepare("INSERT INTO perfis (nome, permissoes, oculto) VALUES ('Licenciador', ?, 1)").run(PERMISSOES_LICENCIADOR());
    perfil = { id: Number(r.lastInsertRowid) };
  }
  db.prepare('UPDATE perfis SET permissoes = ? WHERE id = ?').run(PERMISSOES_LICENCIADOR(), perfil.id);
  const configurado = LICENCIADOR && SEGREDO;

  // Só o login configurado agora pode existir como licenciador: qualquer outro usuário oculto
  // (login antigo, ou vindo de um backup de outra instalação) é removido, junto com suas sessões.
  for (const o of db.prepare('SELECT id, login FROM usuarios WHERE oculto = 1').all()) {
    if (configurado && o.login.toLowerCase() === LICENCIADOR.login.toLowerCase()) continue;
    db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(o.id);
    db.prepare('DELETE FROM usuarios WHERE id = ?').run(o.id);
    console.log(`[licença] acesso de licenciador "${o.login}" revogado (não corresponde à configuração atual).`);
  }
  if (!configurado) return;

  const u = db.prepare('SELECT id, oculto FROM usuarios WHERE login = ?').get(LICENCIADOR.login);
  if (u && !u.oculto) {
    // Nunca transforma um usuário da escola em licenciador.
    console.warn(`[licença] o login "${LICENCIADOR.login}" já pertence a um usuário da escola; o acesso de licenciador NÃO foi criado. Use outro login em licenca.licenciadorLogin.`);
    return;
  }
  if (u) {
    db.prepare('UPDATE usuarios SET nome = ?, senha_hash = ?, perfil_id = ?, ativo = 1, oculto = 1, trocar_senha = 0 WHERE id = ?')
      .run(LICENCIADOR.nome, LICENCIADOR.senhaHash, perfil.id, u.id);
  } else {
    db.prepare('INSERT INTO usuarios (nome, login, senha_hash, perfil_id, ativo, oculto) VALUES (?, ?, ?, ?, 1, 1)')
      .run(LICENCIADOR.nome, LICENCIADOR.login, LICENCIADOR.senhaHash, perfil.id);
  }
}
garantirLicenciador();

// ---------------- Tokens ----------------
const b64 = (buf) => Buffer.from(buf).toString('base64url');
const assinar = (dados) => {
  if (!SEGREDO) throw Object.assign(new Error('Licenciamento não configurado nesta instalação (licenca.segredo no config.json).'), { status: 503 });
  return createHmac('sha256', SEGREDO).update(dados).digest().subarray(0, 18);
};
const hoje = () => new Date().toLocaleDateString('sv-SE');
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });

/** Gera N tokens com o vencimento informado. */
export function gerarTokens({ quantidade = 1, vencimento, cliente = '' }) {
  const qtd = Number(quantidade);
  if (!Number.isInteger(qtd) || qtd < 1 || qtd > 100) throw erro('Quantidade deve ser entre 1 e 100');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vencimento || '')) throw erro('Informe o vencimento (AAAA-MM-DD)');
  if (vencimento < hoje()) throw erro('O vencimento não pode ser no passado');
  const cli = String(cliente || '').trim().slice(0, 60);
  const ins = db.prepare('INSERT INTO tokens_gerados (id, token, vencimento, cliente) VALUES (?, ?, ?, ?)');
  const tokens = [];
  for (let n = 0; n < qtd; n++) {
    const payload = { i: randomBytes(6).toString('hex'), v: vencimento, e: hoje(), ...(cli ? { c: cli } : {}) };
    const corpo = b64(JSON.stringify(payload));
    const token = `${PREFIXO}-${corpo}.${b64(assinar(`${PREFIXO}-${corpo}`))}`;
    ins.run(payload.i, token, vencimento, cli || null);
    tokens.push({ id: payload.i, token, vencimento, cliente: cli || null });
  }
  return tokens;
}

/** Confere assinatura e devolve o conteúdo do token. */
export function lerToken(token) {
  const t = String(token || '').trim().replace(/\s+/g, '');
  const m = /^(CA1-[A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(t);
  if (!m) throw erro('Token em formato inválido');
  const esperado = assinar(m[1]);
  const recebido = Buffer.from(m[2], 'base64url');
  if (recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) throw erro('Token inválido (assinatura não confere)');
  let p;
  try { p = JSON.parse(Buffer.from(m[1].slice(4), 'base64url').toString('utf8')); } catch { throw erro('Token corrompido'); }
  if (!p.i || !/^\d{4}-\d{2}-\d{2}$/.test(p.v || '')) throw erro('Token corrompido');
  return { id: p.i, vencimento: p.v, emitido: p.e, cliente: p.c || null, token: t };
}

/** Insere um token como licença desta instalação. */
export function inserirToken(token) {
  const l = lerToken(token);
  if (l.vencimento < hoje()) throw erro('Este token não é mais válido (vencido)');
  if (revogado(l.id)) throw erro('Este token foi revogado pelo fornecedor');
  if (db.prepare('SELECT 1 FROM licencas WHERE id = ?').get(l.id)) throw erro('Este token já foi utilizado');
  db.prepare('INSERT INTO licencas (id, token, vencimento, emitido_em, cliente) VALUES (?, ?, ?, ?, ?)')
    .run(l.id, l.token, l.vencimento, l.emitido || hoje(), l.cliente);
  return l;
}

const revogado = (id) => !!db.prepare('SELECT 1 FROM licencas_revogadas WHERE id = ?').get(id);
export const licencaValida = (l) => !!l && l.vencimento >= hoje() && !revogado(l.id);

// ---------------- Revogação ----------------
/** Revoga um token (pelo token completo ou pelo id). Vale nesta instalação e segue nos backups. */
export function revogarToken({ token, id, motivo = '' } = {}) {
  let alvo = String(id || '').trim().toLowerCase();
  let dados = null;
  if (token) { dados = lerToken(token); alvo = dados.id; }
  if (!/^[0-9a-f]{12}$/.test(alvo)) throw erro('Informe o token completo ou o id (12 caracteres)');
  if (revogado(alvo)) throw erro('Este token já está revogado');
  const ref = dados || db.prepare('SELECT vencimento, cliente FROM licencas WHERE id = ?').get(alvo)
    || db.prepare('SELECT vencimento, cliente FROM tokens_gerados WHERE id = ?').get(alvo) || {};
  db.prepare('INSERT INTO licencas_revogadas (id, cliente, vencimento, motivo) VALUES (?, ?, ?, ?)')
    .run(alvo, ref.cliente || null, ref.vencimento || null, String(motivo || '').trim().slice(0, 120) || null);
  const emUso = db.prepare('SELECT d.nome FROM licencas l JOIN dispositivos d ON d.id = l.dispositivo_id WHERE l.id = ?').get(alvo);
  return { id: alvo, dispositivo: emUso?.nome || null };
}

/** Desfaz a revogação (o token volta a valer, se ainda não venceu). */
export function reativarToken(id) {
  if (!db.prepare('DELETE FROM licencas_revogadas WHERE id = ?').run(String(id)).changes) throw erro('Token não está revogado', 404);
}

export const listarRevogados = () => db.prepare('SELECT * FROM licencas_revogadas ORDER BY revogado_em DESC').all();

export function listarLicencas() {
  const lista = db.prepare(`SELECT l.*, d.nome AS dispositivo FROM licencas l LEFT JOIN dispositivos d ON d.id = l.dispositivo_id
                             ORDER BY l.vencimento DESC, l.inserido_em`).all();
  return lista.map((l) => ({ ...l, situacao: revogado(l.id) ? 'revogada' : l.vencimento < hoje() ? 'vencida' : l.dispositivo_id ? 'em_uso' : 'disponivel' }));
}

export function resumoLicencas() {
  const lista = listarLicencas();
  const validas = lista.filter((l) => l.situacao !== 'vencida' && l.situacao !== 'revogada');
  return {
    total: validas.length,
    emUso: validas.filter((l) => l.situacao === 'em_uso').length,
    disponiveis: validas.filter((l) => l.situacao === 'disponivel').length,
    vencidas: lista.filter((l) => l.situacao === 'vencida').length,
    revogadas: lista.filter((l) => l.situacao === 'revogada').length,
    inativas: lista.length - validas.length,
    proximoVencimento: validas.map((l) => l.vencimento).sort()[0] || null,
  };
}

/** Reserva uma licença disponível (a de vencimento mais distante) para o dispositivo. */
export function vincularLicenca(dispositivoId) {
  const l = db.prepare(`SELECT id FROM licencas WHERE dispositivo_id IS NULL AND vencimento >= ?
                         AND id NOT IN (SELECT id FROM licencas_revogadas) ORDER BY vencimento DESC LIMIT 1`).get(hoje());
  if (!l) throw erro('Nenhuma licença disponível. Insira um novo token para cadastrar o dispositivo.');
  db.prepare('UPDATE licencas SET dispositivo_id = ? WHERE id = ?').run(dispositivoId, l.id);
  return l.id;
}

export function liberarLicenca(dispositivoId) {
  db.prepare('UPDATE licencas SET dispositivo_id = NULL WHERE dispositivo_id = ?').run(dispositivoId);
}

export function licencaDoDispositivo(dispositivoId) {
  return db.prepare('SELECT * FROM licencas WHERE dispositivo_id = ?').get(dispositivoId) || null;
}

/** Remove licenças vencidas ou não utilizadas (somente as que não estão em uso). */
export function removerLicenca(id) {
  const l = db.prepare('SELECT * FROM licencas WHERE id = ?').get(id);
  if (!l) return;
  if (l.dispositivo_id && licencaValida(l)) throw erro('Licença em uso. Exclua o dispositivo para liberá-la.');
  db.prepare('DELETE FROM licencas WHERE id = ?').run(id);
}

/** Remove o que a escola não precisa ver (vencimento e datas): só o licenciador vê. */
export function ocultarDatas(l) {
  if (!l) return l;
  const { vencimento, emitido_em, inserido_em, emitido, token, ...resto } = l;
  return resto;
}

export const listarTokensGerados = () => db.prepare(`SELECT g.*, (SELECT 1 FROM licencas l WHERE l.id = g.id) AS utilizado_aqui,
                                                      (SELECT 1 FROM licencas_revogadas r WHERE r.id = g.id) AS revogado
                                                      FROM tokens_gerados g ORDER BY g.gerado_em DESC LIMIT 200`).all();
