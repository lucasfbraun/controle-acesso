// "Esqueceu a senha?": envia por e-mail um link de uso único (válido por 30 minutos).
// - Resposta sempre igual, exista ou não o usuário (não revela logins nem e-mails cadastrados).
// - O token é guardado só como hash SHA-256; ao redefinir, todas as sessões do usuário caem.
// - O licenciador não usa este fluxo (a senha dele vem do config.json).
import { randomBytes, createHash } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { db } from './db.js';
import { config } from './config.js';
import { hashSenha, validarSenhaNova } from './auth.js';
import { enviarEmail, smtpConfigurado, obterConfigSmtp } from './email.js';
import { obterIdentidade } from './identidade.js';

const VALIDADE_MS = 30 * 60_000;
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');

db.exec(`
  CREATE TABLE IF NOT EXISTS senha_redefinicoes (
    token_hash TEXT PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    expira_em  INTEGER NOT NULL,
    criado_em  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);

// Limite simples por IP: 5 pedidos a cada 15 minutos.
const pedidos = new Map();
function limitar(ip) {
  const agora = Date.now();
  const lista = (pedidos.get(ip) || []).filter((t) => agora - t < 15 * 60_000);
  if (lista.length >= 5) throw erro('Muitas solicitações. Aguarde alguns minutos e tente de novo.', 429);
  lista.push(agora); pedidos.set(ip, lista);
}

export const recuperacaoDisponivel = () => smtpConfigurado();

function urlBase() {
  const configurada = obterConfigSmtp().urlSistema;
  if (configurada) return configurada;
  const ip = Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address || 'localhost';
  return `http://${ip}:${config.servidor.porta}`;
}

const MENSAGEM = 'Se existir um usuário com esse login ou e-mail e um e-mail cadastrado, enviamos um link para redefinir a senha. Verifique sua caixa de entrada (e o spam).';

/** Pede a redefinição. Sempre responde a mesma mensagem; o envio acontece em segundo plano. */
export function solicitarRedefinicao(identificador, ip = '') {
  if (!smtpConfigurado()) throw erro('A recuperação por e-mail não está configurada. Procure o administrador.', 503);
  const id = String(identificador || '').trim();
  if (!id || id.length > 120) throw erro('Informe seu login ou e-mail');
  limitar(ip);
  const alvos = db.prepare(`SELECT id, nome, email FROM usuarios
                             WHERE ativo = 1 AND oculto = 0 AND email IS NOT NULL AND email <> ''
                               AND (login = ? COLLATE NOCASE OR email = ? COLLATE NOCASE)`).all(id, id);
  db.prepare('DELETE FROM senha_redefinicoes WHERE expira_em < ?').run(Date.now());
  for (const u of alvos) {
    const token = randomBytes(32).toString('base64url');
    db.prepare('DELETE FROM senha_redefinicoes WHERE usuario_id = ?').run(u.id); // só o link mais recente vale
    db.prepare('INSERT INTO senha_redefinicoes (token_hash, usuario_id, expira_em) VALUES (?, ?, ?)').run(hash(token), u.id, Date.now() + VALIDADE_MS);
    enviarEmailRedefinicao(u, token).catch((e) => console.warn(`[senha] falha ao enviar e-mail de redefinição para o usuário ${u.id}: ${e.message}`));
  }
  return { ok: true, mensagem: MENSAGEM };
}

async function enviarEmailRedefinicao(u, token) {
  const { nomeEscola, corPrimaria } = obterIdentidade();
  const link = `${urlBase()}/redefinir-senha?token=${encodeURIComponent(token)}`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cor = /^#[0-9a-f]{6}$/i.test(corPrimaria || '') ? corPrimaria : '#6cbd45';
  await enviarEmail({
    para: u.email,
    assunto: `Redefinição de senha · ${nomeEscola}`,
    texto: `Olá, ${u.nome}.\n\nRecebemos um pedido para redefinir sua senha em ${nomeEscola}.\nAbra o link abaixo (válido por 30 minutos, uso único):\n\n${link}\n\nSe você não pediu, ignore este e-mail: sua senha continua a mesma.`,
    html: `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1d1d1f;max-width:520px;margin:0 auto;padding:24px">
      <h2 style="font-weight:600;margin:0 0 16px">${esc(nomeEscola)}</h2>
      <p>Olá, ${esc(u.nome)}.</p>
      <p>Recebemos um pedido para redefinir sua senha. O link vale por <b>30 minutos</b> e só pode ser usado uma vez.</p>
      <p style="margin:28px 0"><a href="${esc(link)}" style="background:${cor};color:#fff;text-decoration:none;padding:12px 24px;border-radius:999px;display:inline-block">Redefinir senha</a></p>
      <p style="color:#6e6e73;font-size:13px">Se o botão não funcionar, copie este endereço no navegador:<br>${esc(link)}</p>
      <p style="color:#6e6e73;font-size:13px">Se você não pediu, ignore este e-mail: sua senha continua a mesma.</p></div>`,
  });
}

function tokenValido(token) {
  const r = db.prepare(`SELECT r.usuario_id, r.expira_em, u.nome, u.login FROM senha_redefinicoes r JOIN usuarios u ON u.id = r.usuario_id
                         WHERE r.token_hash = ? AND u.ativo = 1 AND u.oculto = 0`).get(hash(token || ''));
  if (!r || r.expira_em < Date.now()) throw erro('Link inválido ou expirado. Peça um novo em "Esqueceu a senha?".');
  return r;
}

/** Confere o link (para a tela mostrar de quem é a conta). */
export function conferirToken(token) {
  const r = tokenValido(token);
  return { nome: r.nome, login: r.login };
}

/** Define a nova senha a partir do link. */
export function redefinirSenha(token, nova) {
  const r = tokenValido(token);
  validarSenhaNova(nova);
  if (nova === config.admin?.senha) throw erro('Não use a senha inicial do sistema');
  db.prepare('UPDATE usuarios SET senha_hash = ?, trocar_senha = 0 WHERE id = ?').run(hashSenha(nova), r.usuario_id);
  db.prepare('DELETE FROM senha_redefinicoes WHERE usuario_id = ?').run(r.usuario_id);
  db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(r.usuario_id);
  return { ok: true, login: r.login };
}
