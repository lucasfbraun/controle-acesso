// Redefinição do banco de dados (só o licenciador): volta a escola ao estado de instalação nova.
// Apaga: usuários da escola, perfis personalizados, turmas, alunos, responsáveis, funcionários, vínculos,
// histórico (acessos e retiradas), fotos e pedidos de redefinição de senha. Recria o usuário "admin"
// com a senha inicial do config.json (troca exigida no primeiro acesso).
// Mantém: licenciador e geradores de tokens, licenças/tokens (um token usado não pode ser reaproveitado),
// revogações, identidade visual, e-mail (SMTP), backup e retenção. Dispositivos ficam, a não ser que se peça para removê-los.
// Antes de apagar: confere a senha do licenciador e a frase de confirmação e gera um backup de segurança.
import { readdirSync, unlinkSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { db, setEstado } from './db.js';
import { config, DIR_FOTOS, DIR_EVENTOS } from './config.js';
import { conferirSenha, hashSenha, PERFIS_PADRAO } from './auth.js';
import { fazerBackup } from './backup.js';
import { excluirDispositivo, removerPessoasDosDispositivos } from './dispositivos.js';

export const FRASE_CONFIRMACAO = 'REDEFINIR';
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });

/** Quantidades atuais (para a tela mostrar o que será apagado). */
export function resumoRedefinicao() {
  const n = (sql) => db.prepare(sql).get().n;
  return {
    usuarios: n('SELECT COUNT(*) AS n FROM usuarios WHERE oculto = 0'),
    turmas: n('SELECT COUNT(*) AS n FROM turmas'),
    alunos: n('SELECT COUNT(*) AS n FROM alunos'),
    responsaveis: n("SELECT COUNT(*) AS n FROM responsaveis WHERE tipo = 'responsavel' AND sync_status <> 'excluido'"),
    funcionarios: n("SELECT COUNT(*) AS n FROM responsaveis WHERE tipo = 'funcionario' AND sync_status <> 'excluido'"),
    acessos: n('SELECT COUNT(*) AS n FROM eventos'),
    retiradas: n('SELECT COUNT(*) AS n FROM fila_retirada'),
    recados: n('SELECT COUNT(*) AS n FROM recados'),
    dispositivos: n('SELECT COUNT(*) AS n FROM dispositivos'),
  };
}

function limparPasta(dir) {
  mkdirSync(dir, { recursive: true });
  let n = 0;
  for (const f of readdirSync(dir)) { try { unlinkSync(join(dir, f)); n++; } catch {} }
  return n;
}

export async function redefinirBanco({ senha, confirmacao, removerDispositivos = false } = {}, usuario) {
  if (String(confirmacao || '').trim().toUpperCase() !== FRASE_CONFIRMACAO) throw erro(`Digite ${FRASE_CONFIRMACAO} para confirmar`);
  const atual = db.prepare('SELECT senha_hash FROM usuarios WHERE id = ?').get(usuario?.id);
  if (!atual || !conferirSenha(String(senha || ''), atual.senha_hash)) throw erro('Senha do licenciador incorreta', 403);

  const antes = resumoRedefinicao();
  let backup = null, avisoBackup = null;
  try { backup = (await fazerBackup({ motivo: 'antes-de-redefinir' }))?.arquivo || null; }
  catch (e) { avisoBackup = `Backup de segurança não gerado: ${e.message}`; console.warn('[redefinir]', avisoBackup); }

  // Pessoas a remover dos leitores (feito depois, em segundo plano). Os IDs não são reaproveitados
  // (a sequência de responsáveis não é zerada), então um cadastro novo nunca coincide com um antigo.
  const pessoas = db.prepare('SELECT id FROM responsaveis').all().map((r) => r.id);
  const dispositivos = db.prepare('SELECT id FROM dispositivos').all().map((d) => d.id);
  if (removerDispositivos) for (const id of dispositivos) excluirDispositivo(id); // libera as licenças (continuam registradas)

  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    for (const t of ['recados', 'fila_retirada', 'eventos', 'responsavel_aluno', 'responsavel_dispositivo', 'senha_redefinicoes']) {
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)) db.exec(`DELETE FROM ${t}`);
    }
    db.exec('DELETE FROM responsaveis');
    db.exec('DELETE FROM alunos');
    db.exec('DELETE FROM turmas');
    db.exec("DELETE FROM estado WHERE chave = 'horarios_saida'"); // horários de saída voltam ao padrão
    db.exec('DELETE FROM sessoes WHERE usuario_id IN (SELECT id FROM usuarios WHERE oculto = 0)');
    db.exec('DELETE FROM usuarios WHERE oculto = 0');
    db.exec('DELETE FROM perfis WHERE oculto = 0');
    // Contadores zerados para as tabelas da escola (exceto responsáveis: IDs do leitor não se repetem)
    db.exec("DELETE FROM sqlite_sequence WHERE name IN ('recados', 'fila_retirada', 'eventos', 'alunos', 'turmas')");
    // Perfis padrão e o admin inicial
    const ins = db.prepare('INSERT INTO perfis (nome, permissoes) VALUES (?, ?)');
    for (const p of PERFIS_PADRAO) ins.run(p.nome, JSON.stringify(p.permissoes));
    const adm = db.prepare("SELECT id FROM perfis WHERE nome = 'Administrador'").get();
    db.prepare('INSERT INTO usuarios (nome, login, senha_hash, perfil_id, trocar_senha) VALUES (?, ?, ?, ?, 1)')
      .run('Administrador', 'admin', hashSenha(config.admin.senha), adm.id);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  // Leitura de eventos dos leitores continua de agora (não reimporta acessos antigos guardados no aparelho)
  const agora = Math.floor(Date.now() / 1000);
  for (const id of db.prepare('SELECT id FROM dispositivos').all().map((d) => d.id)) setEstado(`ultimo_utc:${id}`, agora);

  const fotos = limparPasta(DIR_FOTOS) + limparPasta(DIR_EVENTOS);
  if (!removerDispositivos && pessoas.length) {
    removerPessoasDosDispositivos(pessoas)
      .then((r) => console.log(`[redefinir] removidos dos leitores: ${r.removidos} (falhas: ${r.falhas})`))
      .catch((e) => console.warn('[redefinir] remoção nos leitores:', e.message));
  }
  console.log(`[redefinir] banco redefinido por ${usuario.login}: ${JSON.stringify(antes)}`);
  return { ok: true, apagados: antes, fotos, backup, avisoBackup, dispositivosRemovidos: removerDispositivos ? dispositivos.length : 0,
    adminLogin: 'admin' };
}
