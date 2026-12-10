// Usuários da plataforma, perfis de acesso (permissões) e sessões por cookie.
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';
import { config } from './config.js';

/** Permissões disponíveis (chave → descrição exibida no cadastro de perfis). */
export const PERMISSOES = {
  'painel.ver': 'Ver a fila de retirada (painel da TV)',
  'painel.entregar': 'Confirmar entrega, escrever observação, conferir recados e desfazer',
  cadastros: 'Cadastrar responsáveis, alunos e turmas',
  recados: 'Recados e itens para devolver (aba Recados: cadastrar, dar baixa e relatório)',
  historico: 'Ver histórico e exportar relatórios',
  leitor: 'Operar o leitor facial (relógio, recuperar eventos, reenviar)',
  dispositivos: 'Cadastrar dispositivos e inserir tokens de licença',
  backup: 'Configurar e executar backups do banco de dados',
  diagnostico: 'Ver o mapa de funcionalidades, verificar o sistema e executar os testes',
  identidade: 'Alterar a identidade visual',
  usuarios: 'Gerenciar usuários e perfis de acesso',
};

export const PERFIS_PADRAO = [
  { nome: 'Administrador', permissoes: Object.keys(PERMISSOES) },
  { nome: 'Secretaria', permissoes: ['painel.ver', 'painel.entregar', 'cadastros', 'recados', 'historico'] },
  { nome: 'Portaria', permissoes: ['painel.ver', 'painel.entregar'] },
];

db.exec(`
  CREATE TABLE IF NOT EXISTS perfis (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    nome       TEXT NOT NULL UNIQUE,
    permissoes TEXT NOT NULL DEFAULT '[]'
  );
  CREATE TABLE IF NOT EXISTS usuarios (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    nome       TEXT NOT NULL,
    login      TEXT NOT NULL UNIQUE COLLATE NOCASE,
    senha_hash TEXT NOT NULL,
    perfil_id  INTEGER NOT NULL REFERENCES perfis(id),
    ativo      INTEGER NOT NULL DEFAULT 1,
    criado_em  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    ultimo_acesso TEXT
  );
  CREATE TABLE IF NOT EXISTS sessoes (
    token      TEXT PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    expira_em  INTEGER NOT NULL
  );
`);

// Migração: colunas de usuário/perfil oculto (licenciador).
for (const [tabela, col] of [['usuarios', 'oculto'], ['perfis', 'oculto'], ['usuarios', 'trocar_senha']]) {
  if (!db.prepare(`PRAGMA table_info(${tabela})`).all().some((c) => c.name === col)) db.exec(`ALTER TABLE ${tabela} ADD COLUMN ${col} INTEGER NOT NULL DEFAULT 0`);
}

// Migração: e-mail do usuário (opcional; usado no "Esqueceu a senha?").
if (!db.prepare('PRAGMA table_info(usuarios)').all().some((c) => c.name === 'email')) db.exec('ALTER TABLE usuarios ADD COLUMN email TEXT');

// Migração: quem confirmou a entrega na fila.
const colunasFila = db.prepare('PRAGMA table_info(fila_retirada)').all().map((c) => c.name);
if (!colunasFila.includes('entregue_por')) db.exec('ALTER TABLE fila_retirada ADD COLUMN entregue_por INTEGER');
if (!colunasFila.includes('entregue_por_nome')) db.exec('ALTER TABLE fila_retirada ADD COLUMN entregue_por_nome TEXT');

// Primeira execução: perfis padrão + usuário admin com a senha do config.json.
if (!db.prepare('SELECT 1 FROM perfis LIMIT 1').get()) {
  const ins = db.prepare('INSERT INTO perfis (nome, permissoes) VALUES (?, ?)');
  for (const p of PERFIS_PADRAO) ins.run(p.nome, JSON.stringify(p.permissoes));
}
// Migração: perfis que gerenciam usuários ganham a permissão nova de dispositivos (uma vez).
// Migração: perfis que cadastram alunos ganham a permissão de recados (uma vez).
if (!db.prepare("SELECT 1 FROM estado WHERE chave = 'mig_perm_recados'").get()) {
  for (const p of db.prepare("SELECT id, permissoes FROM perfis WHERE oculto = 0 AND permissoes LIKE '%\"cadastros\"%'").all()) {
    const lista = JSON.parse(p.permissoes);
    if (!lista.includes('recados')) db.prepare('UPDATE perfis SET permissoes = ? WHERE id = ?').run(JSON.stringify([...lista, 'recados']), p.id);
  }
  db.prepare("INSERT INTO estado (chave, valor) VALUES ('mig_perm_recados', '1')").run();
}
// Migração: perfis que gerenciam usuários ganham a permissão de diagnóstico (uma vez).
if (!db.prepare("SELECT 1 FROM estado WHERE chave = 'mig_perm_diagnostico'").get()) {
  for (const p of db.prepare("SELECT id, permissoes FROM perfis WHERE oculto = 0 AND permissoes LIKE '%\"usuarios\"%'").all()) {
    const lista = JSON.parse(p.permissoes);
    if (!lista.includes('diagnostico')) db.prepare('UPDATE perfis SET permissoes = ? WHERE id = ?').run(JSON.stringify([...lista, 'diagnostico']), p.id);
  }
  db.prepare("INSERT INTO estado (chave, valor) VALUES ('mig_perm_diagnostico', '1')").run();
}

// Migração: perfis que gerenciam usuários ganham a permissão de backup (uma vez).
if (!db.prepare("SELECT 1 FROM estado WHERE chave = 'mig_perm_backup'").get()) {
  for (const p of db.prepare("SELECT id, permissoes FROM perfis WHERE oculto = 0 AND permissoes LIKE '%\"usuarios\"%'").all()) {
    const lista = JSON.parse(p.permissoes);
    if (!lista.includes('backup')) db.prepare('UPDATE perfis SET permissoes = ? WHERE id = ?').run(JSON.stringify([...lista, 'backup']), p.id);
  }
  db.prepare("INSERT INTO estado (chave, valor) VALUES ('mig_perm_backup', '1')").run();
}

if (!db.prepare("SELECT 1 FROM estado WHERE chave = 'mig_perm_dispositivos'").get()) {
  for (const p of db.prepare("SELECT id, permissoes FROM perfis WHERE oculto = 0 AND permissoes LIKE '%\"usuarios\"%'").all()) {
    const lista = JSON.parse(p.permissoes);
    if (!lista.includes('dispositivos')) db.prepare('UPDATE perfis SET permissoes = ? WHERE id = ?').run(JSON.stringify([...lista, 'dispositivos']), p.id);
  }
  db.prepare("INSERT INTO estado (chave, valor) VALUES ('mig_perm_dispositivos', '1')").run();
}

if (!db.prepare('SELECT 1 FROM usuarios WHERE oculto = 0 LIMIT 1').get()) {
  const adm = db.prepare("SELECT id FROM perfis WHERE nome = 'Administrador'").get() || db.prepare('SELECT id FROM perfis WHERE oculto = 0 LIMIT 1').get();
  db.prepare('INSERT INTO usuarios (nome, login, senha_hash, perfil_id, trocar_senha) VALUES (?, ?, ?, ?, 1)')
    .run('Administrador', 'admin', hashSenha(config.admin.senha), adm.id);
  console.log("[auth] usuário inicial criado: login 'admin' com a senha de config.json (admin.senha). A troca será exigida no primeiro acesso.");
}
// Quem ainda usa a senha inicial do config.json precisa trocá-la no próximo acesso.
{
  const adm = db.prepare("SELECT id, senha_hash FROM usuarios WHERE login = 'admin' AND oculto = 0").get();
  if (adm && conferirSenha(config.admin.senha, adm.senha_hash)) db.prepare('UPDATE usuarios SET trocar_senha = 1 WHERE id = ?').run(adm.id);
}

// ---------------- Senhas ----------------
export function hashSenha(senha) {
  const sal = randomBytes(16);
  return `scrypt:${sal.toString('hex')}:${scryptSync(String(senha), sal, 64).toString('hex')}`;
}

export function conferirSenha(senha, hash) {
  const [alg, salHex, chaveHex] = String(hash).split(':');
  if (alg !== 'scrypt') return false;
  const chave = Buffer.from(chaveHex, 'hex');
  const calc = scryptSync(String(senha), Buffer.from(salHex, 'hex'), chave.length);
  return timingSafeEqual(chave, calc);
}

export function validarSenhaNova(senha) {
  if (typeof senha !== 'string' || senha.length < 6) throw Object.assign(new Error('A senha deve ter pelo menos 6 caracteres'), { status: 400 });
}

// ---------------- Sessões ----------------
const COOKIE = 'sessao';
const DURACAO_MS = () => (config.sessaoDias || 30) * 86400_000;

function lerCookie(req, nome) {
  const m = new RegExp(`(?:^|;\\s*)${nome}=([^;]+)`).exec(req.headers.cookie || '');
  return m ? decodeURIComponent(m[1]) : null;
}

export function cookieSessao(token, maxAgeSeg, seguro = false) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeg}${seguro ? '; Secure' : ''}`;
}
export const tokenDaRequisicao = (req) => lerCookie(req, COOKIE);

// Limite de tentativas de login: 8 erros por login+IP ou 30 por IP em 15 minutos → espera.
const JANELA_LOGIN_MS = 15 * 60_000;
const falhasLogin = new Map(); // chave -> [instantes]
const recentes = (k) => (falhasLogin.get(k) || []).filter((t) => Date.now() - t < JANELA_LOGIN_MS);
function registrarFalha(...chaves) { for (const k of chaves) falhasLogin.set(k, [...recentes(k), Date.now()]); }
setInterval(() => { for (const k of falhasLogin.keys()) if (!recentes(k).length) falhasLogin.delete(k); }, JANELA_LOGIN_MS).unref?.();
let hashFicticio = null; // comparado quando o login não existe: mesmo custo de um login real

export function login(loginTxt, senha, ip = '') {
  const lg = String(loginTxt || '').trim();
  const kLogin = `l:${lg.toLowerCase()}|${ip}`, kIp = `i:${ip}`;
  if (recentes(kLogin).length >= 8 || recentes(kIp).length >= 30) {
    throw Object.assign(new Error('Muitas tentativas de login. Aguarde alguns minutos e tente de novo.'), { status: 429 });
  }
  const u = db.prepare('SELECT * FROM usuarios WHERE login = ?').get(lg);
  hashFicticio ||= hashSenha(randomBytes(16).toString('hex'));
  const ok = u ? conferirSenha(senha, u.senha_hash) : (conferirSenha(String(senha || ''), hashFicticio), false);
  if (!u || !ok) { registrarFalha(kLogin, kIp); throw Object.assign(new Error('Usuário ou senha inválidos'), { status: 401 }); }
  falhasLogin.delete(kLogin);
  if (!u.ativo) throw Object.assign(new Error('Usuário desativado. Procure o administrador.'), { status: 403 });
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessoes (token, usuario_id, expira_em) VALUES (?, ?, ?)').run(token, u.id, Date.now() + DURACAO_MS());
  db.prepare("UPDATE usuarios SET ultimo_acesso = datetime('now','localtime') WHERE id = ?").run(u.id);
  db.prepare('DELETE FROM sessoes WHERE expira_em < ?').run(Date.now());
  return { token, maxAge: Math.floor(DURACAO_MS() / 1000) };
}

export function logout(req) {
  const t = lerCookie(req, COOKIE);
  if (t) db.prepare('DELETE FROM sessoes WHERE token = ?').run(t);
}

/** Usuário da sessão (com permissões) ou null. Renova a validade (sessão deslizante). */
export function usuarioDaRequisicao(req) {
  const t = lerCookie(req, COOKIE);
  if (!t) return null;
  const s = db.prepare(`
    SELECT u.id, u.nome, u.login, u.ativo, u.trocar_senha, p.id AS perfil_id, p.nome AS perfil, p.permissoes, s.expira_em
      FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id JOIN perfis p ON p.id = u.perfil_id
     WHERE s.token = ?`).get(t);
  if (!s || s.expira_em < Date.now() || !s.ativo) return null;
  if (s.expira_em - Date.now() < DURACAO_MS() - 3600_000) {
    db.prepare('UPDATE sessoes SET expira_em = ? WHERE token = ?').run(Date.now() + DURACAO_MS(), t);
  }
  return { id: s.id, nome: s.nome, login: s.login, perfilId: s.perfil_id, perfil: s.perfil, permissoes: JSON.parse(s.permissoes), trocarSenha: !!s.trocar_senha };
}

export const temPermissao = (u, perm) => !!u && (!perm || String(perm).split('|').some((p) => u.permissoes.includes(p)));

// ---------------- Cadastro de usuários e perfis ----------------
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });

export function listarUsuarios() {
  return db.prepare(`SELECT u.id, u.nome, u.login, u.email, u.ativo, u.perfil_id, p.nome AS perfil, u.criado_em, u.ultimo_acesso
                       FROM usuarios u JOIN perfis p ON p.id = u.perfil_id WHERE u.oculto = 0 ORDER BY u.nome`).all();
}

function contarAdminsAtivos(excetoUsuarioId = 0) {
  return db.prepare(`SELECT COUNT(*) AS n FROM usuarios u JOIN perfis p ON p.id = u.perfil_id
                      WHERE u.ativo = 1 AND u.oculto = 0 AND u.id <> ? AND p.permissoes LIKE '%"usuarios"%'`).get(excetoUsuarioId).n;
}

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

export function salvarUsuario(id, { nome, login: lg, email, senha, perfil_id, ativo }) {
  if (!nome?.trim()) throw erro('Nome obrigatório');
  const emailN = String(email ?? '').trim().toLowerCase() || null;
  if (emailN && (!EMAIL_RE.test(emailN) || emailN.length > 120)) throw erro('E-mail inválido');
  if (!/^[a-z0-9._-]{3,40}$/i.test(lg || '')) throw erro('Login deve ter 3 a 40 caracteres (letras, números, ponto, hífen ou _)');
  const perfil = db.prepare('SELECT * FROM perfis WHERE id = ? AND oculto = 0').get(Number(perfil_id) || 0);
  if (!perfil) throw erro('Selecione um perfil');
  if (id && db.prepare('SELECT 1 FROM usuarios WHERE id = ? AND oculto = 1').get(id)) throw erro('Usuário não encontrado', 404);
  const dup = db.prepare('SELECT id FROM usuarios WHERE login = ? AND id <> ?').get(lg, id || 0);
  if (dup) throw erro('Já existe um usuário com este login');
  const ativoN = ativo === false ? 0 : 1;
  if (id) {
    // Não permite remover o último usuário capaz de gerenciar usuários.
    const vaiGerenciar = ativoN && JSON.parse(perfil.permissoes).includes('usuarios');
    if (!vaiGerenciar && contarAdminsAtivos(id) === 0) throw erro('Este é o último usuário com permissão de gerenciar usuários');
    db.prepare('UPDATE usuarios SET nome = ?, login = ?, email = ?, perfil_id = ?, ativo = ? WHERE id = ?').run(nome.trim(), lg, emailN, perfil_id, ativoN, id);
    // Senha definida por outra pessoa: o usuário precisa trocá-la no próximo acesso.
    if (senha) { validarSenhaNova(senha); db.prepare('UPDATE usuarios SET senha_hash = ?, trocar_senha = 1 WHERE id = ?').run(hashSenha(senha), id); }
    if (!ativoN || senha) db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(id); // derruba sessões
    return { id: Number(id) };
  }
  validarSenhaNova(senha);
  const r = db.prepare('INSERT INTO usuarios (nome, login, email, senha_hash, perfil_id, ativo, trocar_senha) VALUES (?, ?, ?, ?, ?, ?, 1)')
    .run(nome.trim(), lg, emailN, hashSenha(senha), perfil_id, ativoN);
  return { id: Number(r.lastInsertRowid) };
}

export function excluirUsuario(id, atual) {
  if (db.prepare('SELECT 1 FROM usuarios WHERE id = ? AND oculto = 1').get(id)) throw erro('Usuário não encontrado', 404);
  if (Number(id) === atual.id) throw erro('Você não pode excluir o próprio usuário');
  if (contarAdminsAtivos(id) === 0) throw erro('Este é o último usuário com permissão de gerenciar usuários');
  db.prepare('DELETE FROM usuarios WHERE id = ?').run(id);
}

export function trocarMinhaSenha(usuarioId, atual, nova, tokenAtual = null) {
  const u = db.prepare('SELECT senha_hash FROM usuarios WHERE id = ?').get(usuarioId);
  if (!u || !conferirSenha(atual, u.senha_hash)) throw erro('Senha atual incorreta');
  validarSenhaNova(nova);
  if (nova === atual) throw erro('A nova senha deve ser diferente da atual');
  if (nova === config.admin.senha) throw erro('Não use a senha inicial do sistema');
  db.prepare('UPDATE usuarios SET senha_hash = ?, trocar_senha = 0 WHERE id = ?').run(hashSenha(nova), usuarioId);
  // As outras sessões deste usuário (outros navegadores) são encerradas; a atual continua.
  db.prepare('DELETE FROM sessoes WHERE usuario_id = ? AND token IS NOT ?').run(usuarioId, tokenAtual);
}

export function listarPerfis() {
  return db.prepare(`SELECT p.*, (SELECT COUNT(*) FROM usuarios u WHERE u.perfil_id = p.id) AS total_usuarios FROM perfis p WHERE p.oculto = 0 ORDER BY p.nome`)
    .all().map((p) => ({ ...p, permissoes: JSON.parse(p.permissoes) }));
}

export function salvarPerfil(id, { nome, permissoes = [] }) {
  if (id && db.prepare('SELECT 1 FROM perfis WHERE id = ? AND oculto = 1').get(id)) throw erro('Perfil não encontrado', 404);
  if (!nome?.trim()) throw erro('Nome do perfil obrigatório');
  if (!Array.isArray(permissoes)) throw erro('Permissões inválidas (esperada uma lista)');
  const validas = permissoes.filter((p) => p in PERMISSOES);
  const dup = db.prepare('SELECT id FROM perfis WHERE nome = ? AND id <> ?').get(nome.trim(), id || 0);
  if (dup) throw erro('Já existe um perfil com este nome');
  if (id) {
    if (!validas.includes('usuarios')) {
      const restantes = db.prepare(`SELECT COUNT(*) AS n FROM usuarios u JOIN perfis p ON p.id = u.perfil_id
                                     WHERE u.ativo = 1 AND u.oculto = 0 AND p.id <> ? AND p.permissoes LIKE '%"usuarios"%'`).get(id).n;
      if (restantes === 0) throw erro('Ao menos um perfil em uso precisa da permissão "Gerenciar usuários"');
    }
    db.prepare('UPDATE perfis SET nome = ?, permissoes = ? WHERE id = ?').run(nome.trim(), JSON.stringify(validas), id);
    return { id: Number(id) };
  }
  const r = db.prepare('INSERT INTO perfis (nome, permissoes) VALUES (?, ?)').run(nome.trim(), JSON.stringify(validas));
  return { id: Number(r.lastInsertRowid) };
}

export function excluirPerfil(id) {
  if (db.prepare('SELECT 1 FROM perfis WHERE id = ? AND oculto = 1').get(id)) throw erro('Perfil não encontrado', 404);
  const n = db.prepare('SELECT COUNT(*) AS n FROM usuarios WHERE perfil_id = ?').get(id).n;
  if (n) throw erro(`Perfil em uso por ${n} usuário(s). Mude o perfil deles antes de excluir.`);
  db.prepare('DELETE FROM perfis WHERE id = ?').run(id);
}
