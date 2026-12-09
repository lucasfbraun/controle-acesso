// Horários de saída por período (Manhã/Tarde/Integral), com exceção por turma, tolerâncias de entrada
// e de saída, e a situação de cada passagem em relação ao horário previsto:
//   antes de (previsto − tolerância) = adiantado · até (previsto + tolerância) = no horário · depois = atrasado.
// A situação fica gravada na fila (fila_retirada), então mudar os horários depois não altera o histórico.
import { db, getEstado, setEstado } from './db.js';

export const PERIODOS = { 'Manhã': 'manha', 'Tarde': 'tarde', 'Integral': 'integral' };
const PADRAO = { manha: '12:00', tarde: '17:30', integral: '18:00', toleranciaEntradaMin: 10, toleranciaSaidaMin: 10 };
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
  // Versões antigas tinham uma tolerância só (toleranciaMin): vale para entrada e saída até ser trocada.
  if (Number.isInteger(salvo.toleranciaMin)) c.toleranciaEntradaMin = c.toleranciaSaidaMin = salvo.toleranciaMin;
  if (Number.isInteger(salvo.toleranciaEntradaMin)) c.toleranciaEntradaMin = salvo.toleranciaEntradaMin;
  if (Number.isInteger(salvo.toleranciaSaidaMin)) c.toleranciaSaidaMin = salvo.toleranciaSaidaMin;
  return c;
}

const lerTolerancia = (v, rotulo) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 120) throw erro(`${rotulo}: de 0 a 120 minutos`);
  return n;
};

export function salvarHorarios(dados = {}) {
  const c = obterHorarios();
  const rotulos = { manha: 'Horário da Manhã', tarde: 'Horário da Tarde', integral: 'Horário do Integral' };
  for (const k of Object.keys(rotulos)) if (dados[k] !== undefined) c[k] = lerHora(dados[k], rotulos[k]);
  if (dados.toleranciaMin !== undefined) c.toleranciaEntradaMin = c.toleranciaSaidaMin = lerTolerancia(dados.toleranciaMin, 'Tolerância'); // compatibilidade
  if (dados.toleranciaEntradaMin !== undefined) c.toleranciaEntradaMin = lerTolerancia(dados.toleranciaEntradaMin, 'Tolerância de entrada');
  if (dados.toleranciaSaidaMin !== undefined) c.toleranciaSaidaMin = lerTolerancia(dados.toleranciaSaidaMin, 'Tolerância de saída');
  const { manha, tarde, integral, toleranciaEntradaMin, toleranciaSaidaMin } = c;
  setEstado('horarios_saida', JSON.stringify({ manha, tarde, integral, toleranciaEntradaMin, toleranciaSaidaMin }));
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

/** Situação de uma diferença (real − previsto, em minutos) dada a tolerância. */
export function classificar(diferencaMin, toleranciaMin) {
  if (diferencaMin == null) return null;
  if (diferencaMin < -toleranciaMin) return 'adiantado';
  if (diferencaMin > toleranciaMin) return 'atrasado';
  return 'no_horario';
}
export const ROTULO_SITUACAO = { adiantado: 'Adiantado', no_horario: 'No horário', atrasado: 'Atrasado' };

/**
 * Separa as batidas do dia (HH:MM, qualquer ordem) em entrada, saída e intervalo.
 * Com entrada e saída previstas, o meio da jornada divide o dia: a 1ª batida antes do meio é a entrada,
 * a última depois do meio é a saída e as demais são intervalo (ex.: almoço). Assim, uma batida só às 17:05
 * numa jornada 08:00–17:00 é saída (e a entrada fica em branco), não entrada.
 * Sem jornada completa: 1ª batida = entrada e última = saída (com uma batida só, a saída fica em branco;
 * se só a saída estiver prevista, uma batida só depois do meio do dia conta como saída).
 */
export function separarBatidas(batidas, previstoEntrada, previstoSaida) {
  const b = [...new Set(batidas)].sort();
  if (!b.length) return { entrada: null, saida: null, intervalo: [] };
  if (previstoEntrada && previstoSaida && minutosDoDia(previstoSaida) > minutosDoDia(previstoEntrada)) {
    const meio = (minutosDoDia(previstoEntrada) + minutosDoDia(previstoSaida)) / 2;
    const antes = b.filter((x) => minutosDoDia(x) < meio), depois = b.filter((x) => minutosDoDia(x) >= meio);
    const entrada = antes[0] || null, saida = depois.length ? depois[depois.length - 1] : null;
    return { entrada, saida, intervalo: b.filter((x) => x !== entrada && x !== saida) };
  }
  if (b.length === 1 && !previstoEntrada && previstoSaida && minutosDoDia(b[0]) >= 12 * 60) return { entrada: null, saida: b[0], intervalo: [] };
  const entrada = b[0], saida = b.length > 1 ? b[b.length - 1] : null;
  return { entrada, saida, intervalo: b.slice(1, saida ? -1 : undefined) };
}

/**
 * Passagem do responsável comparada ao horário dos alunos vinculados.
 * Para cada aluno: com entrada e saída, antes do meio entre as duas é ENTREGA (compara com a entrada) e depois
 * é RETIRADA (compara com a saída); só com saída (própria ou da turma) é retirada; só com entrada, entrega.
 * Se algum aluno indicar retirada, a passagem é retirada. Com vários alunos, vale o de maior diferença.
 * @param {number} responsavelId
 * @param {string} chegada "AAAA-MM-DD HH:MM:SS" (hora local)
 * @returns {{movimento:'entrega'|'retirada', situacao:string, diferenca_min:number, previsto:string,
 *            atraso_min:number|null, saida_prevista:string|null}|null} null = nenhum aluno com horário
 * @param {'entrega'|'retirada'|null} forcar tipo corrigido pelo porteiro ("Mudar para retirada"): compara só com esse horário
 */
export function calcularSituacao(responsavelId, chegada, forcar = null) {
  const h = obterHorarios();
  const alunos = db.prepare(`SELECT DISTINCT a.horario_entrada AS aluno_entrada, a.horario_saida AS aluno_saida, t.id AS turma_id, t.periodo, t.horario_saida
      FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id AND a.ativo = 1
      LEFT JOIN turmas t ON t.id = a.turma_id WHERE ra.responsavel_id = ?`).all(responsavelId);
  const chegou = minutosDoDia(String(chegada).slice(11, 16));
  const candidatos = { entrega: [], retirada: [] };
  for (const x of alunos) {
    const entrada = x.aluno_entrada || null;
    const saida = saidaDoAluno({ horario_saida: x.aluno_saida }, x.turma_id ? x : null, h);
    let mov = null;
    if (forcar) mov = forcar === 'entrega' ? (entrada ? 'entrega' : null) : (saida ? 'retirada' : null);
    else if (entrada && saida && minutosDoDia(saida) > minutosDoDia(entrada)) mov = chegou < (minutosDoDia(entrada) + minutosDoDia(saida)) / 2 ? 'entrega' : 'retirada';
    else if (saida) mov = 'retirada';
    else if (entrada) mov = 'entrega';
    if (!mov) continue;
    const previsto = mov === 'entrega' ? entrada : saida;
    candidatos[mov].push({ previsto, diferenca: chegou - minutosDoDia(previsto) });
  }
  const movimento = candidatos.retirada.length ? 'retirada' : candidatos.entrega.length ? 'entrega' : null;
  if (!movimento) return null;
  const pior = candidatos[movimento].reduce((a, b) => (b.diferenca > a.diferenca ? b : a));
  const tol = movimento === 'entrega' ? h.toleranciaEntradaMin : h.toleranciaSaidaMin;
  const situacao = classificar(pior.diferenca, tol);
  return {
    movimento, situacao, diferenca_min: pior.diferenca, previsto: pior.previsto,
    // Compatibilidade com o relatório de atrasos (só retiradas): minutos de atraso além da tolerância, 0 = sem atraso
    atraso_min: movimento === 'retirada' ? (situacao === 'atrasado' ? pior.diferenca : 0) : null,
    saida_prevista: movimento === 'retirada' ? pior.previsto : null,
  };
}

/** Atraso do responsável na retirada (compatibilidade): só a parte de retirada de calcularSituacao. */
export function calcularAtraso(responsavelId, chegada) {
  const s = calcularSituacao(responsavelId, chegada);
  return s && s.movimento === 'retirada' ? { atraso_min: s.atraso_min, saida_prevista: s.saida_prevista } : null;
}
