// Horários de saída por período (Manhã/Tarde/Integral), com exceção por turma, e cálculo do
// atraso do responsável na chegada. O atraso fica gravado na retirada (fila_retirada.atraso_min),
// então mudar os horários depois não altera o histórico.
import { db, getEstado, setEstado } from './db.js';

export const PERIODOS = { 'Manhã': 'manha', 'Tarde': 'tarde', 'Integral': 'integral' };
const PADRAO = { manha: '12:00', tarde: '17:30', integral: '18:00', toleranciaMin: 10 };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const erro = (msg) => Object.assign(new Error(msg), { status: 400 });

/** Normaliza "7:05" → "07:05"; vazio → null; inválido → erro 400. */
export function lerHora(v, rotulo = 'Horário') {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  const h = m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
  if (!HHMM.test(h)) throw erro(`${rotulo} inválido: ${s} (use HH:MM)`);
  return h;
}

export function obterHorarios() {
  let salvo = {};
  try { salvo = JSON.parse(getEstado('horarios_saida', '{}')) || {}; } catch {}
  const c = { ...PADRAO };
  for (const k of ['manha', 'tarde', 'integral']) if (salvo[k] === null || HHMM.test(salvo[k] || '')) c[k] = salvo[k];
  if (Number.isInteger(salvo.toleranciaMin)) c.toleranciaMin = salvo.toleranciaMin;
  return c;
}

export function salvarHorarios(dados = {}) {
  const c = obterHorarios();
  const rotulos = { manha: 'Horário da Manhã', tarde: 'Horário da Tarde', integral: 'Horário do Integral' };
  for (const k of Object.keys(rotulos)) if (dados[k] !== undefined) c[k] = lerHora(dados[k], rotulos[k]);
  if (dados.toleranciaMin !== undefined) {
    const n = Number(dados.toleranciaMin);
    if (!Number.isInteger(n) || n < 0 || n > 120) throw erro('Tolerância: de 0 a 120 minutos');
    c.toleranciaMin = n;
  }
  setEstado('horarios_saida', JSON.stringify(c));
  return c;
}

/** Horário de saída efetivo de uma turma: o próprio ou o padrão do período (null = sem horário). */
export function saidaDaTurma(turma, h = obterHorarios()) {
  if (!turma) return null;
  return turma.horario_saida || h[PERIODOS[turma.periodo]] || null;
}

/** Horário de saída efetivo de um aluno: o próprio, senão o da turma (null = sem horário). */
export function saidaDoAluno(aluno, turma, h = obterHorarios()) {
  return aluno?.horario_saida || saidaDaTurma(turma, h);
}

export const minutosDoDia = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/**
 * Atraso do responsável em relação ao horário de saída dos alunos que ele retira
 * (saída própria do aluno; sem ela, a da turma).
 * Com alunos de turmas diferentes, vale o maior atraso (a criança que esperou mais).
 * @param {number} responsavelId
 * @param {string} chegada "AAAA-MM-DD HH:MM:SS" (hora local)
 * @returns {{atraso_min:number, saida_prevista:string}|null} atraso 0 = no horário (até a tolerância); null = sem horário definido
 */
export function calcularAtraso(responsavelId, chegada) {
  const h = obterHorarios();
  const alunos = db.prepare(`SELECT DISTINCT a.horario_saida AS aluno_saida, t.id AS turma_id, t.periodo, t.horario_saida
      FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id AND a.ativo = 1
      LEFT JOIN turmas t ON t.id = a.turma_id WHERE ra.responsavel_id = ?`).all(responsavelId);
  const chegou = minutosDoDia(String(chegada).slice(11, 16));
  let pior = null;
  for (const x of alunos) {
    const saida = saidaDoAluno({ horario_saida: x.aluno_saida }, x.turma_id ? x : null, h);
    if (!saida) continue;
    const min = chegou - minutosDoDia(saida);
    if (!pior || min > pior.min) pior = { min, saida };
  }
  if (!pior) return null;
  return { atraso_min: pior.min > h.toleranciaMin ? pior.min : 0, saida_prevista: pior.saida };
}
