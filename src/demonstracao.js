// Modo demonstração (showroom): pelo painel, apaga as passagens de teste (entrada/saída) do painel e dos históricos
// de alunos e funcionários, para a próxima demonstração começar limpa. Desligado por padrão; liga-se em Admin → Diagnóstico.
import { unlinkSync } from 'node:fs';
import { join, basename } from 'node:path';
import { db, getEstado, setEstado } from './db.js';
import { DIR_EVENTOS } from './config.js';
import { desfazerRecadosDaPassagem } from './recados.js';

const erro = (status, msg) => Object.assign(new Error(msg), { status });
const CHAVE = 'modo_demonstracao';
const HOJE_FILA = "date(chegada) = date('now','localtime')";
const HOJE_EVENTO = "date(utc, 'unixepoch', 'localtime') = date('now','localtime')";

export const demonstracaoAtiva = () => getEstado(CHAVE) === '1';

export function definirDemonstracao(ativo, usuario = null) {
  if (typeof ativo !== 'boolean') throw erro(400, 'Informe ativo: true ou false');
  setEstado(CHAVE, ativo ? '1' : '0');
  console.log(`[demonstração] modo ${ativo ? 'ligado' : 'desligado'} por ${usuario?.login || '?'}`);
  return { ativo };
}

/**
 * Acessos apagados não podem voltar: o leitor é consultado a partir do último horário lido (inclusive) e a
 * "Recuperar eventos" relê horas para trás. Guarda, por pessoa, o horário do último acesso apagado.
 */
const chaveCorte = (userId) => `limpo_ate:${userId ?? ''}`;
export const acessoApagado = (utc, userId) => {
  const corte = getEstado(chaveCorte(userId));
  return corte !== null && Number(utc) <= Number(corte);
};

/** Pessoas (responsáveis e funcionários) com passagens hoje (ou em qualquer dia) e os acessos não identificados. */
export function pessoasDaDemonstracao({ anteriores = false } = {}) {
  const fe = anteriores ? '1' : HOJE_EVENTO, ff = anteriores ? '1' : HOJE_FILA;
  const pessoas = db.prepare(`
    SELECT * FROM (
      SELECT r.id, r.nome, r.tipo, r.parentesco, r.cargo,
             (SELECT COUNT(*) FROM eventos e WHERE e.user_id = CAST(r.id AS TEXT) AND ${fe}) AS acessos,
             (SELECT COUNT(*) FROM fila_retirada f WHERE f.responsavel_id = r.id AND ${ff}) AS passagens
        FROM responsaveis r)
     WHERE acessos > 0 OR passagens > 0
  ORDER BY nome`).all().map((p) => ({ ...p }));
  const outros = db.prepare(`SELECT COUNT(*) AS n FROM eventos WHERE ${fe} AND (user_id IS NULL OR user_id NOT IN (SELECT CAST(id AS TEXT) FROM responsaveis))`).get().n;
  return { ativo: demonstracaoAtiva(), pessoas, outros };
}

/**
 * Apaga as passagens de uma pessoa (pessoa = id) ou de todos (sem pessoa), de hoje ou de todos os dias (anteriores).
 * Leva junto: cards da fila, acessos (histórico de alunos e de funcionários), fotos dos acessos e os recados registrados
 * nesses cards. Baixas de recados feitas nesses cards voltam a pendente (com log). Os cadastros não mudam.
 */
export function limparDemonstracao({ pessoa = null, anteriores = false } = {}, usuario = null) {
  if (!demonstracaoAtiva()) throw erro(409, 'O modo demonstração está desligado (Admin → Diagnóstico → Modo demonstração)');
  const id = pessoa === null || pessoa === undefined || pessoa === '' ? null : Number(pessoa);
  if (id !== null && !(Number.isInteger(id) && id > 0)) throw erro(400, 'Pessoa inválida');
  if (id !== null && !db.prepare('SELECT 1 FROM responsaveis WHERE id = ?').get(id)) throw erro(404, 'Pessoa não encontrada');
  const fe = anteriores ? '1' : HOJE_EVENTO, ff = anteriores ? '1' : HOJE_FILA;
  const cards = db.prepare(`SELECT id FROM fila_retirada WHERE ${ff}${id ? ' AND responsavel_id = ?' : ''}`).all(...(id ? [id] : []));
  const acessos = db.prepare(`SELECT id, utc, user_id, foto_evento FROM eventos WHERE ${fe}${id ? ' AND user_id = ?' : ''}`).all(...(id ? [String(id)] : []));
  let recados = 0, reabertos = 0;
  db.exec('BEGIN');
  try {
    const delRec = db.prepare('DELETE FROM recados WHERE fila_origem_id = ?');
    const delCard = db.prepare('DELETE FROM fila_retirada WHERE id = ?');
    for (const c of cards) reabertos += desfazerRecadosDaPassagem(c.id, 'retirada', usuario ? { ...usuario, nome: `${usuario.nome} (limpeza da demonstração)` } : null);
    for (const c of cards) { recados += delRec.run(c.id).changes; delCard.run(c.id); }
    const delEv = db.prepare('DELETE FROM eventos WHERE id = ?');
    const maior = new Map();
    for (const e of acessos) { delEv.run(e.id); maior.set(e.user_id, Math.max(maior.get(e.user_id) ?? 0, Number(e.utc))); }
    for (const [uid, utc] of maior) { const k = chaveCorte(uid); if (utc > Number(getEstado(k, 0))) setEstado(k, String(utc)); }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  let fotos = 0;
  for (const e of acessos) if (e.foto_evento) { try { unlinkSync(join(DIR_EVENTOS, basename(e.foto_evento))); fotos++; } catch {} }
  const quem = id ? db.prepare('SELECT nome FROM responsaveis WHERE id = ?').get(id).nome : 'todos';
  console.log(`[demonstração] ${usuario?.login || '?'} limpou ${quem} (${anteriores ? 'todos os dias' : 'hoje'}): ${cards.length} passagem(ns), ${acessos.length} acesso(s), ${recados} recado(s) apagados, ${reabertos} reaberto(s)`);
  return { passagens: cards.length, acessos: acessos.length, recados, reabertos, fotos };
}
