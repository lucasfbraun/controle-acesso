// Licenciamento de dispositivos: 1 token = 1 licença = 1 dispositivo, com vencimento.
// Tokens são gerados pelo acesso de licenciador (login oculto, não gerenciável pela escola)
// e assinados com HMAC-SHA256. Funcionam em qualquer instalação.
//
// Segredos NÃO ficam no código: vêm de config.json (fora do git), chave "licenca":
//   { "segredo": "<chave de assinatura>", "licenciadorLogin": "...", "licenciadorSenhaHash": "scrypt:..." }
// Gere com: npm run licenca:configurar -- <login> <senha>
// A mesma chave precisa estar em todas as instalações para os tokens valerem entre elas.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { hashSenha } from './auth.js';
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
// Usuários de acesso total (perfil interno "Gerador de tokens", nome mantido por compatibilidade): criados pelo
// licenciador, administram a escola por completo (+ reset de fábrica), mas NÃO geram tokens nem entram no licenciamento.
export const PERM_GERAR_TOKENS = 'licencas.tokens'; // legado: ninguém mais recebe (só o licenciador gera tokens)
// Permissão interna dos usuários de acesso total (reset de fábrica do leitor); a escola não consegue concedê-la.
export const PERM_SUPORTE = 'licencas.suporte';
const PERFIL_GERADOR = 'Gerador de tokens';
// O licenciador tem acesso a tudo: todas as permissões da escola + licenciamento.
const PERMISSOES_LICENCIADOR = () => JSON.stringify([...Object.keys(PERMISSOES), PERM_LICENCIADOR, PERM_GERAR_TOKENS]);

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
const colsTokens = db.prepare('PRAGMA table_info(tokens_gerados)').all().map((c) => c.name);
if (!colsTokens.includes('gerado_por')) db.exec('ALTER TABLE tokens_gerados ADD COLUMN gerado_por INTEGER');
if (!colsTokens.includes('gerado_por_nome')) db.exec('ALTER TABLE tokens_gerados ADD COLUMN gerado_por_nome TEXT');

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
  const gerador = perfilGerador();
  const configurado = LICENCIADOR && SEGREDO;
  db.exec('DELETE FROM sessoes WHERE usuario_id IN (SELECT id FROM usuarios WHERE oculto = 0 AND perfil_id IN (SELECT id FROM perfis WHERE oculto = 1))');
  db.exec('DELETE FROM usuarios WHERE oculto = 0 AND perfil_id IN (SELECT id FROM perfis WHERE oculto = 1)');

  // Só o login configurado agora pode existir como licenciador: qualquer outro usuário oculto
  // (login antigo, ou vindo de um backup de outra instalação) é removido, junto com suas sessões.
  for (const o of db.prepare('SELECT id, login FROM usuarios WHERE oculto = 1 AND perfil_id <> ?').all(gerador.id)) {
    if (configurado && o.login.toLowerCase() === LICENCIADOR.login.toLowerCase()) continue;
    db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(o.id);
    db.prepare('DELETE FROM usuarios WHERE id = ?').run(o.id);
    console.log(`[licença] acesso de licenciador "${o.login}" revogado (não corresponde à configuração atual).`);
  }
  if (!configurado) return;

  const u = db.prepare('SELECT id, oculto, perfil_id FROM usuarios WHERE login = ?').get(LICENCIADOR.login);
  if (u && u.perfil_id === gerador.id) {
    console.warn(`[licença] o login "${LICENCIADOR.login}" pertence a um gerador de tokens; o acesso de licenciador NÃO foi criado.`);
    return;
  }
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
/** Perfil oculto dos usuários de acesso total: todas as permissões da escola + suporte (redefinido a cada início). */
function perfilGerador() {
  let p = db.prepare('SELECT id FROM perfis WHERE nome = ? AND oculto = 1').get(PERFIL_GERADOR);
  if (!p) p = { id: Number(db.prepare('INSERT INTO perfis (nome, permissoes, oculto) VALUES (?, ?, 1)').run(PERFIL_GERADOR, '[]').lastInsertRowid) };
  db.prepare('UPDATE perfis SET permissoes = ? WHERE id = ?').run(JSON.stringify([...Object.keys(PERMISSOES), PERM_SUPORTE]), p.id);
  return p;
}
garantirLicenciador();

// ---------------- Importação de backup: acessos de licenciamento não vêm do arquivo ----------------
// Um .cabk pode ser montado por qualquer pessoa (a chave vai no próprio arquivo), então nada nele pode
// conceder poderes de licenciamento: os acessos ocultos (licenciador e geradores) continuam os desta
// instalação, perfis da escola ficam só com permissões da escola e usuários visíveis presos a perfis
// ocultos são removidos.
export function capturarAcessosOcultos() {
  return db.prepare('SELECT u.*, p.nome AS perfil_nome FROM usuarios u JOIN perfis p ON p.id = u.perfil_id WHERE u.oculto = 1').all().map((u) => ({ ...u }));
}

// Roda dentro da transação da importação (não abre a sua): se algo falhar, a importação inteira é desfeita.
export function sanearAcessosImportados(antes) {
  const permitidas = new Set(Object.keys(PERMISSOES));
  const reservados = new Set(['licenciador', PERFIL_GERADOR.toLowerCase()]);
  const nomeLivre = (base) => { let n = base, i = 2; while (db.prepare('SELECT 1 FROM perfis WHERE nome = ?').get(n)) n = `${base} ${i++}`; return n; };
  const loginLivre = (base) => { let n = base, i = 2; while (db.prepare('SELECT 1 FROM usuarios WHERE login = ?').get(n)) n = `${base}-${i++}`; return n; };
  // Perfis ocultos do backup: só os dois de sistema ficam (as permissões deles são redefinidas por garantirLicenciador)
  db.prepare('DELETE FROM perfis WHERE oculto = 1 AND nome NOT IN (?, ?) AND id NOT IN (SELECT perfil_id FROM usuarios WHERE oculto = 0)').run('Licenciador', PERFIL_GERADOR);
  db.prepare("UPDATE perfis SET permissoes = '[]' WHERE oculto = 1").run();
  for (const p of db.prepare('SELECT id, nome, permissoes FROM perfis WHERE oculto = 0').all()) {
    let lista = [];
    try { lista = JSON.parse(p.permissoes); } catch {}
    const limpa = (Array.isArray(lista) ? lista : []).filter((x) => permitidas.has(x));
    const nome = reservados.has(String(p.nome).toLowerCase()) ? nomeLivre(`${p.nome} (importado)`) : p.nome;
    db.prepare('UPDATE perfis SET permissoes = ?, nome = ? WHERE id = ?').run(JSON.stringify(limpa), nome, p.id);
  }
  const ocultos = 'SELECT id FROM perfis WHERE oculto = 1';
  db.exec(`DELETE FROM sessoes WHERE usuario_id IN (SELECT id FROM usuarios WHERE oculto = 1 OR perfil_id IN (${ocultos}))`);
  db.exec(`DELETE FROM usuarios WHERE oculto = 1 OR perfil_id IN (${ocultos})`);
  db.exec(`DELETE FROM perfis WHERE oculto = 1 AND nome NOT IN ('Licenciador', '${PERFIL_GERADOR.replace(/'/g, "''")}')`);
  // Logins desta instalação (licenciador/geradores) e o configurado não podem ser tomados por usuários do backup
  const protegidos = new Set([...antes.map((u) => u.login.toLowerCase()), ...(LICENCIADOR?.login ? [LICENCIADOR.login.toLowerCase()] : [])]);
  for (const v of db.prepare('SELECT id, login FROM usuarios WHERE oculto = 0').all()) {
    if (protegidos.has(String(v.login).toLowerCase())) {
      const novo = loginLivre(`${v.login}-importado`);
      db.prepare('UPDATE usuarios SET login = ? WHERE id = ?').run(novo, v.id);
      console.warn(`[backup] usuário da escola "${v.login}" do backup renomeado para "${novo}" (login reservado ao licenciamento).`);
    }
  }
  for (const u of antes) {
    let perfil = db.prepare('SELECT id FROM perfis WHERE nome = ? AND oculto = 1').get(u.perfil_nome);
    if (!perfil) perfil = { id: Number(db.prepare("INSERT INTO perfis (nome, permissoes, oculto) VALUES (?, '[]', 1)").run(u.perfil_nome).lastInsertRowid) };
    const idLivre = !db.prepare('SELECT 1 FROM usuarios WHERE id = ?').get(u.id);
    db.prepare(`INSERT INTO usuarios (${idLivre ? 'id, ' : ''}nome, login, senha_hash, perfil_id, ativo, oculto, trocar_senha, email, criado_em, ultimo_acesso)
                VALUES (${idLivre ? '?, ' : ''}?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`)
      .run(...(idLivre ? [u.id] : []), u.nome, u.login, u.senha_hash, perfil.id, u.ativo, u.trocar_senha ?? 0, u.email ?? null, u.criado_em, u.ultimo_acesso ?? null);
  }
}

// ---------------- Geradores de tokens (cadastrados pelo licenciador) ----------------
export function listarGeradores() {
  return db.prepare(`SELECT u.id, u.nome, u.login, u.ativo, u.criado_em, u.ultimo_acesso,
                            (SELECT COUNT(*) FROM tokens_gerados g WHERE g.gerado_por = u.id) AS tokens
                       FROM usuarios u WHERE u.perfil_id = ? ORDER BY u.nome`).all(perfilGerador().id);
}

export function salvarGerador(id, { nome, login, senha, ativo } = {}) {
  const perfil = perfilGerador();
  const nm = String(nome || '').trim();
  const lg = String(login || '').trim();
  if (!nm || nm.length > 80) throw erro('Informe o nome');
  if (!/^[a-z0-9._@-]{3,60}$/i.test(lg)) throw erro('Login deve ter 3 a 60 caracteres (letras, números, ponto, @, hífen ou _)');
  if (LICENCIADOR && lg.toLowerCase() === LICENCIADOR.login.toLowerCase()) throw erro('Este login é do licenciador');
  if (db.prepare('SELECT 1 FROM usuarios WHERE login = ? AND id <> ?').get(lg, id || 0)) throw erro('Já existe um usuário com este login');
  if (senha !== undefined && senha !== '' && String(senha).length < 8) throw erro('A senha deve ter pelo menos 8 caracteres');
  const ativoN = ativo === false ? 0 : 1;
  if (id) {
    if (!db.prepare('SELECT 1 FROM usuarios WHERE id = ? AND perfil_id = ?').get(id, perfil.id)) throw erro('Gerador não encontrado', 404);
    db.prepare('UPDATE usuarios SET nome = ?, login = ?, ativo = ? WHERE id = ?').run(nm, lg, ativoN, id);
    if (senha) db.prepare('UPDATE usuarios SET senha_hash = ?, trocar_senha = 1 WHERE id = ?').run(hashSenha(senha), id);
    if (!ativoN || senha) db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(id);
    return { id: Number(id) };
  }
  if (!senha) throw erro('Informe a senha inicial');
  // Senha definida pelo licenciador: o gerador troca no primeiro acesso.
  const r = db.prepare('INSERT INTO usuarios (nome, login, senha_hash, perfil_id, ativo, oculto, trocar_senha) VALUES (?, ?, ?, ?, ?, 1, 1)')
    .run(nm, lg, hashSenha(senha), perfil.id, ativoN);
  return { id: Number(r.lastInsertRowid) };
}

export function excluirGerador(id) {
  const r = db.prepare('DELETE FROM usuarios WHERE id = ? AND perfil_id = ?').run(id, perfilGerador().id);
  if (!r.changes) throw erro('Gerador não encontrado', 404);
}

// ---------------- Tokens ----------------
const b64 = (buf) => Buffer.from(buf).toString('base64url');
const assinar = (dados) => {
  if (!SEGREDO) throw Object.assign(new Error('Licenciamento não configurado nesta instalação (licenca.segredo no config.json).'), { status: 503 });
  return createHmac('sha256', SEGREDO).update(dados).digest().subarray(0, 18);
};
const hoje = () => new Date().toLocaleDateString('sv-SE');
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });

/** Gera N tokens com o vencimento informado. */
export function gerarTokens({ quantidade = 1, vencimento, cliente = '' }, usuario = null) {
  const qtd = Number(quantidade);
  if (!Number.isInteger(qtd) || qtd < 1 || qtd > 100) throw erro('Quantidade deve ser entre 1 e 100');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vencimento || '')) throw erro('Informe o vencimento (AAAA-MM-DD)');
  if (new Date(`${vencimento}T12:00:00Z`).toISOString?.().slice(0, 10) !== vencimento) throw erro('Data de vencimento inexistente');
  if (vencimento < hoje()) throw erro('O vencimento não pode ser no passado');
  const cli = String(cliente || '').trim().slice(0, 60);
  const ins = db.prepare('INSERT INTO tokens_gerados (id, token, vencimento, cliente, gerado_por, gerado_por_nome) VALUES (?, ?, ?, ?, ?, ?)');
  const tokens = [];
  for (let n = 0; n < qtd; n++) {
    const payload = { i: randomBytes(6).toString('hex'), v: vencimento, e: hoje(), ...(cli ? { c: cli } : {}) };
    const corpo = b64(JSON.stringify(payload));
    const token = `${PREFIXO}-${corpo}.${b64(assinar(`${PREFIXO}-${corpo}`))}`;
    ins.run(payload.i, token, vencimento, cli || null, usuario?.id || null, usuario ? `${usuario.nome} (${usuario.login})` : null);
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

/** Histórico de tokens. O licenciador vê todos; o gerador vê só os que ele gerou (sem situação de uso/revogação). */
export function listarTokensGerados(usuario = null) {
  if (usuario && !usuario.permissoes?.includes(PERM_LICENCIADOR)) {
    return db.prepare('SELECT id, token, vencimento, cliente, gerado_em FROM tokens_gerados WHERE gerado_por = ? ORDER BY gerado_em DESC LIMIT 200').all(usuario.id);
  }
  return db.prepare(`SELECT g.*, (SELECT 1 FROM licencas l WHERE l.id = g.id) AS utilizado_aqui,
                            (SELECT 1 FROM licencas_revogadas r WHERE r.id = g.id) AS revogado
                       FROM tokens_gerados g ORDER BY g.gerado_em DESC LIMIT 200`).all();
}
