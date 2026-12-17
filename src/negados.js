// Acessos NEGADOS no leitor exibidos no painel ("Comparecer à secretaria") até a portaria dar ciência.
import { db } from './db.js';
import { MOTIVOS_NEGADO } from './relatorios.js';

// Migração: marca do painel (1 = mostrar) e a ciência da portaria.
{
  const c = db.prepare('PRAGMA table_info(eventos)').all().map((x) => x.name);
  if (!c.includes('negado_painel')) db.exec('ALTER TABLE eventos ADD COLUMN negado_painel INTEGER');
  if (!c.includes('ciente_em')) db.exec('ALTER TABLE eventos ADD COLUMN ciente_em TEXT');
  if (!c.includes('ciente_por_nome')) db.exec('ALTER TABLE eventos ADD COLUMN ciente_por_nome TEXT');
}

/** Janela em que passagens seguidas da mesma pessoa não identificada viram um aviso só (o leitor repete o evento). */
const AGRUPAR_DESCONHECIDO_SEG = 120;

/**
 * Coloca um acesso negado (recente) no painel. A mesma pessoa negada de novo substitui o aviso anterior
 * ainda sem ciência; pessoa não identificada: avisos dentro de 2 min viram um só.
 */
export function registrarNegado(eventoId) {
  const e = db.prepare('SELECT id, utc, user_id, responsavel_id FROM eventos WHERE id = ?').get(eventoId);
  if (!e) return;
  if (e.responsavel_id) {
    db.prepare(`UPDATE eventos SET negado_painel = 0 WHERE negado_painel = 1 AND ciente_em IS NULL AND responsavel_id = ? AND id <> ?`).run(e.responsavel_id, e.id);
  } else {
    db.prepare(`UPDATE eventos SET negado_painel = 0 WHERE negado_painel = 1 AND ciente_em IS NULL AND responsavel_id IS NULL AND id <> ? AND utc >= ?`)
      .run(e.id, e.utc - AGRUPAR_DESCONHECIDO_SEG);
  }
  db.prepare('UPDATE eventos SET negado_painel = 1 WHERE id = ?').run(e.id);
}

/** Avisos de acesso negado de hoje ainda sem ciência (mais recente primeiro). */
export function negadosDoPainel() {
  const linhas = db.prepare(`
    SELECT e.id, datetime(e.utc, 'unixepoch', 'localtime') AS quando, e.erro, e.foto_evento, e.user_id,
           r.id AS pessoa_id, r.nome, r.tipo, r.parentesco, r.cargo, r.foto, r.ativo, d.nome AS dispositivo
      FROM eventos e
 LEFT JOIN responsaveis r ON r.id = e.responsavel_id
 LEFT JOIN dispositivos d ON d.id = e.dispositivo_id
     WHERE e.negado_painel = 1 AND e.ciente_em IS NULL AND date(e.utc, 'unixepoch', 'localtime') = date('now', 'localtime')
  ORDER BY e.utc DESC, e.id DESC LIMIT 20`).all();
  const alunos = db.prepare(`SELECT a.nome FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id AND a.ativo = 1 WHERE ra.responsavel_id = ? ORDER BY a.nome`);
  return linhas.map((l) => ({
    id: l.id, quando: l.quando, foto_evento: l.foto_evento, dispositivo: l.dispositivo,
    motivo: MOTIVOS_NEGADO[l.erro] || (l.erro ? `Código ${l.erro}` : ''),
    pessoa: l.pessoa_id ? {
      nome: l.nome, tipo: l.tipo, foto: l.foto, inativo: l.ativo === 0,
      detalhe: l.tipo === 'funcionario' ? (l.cargo || 'Funcionário') : (l.parentesco || 'Responsável'),
      alunos: l.tipo === 'responsavel' ? alunos.all(l.pessoa_id).map((a) => a.nome) : [],
    } : null,
  }));
}

/** A portaria viu o aviso: sai do painel e fica registrado quem deu ciência. */
export function darCiencia(id, usuario) {
  const r = db.prepare(`UPDATE eventos SET ciente_em = datetime('now','localtime'), ciente_por_nome = ? WHERE id = ? AND negado_painel = 1 AND ciente_em IS NULL`)
    .run(usuario?.nome || 'Portaria', Number(id));
  if (!r.changes) throw Object.assign(new Error('Este aviso não está mais no painel'), { status: 404 });
  return { ok: true };
}
