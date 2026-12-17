// Processa eventos de acesso e distribui para os painéis conectados (Server-Sent Events).
import { writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { db } from './db.js';
import { DIR_EVENTOS, config } from './config.js';
import { calcularSituacao, horarioDoDia, estaNoContraturno } from './horarios.js';
import { demonstracaoAtiva, acessoApagado } from './demonstracao.js';
import { registrarNegado, negadosDoPainel } from './negados.js';
import { recadosDoCard, pendenciasDaSaida, recadoDaEntrada, marcarVistos, desfazerRecadosDaPassagem, recadosDoDia } from './recados.js';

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
/** chegada ("AAAA-MM-DD HH:MM:SS", opcional): em dia de contraturno, mostra a turma em que o aluno está nesse horário. */
export function montarRetirada(responsavelId, chegada = null) {
  const r = db.prepare('SELECT id, nome, parentesco, foto FROM responsaveis WHERE id = ?').get(responsavelId);
  if (!r) return null;
  const criancas = db.prepare(`
    SELECT a.id, a.nome, a.foto, t.nome AS turma, t.periodo, a.horario_entrada, a.horario_saida,
           a.contraturno_turma_id, a.contraturno_dias, a.contraturno_entrada, a.contraturno_saida, ct.nome AS ct_nome, ct.periodo AS ct_periodo
      FROM responsavel_aluno ra
      JOIN alunos a ON a.id = ra.aluno_id AND a.ativo = 1
 LEFT JOIN turmas t ON t.id = a.turma_id
 LEFT JOIN turmas ct ON ct.id = a.contraturno_turma_id
     WHERE ra.responsavel_id = ?
  ORDER BY t.nome, a.nome`).all(responsavelId);
  return { responsavel: { ...r }, criancas: criancas.map((c) => {
    const base = { id: c.id, nome: c.nome, foto: c.foto, turma: c.turma, periodo: c.periodo };
    if (!chegada || !c.contraturno_turma_id) return base;
    const dia = horarioDoDia(c, chegada);
    return estaNoContraturno(dia, String(chegada).slice(11, 16)) ? { ...base, turma: c.ct_nome, periodo: c.ct_periodo, contraturno: true, turma_principal: c.turma } : base;
  }) };
}

// ---------------- Fila de retirada ----------------
// A fila é do dia: itens "aguardando" de hoje + entregues de hoje (para desfazer).
export function listarFila() {
  const itens = db.prepare(`
    SELECT f.id, f.responsavel_id, f.chegada, f.atraso_min, f.saida_prevista, f.movimento, f.situacao, f.diferenca_min, f.horario_previsto, f.status, f.entregue_em, f.observacao, f.obs_conferir, f.movimento_corrigido_por, f.entregue_por_nome, d.nome AS dispositivo
      FROM fila_retirada f
 LEFT JOIN eventos e ON e.id = f.evento_id
 LEFT JOIN dispositivos d ON d.id = e.dispositivo_id
     WHERE date(f.chegada) = date('now','localtime')
  ORDER BY f.chegada, f.id`).all();
  const montar = (f) => ({ ...f, ...montarRetirada(f.responsavel_id, f.chegada) });
  // Alunos já retirados hoje (por qualquer responsável): vale só para o dia corrente.
  const retirados = new Map();
  for (const f of itens) {
    if (f.status !== 'entregue' || f.movimento === 'entrega') continue; // entrega da manhã não conta como retirada
    const r = montarRetirada(f.responsavel_id);
    if (!r) continue;
    for (const c of r.criancas) {
      const atual = retirados.get(c.id);
      if (!atual || (f.entregue_em || '') < atual.em) retirados.set(c.id, { por: r.responsavel.nome, parentesco: r.responsavel.parentesco, em: f.entregue_em, mesmo: false, responsavel_id: f.responsavel_id });
    }
  }
  const marcar = (f) => {
    for (const c of f.criancas) {
      const x = retirados.get(c.id);
      if (x) c.retirado = { por: x.por, parentesco: x.parentesco, em: x.em, mesmo: x.responsavel_id === f.responsavel_id };
    }
    f.jaRetirados = f.criancas.filter((c) => c.retirado).length;
    f.obs_conferir = !!f.obs_conferir;
    // Recados do aluno: os de outras passagens (observação da entrada, secretaria, itens em aberto) e os registrados nesta
    Object.assign(f, recadosDoCard(f));
    f.pendentes = f.movimento === 'entrega' ? 0 : f.recados.filter((r) => r.exige).length;
    return f;
  };
  return {
    aguardando: itens.filter((f) => f.status === 'aguardando').map(montar).filter((f) => f.responsavel).map(marcar),
    entregues: itens.filter((f) => f.status === 'entregue').reverse().slice(0, 30).map(montar).filter((f) => f.responsavel),
    recadosDia: recadosDoDia(),
    negados: negadosDoPainel(),
    demonstracao: demonstracaoAtiva(),
  };
}

/** Card do painel ainda aguardando (com alunos, "já retirado" e recados), ou null. */
export const cardAguardando = (id) => listarFila().aguardando.find((f) => f.id === Number(id)) || null;

export const transmitirFila = () => transmitir('fila', listarFila());

/**
 * Coloca o responsável na fila com a situação em relação ao horário dos alunos (entrega/retirada,
 * adiantado/no horário/atrasado). Não duplica: leitura repetida (card dele ainda na fila, de até 30 min atrás)
 * reaproveita o card; fora disso, reaproveita só no MESMO movimento (uma entrega pendente de manhã não
 * impede a retirada da tarde).
 */
const REPETIDA_MIN = 30;
export function adicionarNaFila(responsavelId, eventoId, quando = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const chegada = `${quando.getFullYear()}-${pad(quando.getMonth() + 1)}-${pad(quando.getDate())} ${pad(quando.getHours())}:${pad(quando.getMinutes())}:${pad(quando.getSeconds())}`;
  const repetida = db.prepare(`SELECT id FROM fila_retirada WHERE responsavel_id = ? AND status = 'aguardando'
                          AND date(chegada) = date(?) AND chegada <= ? AND chegada >= datetime(?, '-${REPETIDA_MIN} minutes') ORDER BY chegada DESC`).get(responsavelId, chegada, chegada, chegada);
  if (repetida) return { id: repetida.id, novo: false };
  const s = calcularSituacao(responsavelId, chegada);
  const ja = db.prepare(`SELECT id FROM fila_retirada WHERE responsavel_id = ? AND status = 'aguardando'
                          AND date(chegada) = date('now','localtime') AND COALESCE(movimento, 'retirada') = ?`).get(responsavelId, s?.movimento || 'retirada');
  if (ja) return { id: ja.id, novo: false };
  const r = db.prepare(`INSERT INTO fila_retirada (responsavel_id, evento_id, chegada, atraso_min, saida_prevista, movimento, situacao, diferenca_min, horario_previsto, atraso_alunos)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(responsavelId, eventoId, chegada, s?.atraso_min ?? null, s?.saida_prevista ?? null, s?.movimento ?? null, s?.situacao ?? null, s?.diferenca_min ?? null, s?.previsto ?? null, s?.atraso_alunos ?? null);
  return { id: Number(r.lastInsertRowid), novo: true };
}

/**
 * Confirma o card. Saída com recado que exige conferência ainda aberto é recusada (409).
 * Entrega: a observação vira recado do aluno (aparece na saída). Retirada: avisos sem conferência ficam "exibidos".
 */
const erroFila = (status, msg) => Object.assign(new Error(msg), { status });
export function marcarEntregue(id, observacao, usuario) {
  const atual = db.prepare('SELECT status, entregue_por_nome FROM fila_retirada WHERE id = ?').get(Number(id));
  if (!atual) throw erroFila(404, 'Card não encontrado');
  // Dois painéis confirmando o mesmo card: vale a primeira confirmação
  if (atual.status === 'entregue') throw erroFila(409, `Este card já foi confirmado${atual.entregue_por_nome ? ` por ${atual.entregue_por_nome}` : ''}`);
  const f = cardAguardando(id);
  if (f) {
    const pend = pendenciasDaSaida(f);
    if (pend.length) {
      const nomes = pend.map((r) => `${r.tipo === 'item' ? 'devolver' : 'conferir'} "${r.texto.length > 40 ? r.texto.slice(0, 40) + '…' : r.texto}"`);
      throw Object.assign(new Error(`Confira os recados antes de entregar: ${nomes.join('; ')}`), { status: 409 });
    }
  }
  const r = db.prepare(`UPDATE fila_retirada SET status = 'entregue', entregue_em = datetime('now','localtime'),
                        observacao = COALESCE(?, observacao), entregue_por = ?, entregue_por_nome = ? WHERE id = ? AND status = 'aguardando'`)
    .run(observacao?.trim() || null, usuario?.id ?? null, usuario?.nome ?? null, id);
  if (f && r.changes) {
    if (observacao?.trim()) f.observacao = observacao.trim();
    if (f.movimento === 'entrega') recadoDaEntrada(f, usuario);
    else marcarVistos(f, usuario);
  }
  transmitirFila();
  return r.changes > 0;
}

export function desfazerEntrega(id, usuario = null) {
  const atual = db.prepare('SELECT responsavel_id, status FROM fila_retirada WHERE id = ?').get(id);
  if (!atual) throw erroFila(404, 'Card não encontrado');
  if (atual.status !== 'entregue') throw erroFila(409, 'Este card ainda está na fila (não há confirmação para desfazer)');
  if (atual && db.prepare("SELECT 1 FROM fila_retirada WHERE responsavel_id = ? AND status = 'aguardando' AND id <> ? AND date(chegada) = date('now','localtime')").get(atual.responsavel_id, id)) {
    throw Object.assign(new Error('Este responsável já voltou para a fila (passou no leitor de novo). Use o card que está na fila.'), { status: 409 });
  }
  const f = db.prepare('SELECT movimento FROM fila_retirada WHERE id = ?').get(id);
  db.prepare("UPDATE fila_retirada SET status = 'aguardando', entregue_em = NULL, entregue_por = NULL, entregue_por_nome = NULL WHERE id = ?").run(id);
  if (f) desfazerRecadosDaPassagem(Number(id), f.movimento, usuario);
  transmitirFila();
}

/** Observação do card; conferir (opcional) = "Conferir na saída" (vale para a observação de entrega). */
export function salvarObservacao(id, observacao, conferir) {
  if (conferir === undefined) db.prepare('UPDATE fila_retirada SET observacao = ? WHERE id = ?').run(observacao?.trim() || null, id);
  else db.prepare('UPDATE fila_retirada SET observacao = ?, obs_conferir = ? WHERE id = ?').run(observacao?.trim() || null, conferir ? 1 : 0, id);
  transmitirFila();
}

/**
 * Corrige o tipo da passagem (ex.: saída antecipada classificada como entrega). Recalcula a situação comparando
 * só com o horário daquele tipo; fica registrado quem corrigiu.
 */
export function corrigirMovimento(id, movimento, usuario) {
  if (!['entrega', 'retirada'].includes(movimento)) throw Object.assign(new Error('Tipo inválido (entrega ou retirada)'), { status: 400 });
  const f = db.prepare("SELECT id, responsavel_id, chegada, status FROM fila_retirada WHERE id = ?").get(Number(id));
  if (!f) throw Object.assign(new Error('Item não encontrado'), { status: 404 });
  if (f.status !== 'aguardando') throw Object.assign(new Error('Só é possível mudar o tipo enquanto o card está na fila'), { status: 409 });
  const s = calcularSituacao(f.responsavel_id, f.chegada, movimento);
  db.prepare(`UPDATE fila_retirada SET movimento = ?, situacao = ?, diferenca_min = ?, horario_previsto = ?, atraso_min = ?, saida_prevista = ?,
              atraso_alunos = ?, movimento_corrigido_por = ? WHERE id = ?`)
    .run(movimento, s?.situacao ?? null, s?.diferenca_min ?? null, s?.previsto ?? null, s?.atraso_min ?? null, s?.saida_prevista ?? null,
      s?.atraso_alunos ?? null, usuario?.nome || 'Portaria', f.id);
  transmitirFila();
  return { ok: true };
}

// ---------------- Processamento ----------------
const METODO_FACE = new Set([15, 44]);

/**
 * Registra um evento de acesso e, se for um responsável liberado e recente, coloca na fila do painel.
 * @returns {{novo:boolean, exibido:boolean}}
 */
export function processarAcesso({ utc, userId, liberado, metodo, erro, origem, fotoBase64, dispositivoId = null }) {
  const uid = userId ? String(userId) : null;
  const responsavelId = uid && /^\d+$/.test(uid) ? Number(uid) : null;
  const pessoa = responsavelId && db.prepare("SELECT tipo FROM responsaveis WHERE id = ? AND sync_status <> 'excluido'").get(responsavelId);
  const existe = !!pessoa;
  // Acesso apagado na limpeza da demonstração: não volta ao reler o leitor
  if (acessoApagado(utc, uid)) return { novo: false, exibido: false };

  // Foto do evento: nome montado só com números (nunca com texto vindo do leitor) e tamanho limitado.
  let fotoEvento = null;
  const utcNum = Math.trunc(Number(utc));
  if (fotoBase64 && Number.isFinite(utcNum) && utcNum > 0) {
    const img = Buffer.from(String(fotoBase64), 'base64');
    if (img.length > 0 && img.length <= 1024 * 1024) {
      fotoEvento = `ev-${utcNum}-${responsavelId ?? 'x'}-${randomBytes(3).toString('hex')}.jpg`;
      try { writeFileSync(join(DIR_EVENTOS, fotoEvento), img); } catch { fotoEvento = null; }
    }
  }

  const r = db.prepare(`INSERT OR IGNORE INTO eventos (utc, user_id, responsavel_id, liberado, metodo, erro, origem, foto_evento, dispositivo_id)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(utc, uid, existe ? responsavelId : null, liberado ? 1 : 0, metodo ?? null, erro ?? null, origem, fotoEvento, dispositivoId);
  const novo = r.changes > 0;
  if (!novo) return { novo: false, exibido: false };

  // Só entra na fila se o acesso for recente (evita enfileirar registros antigos lidos do leitor).
  const idadeSeg = Date.now() / 1000 - utc;
  const recente = idadeSeg < config.painel.janelaFilaMinutos * 60;

  // Só responsáveis entram na fila; funcionários ficam apenas no histórico de acessos.
  // Negado (pessoa cadastrada ou não): aviso no painel para comparecer à secretaria
  if (!liberado && recente) {
    registrarNegado(Number(r.lastInsertRowid));
    transmitir('negado', { eventoId: Number(r.lastInsertRowid) });
    transmitirFila();
    return { novo, exibido: true };
  }
  if (liberado && existe && recente && pessoa.tipo === 'responsavel') {
    const quando = idadeSeg > 0 && idadeSeg < 86400 ? new Date(utc * 1000) : new Date();
    const f = adicionarNaFila(responsavelId, Number(r.lastInsertRowid), quando);
    if (f.novo) transmitir('chegada', { filaId: f.id, metodoFace: METODO_FACE.has(metodo) });
    transmitirFila();
    return { novo, exibido: true };
  }
  transmitir('acesso', { userId: uid, liberado: !!liberado, erro, origem });
  return { novo, exibido: false };
}

/** Converte registro do recordFinder (AccessControlCardRec). */
export function deRegistro(rec) {
  return {
    utc: Number(rec.CreateTime),
    userId: rec.UserID,
    liberado: Number(rec.Status) === 1,
    metodo: Number(rec.Method),
    erro: Number(rec.ErrorCode),
    origem: 'leitor',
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
