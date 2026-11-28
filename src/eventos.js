// Processa eventos de acesso e distribui para os painéis conectados (Server-Sent Events).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { db } from './db.js';
import { DIR_EVENTOS, config } from './config.js';

// ---------------- Hub SSE ----------------
const clientes = new Set();

export function conectarPainel(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.write('retry: 3000\n\n');
  clientes.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 15000);
  req.on('close', () => { clearInterval(ping); clientes.delete(res); });
  return res;
}

export function transmitir(tipo, dados) {
  const msg = `event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`;
  for (const c of clientes) c.write(msg);
}

export const totalPaineis = () => clientes.size;

// ---------------- Montagem do card ----------------
export function montarRetirada(responsavelId) {
  const r = db.prepare('SELECT id, nome, parentesco, foto FROM responsaveis WHERE id = ?').get(responsavelId);
  if (!r) return null;
  const criancas = db.prepare(`
    SELECT a.id, a.nome, a.foto, t.nome AS turma, t.periodo
      FROM responsavel_aluno ra
      JOIN alunos a ON a.id = ra.aluno_id AND a.ativo = 1
 LEFT JOIN turmas t ON t.id = a.turma_id
     WHERE ra.responsavel_id = ?
  ORDER BY t.nome, a.nome`).all(responsavelId);
  return { responsavel: { ...r }, criancas: criancas.map((c) => ({ ...c })) };
}

// ---------------- Processamento ----------------
const METODO_FACE = new Set([15, 44]);

/**
 * Registra um evento de acesso e, se for um responsável liberado e recente, exibe no painel.
 * @returns {{novo:boolean, exibido:boolean}}
 */
export function processarAcesso({ utc, userId, liberado, metodo, erro, origem, fotoBase64 }) {
  const uid = userId ? String(userId) : null;
  const responsavelId = uid && /^\d+$/.test(uid) ? Number(uid) : null;
  const existe = responsavelId && db.prepare('SELECT 1 FROM responsaveis WHERE id = ?').get(responsavelId);

  let fotoEvento = null;
  if (fotoBase64) {
    fotoEvento = `ev-${utc}-${uid || 'x'}.jpg`;
    try { writeFileSync(join(DIR_EVENTOS, fotoEvento), Buffer.from(fotoBase64, 'base64')); } catch { fotoEvento = null; }
  }

  const r = db.prepare(`INSERT OR IGNORE INTO eventos (utc, user_id, responsavel_id, liberado, metodo, erro, origem, foto_evento)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(utc, uid, existe ? responsavelId : null, liberado ? 1 : 0, metodo ?? null, erro ?? null, origem, fotoEvento);
  const novo = r.changes > 0;
  if (!novo) return { novo: false, exibido: false };

  // Eventos recuperados só aparecem no painel se ainda estiverem dentro do tempo de exibição.
  const recente = origem !== 'recuperado' || Date.now() / 1000 - utc < config.painel.tempoExibicaoSegundos;

  if (liberado && existe && recente) {
    const card = montarRetirada(responsavelId);
    transmitir('retirada', { ...card, eventoId: Number(r.lastInsertRowid), recebidoEm: new Date().toISOString(), metodoFace: METODO_FACE.has(metodo) });
    return { novo, exibido: true };
  }
  transmitir('acesso', { userId: uid, liberado: !!liberado, erro, origem });
  return { novo, exibido: false };
}

/** Converte evento do stream attach (eventManager) para o formato interno. */
export function deStreamAttach(ev) {
  const d = ev.data || {};
  return {
    utc: Number(d.UTC || d.CreateTime || Math.floor(Date.now() / 1000)),
    userId: d.UserID,
    liberado: Number(d.Status) === 1,
    metodo: d.Method !== undefined ? Number(d.Method) : null,
    erro: d.ErrorCode !== undefined ? Number(d.ErrorCode) : null,
    origem: 'attach',
  };
}

/** Converte registro do recordFinder (AccessControlCardRec). */
export function deRegistro(rec) {
  return {
    utc: Number(rec.CreateTime),
    userId: rec.UserID,
    liberado: Number(rec.Status) === 1,
    metodo: Number(rec.Method),
    erro: Number(rec.ErrorCode),
    origem: 'recuperado',
  };
}

/** Converte item de Events[] do Servidor de Envio de Eventos (push). */
export function dePush(item) {
  const d = item.Data || {};
  return {
    utc: Number(d.UTC || d.CreateTime || Math.floor(Date.now() / 1000)),
    userId: d.UserID,
    liberado: Number(d.Status) === 1,
    metodo: d.Method !== undefined ? Number(d.Method) : null,
    erro: d.ErrorCode !== undefined ? Number(d.ErrorCode) : null,
    origem: 'push',
    fotoBase64: d.ImageEncode || null,
  };
}
