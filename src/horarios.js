// Horários e tolerâncias. Os horários previstos de entrada e saída ficam no cadastro de cada aluno e
// funcionário; aqui ficam só as tolerâncias: uma para alunos (entrega e retirada) e outra para
// funcionários (entrada e saída). Situação de cada passagem em relação ao horário previsto:
//   antes de (previsto − tolerância) = adiantado · até (previsto + tolerância) = no horário · depois = atrasado.
// A situação fica gravada na fila (fila_retirada), então mudar os horários depois não altera o histórico.
import { db, getEstado, setEstado } from './db.js';

export const PERIODOS = { 'Manhã': 'manha', 'Tarde': 'tarde', 'Integral': 'integral' };
const PADRAO = { toleranciaAlunoMin: 10, toleranciaFuncionarioMin: 10 };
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

const lerSalvo = () => { try { return JSON.parse(getEstado('horarios_saida', '{}')) || {}; } catch { return {}; } };

export function obterHorarios() {
  const salvo = lerSalvo();
  const c = { ...PADRAO };
  // Versões antigas: uma tolerância só (toleranciaMin) ou entrada/saída separadas. A de saída valia para a
  // retirada (uso principal do aluno) e a de entrada para a chegada do funcionário: viram as novas até serem trocadas.
  if (Number.isInteger(salvo.toleranciaMin)) c.toleranciaAlunoMin = c.toleranciaFuncionarioMin = salvo.toleranciaMin;
  if (Number.isInteger(salvo.toleranciaSaidaMin)) c.toleranciaAlunoMin = salvo.toleranciaSaidaMin;
  if (Number.isInteger(salvo.toleranciaEntradaMin)) c.toleranciaFuncionarioMin = salvo.toleranciaEntradaMin;
  if (Number.isInteger(salvo.toleranciaAlunoMin)) c.toleranciaAlunoMin = salvo.toleranciaAlunoMin;
  if (Number.isInteger(salvo.toleranciaFuncionarioMin)) c.toleranciaFuncionarioMin = salvo.toleranciaFuncionarioMin;
  return c;
}

const lerTolerancia = (v, rotulo) => {
  const n = typeof v === 'number' ? v : /^\s*\d+\s*$/.test(String(v ?? '')) ? Number(v) : NaN;
  if (v === '' || v === null || !Number.isInteger(n) || n < 0 || n > 120) throw erro(`${rotulo}: de 0 a 120 minutos`);
  return n;
};

export function salvarHorarios(dados = {}) {
  const c = obterHorarios();
  if (dados.toleranciaAlunoMin !== undefined) c.toleranciaAlunoMin = lerTolerancia(dados.toleranciaAlunoMin, 'Tolerância do aluno');
  if (dados.toleranciaFuncionarioMin !== undefined) c.toleranciaFuncionarioMin = lerTolerancia(dados.toleranciaFuncionarioMin, 'Tolerância do funcionário');
  setEstado('horarios_saida', JSON.stringify({ toleranciaAlunoMin: c.toleranciaAlunoMin, toleranciaFuncionarioMin: c.toleranciaFuncionarioMin }));
  return c;
}

/**
 * Migração única: antes, o aluno sem horário de saída próprio usava o da turma (ou o padrão do período), e o
 * contraturno sem saída usava o da turma do contraturno. Esses horários deixaram de existir: o horário efetivo
 * de cada aluno é gravado no próprio cadastro, para nada mudar no cálculo.
 */
export function migrarHorariosParaOCadastro({ forcar = false } = {}) {
  if (!forcar && getEstado('horarios_no_cadastro', '') === '1') return; // forcar: depois de importar um backup antigo
  const salvo = lerSalvo();
  const periodo = { 'Manhã': '12:00', 'Tarde': '17:30', 'Integral': '18:00' }; // padrões antigos
  for (const [nome, k] of Object.entries(PERIODOS)) if (salvo[k] === null || HHMM.test(salvo[k] || '')) periodo[nome] = salvo[k];
  const saidaTurma = (t) => (t ? t.horario_saida || periodo[t.periodo] || null : null);
  const turmas = new Map(db.prepare('SELECT id, periodo, horario_saida FROM turmas').all().map((t) => [t.id, t]));
  const alunos = db.prepare('SELECT id, turma_id, horario_saida, contraturno_turma_id, contraturno_saida FROM alunos').all();
  db.exec('BEGIN');
  try {
    const upSaida = db.prepare('UPDATE alunos SET horario_saida = ? WHERE id = ?');
    const upCt = db.prepare('UPDATE alunos SET contraturno_saida = ? WHERE id = ?');
    for (const a of alunos) {
      let saida = a.horario_saida;
      if (!saida) { saida = saidaTurma(turmas.get(a.turma_id)); if (saida) upSaida.run(saida, a.id); }
      if (a.contraturno_turma_id && !a.contraturno_saida) {
        const ct = [saida, saidaTurma(turmas.get(a.contraturno_turma_id))].filter(Boolean).sort().pop();
        if (ct) upCt.run(ct, a.id);
      }
    }
    setEstado('horarios_no_cadastro', '1');
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}
migrarHorariosParaOCadastro();

export const minutosDoDia = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// ---- Contraturno (opcional): turma extra em alguns dias da semana. Dias = dígitos do getDay (0 dom … 6 sáb), ex.: "135".
export const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
/** Normaliza os dias (array ou texto) → "135" (ordenado, sem repetição); vazio → ''. */
export function lerDias(v) {
  const lista = Array.isArray(v) ? v : String(v ?? '').split('');
  return [...new Set(lista.map((x) => String(x).trim()).filter((x) => /^[0-6]$/.test(x)))].sort().join('');
}
export const diasTexto = (dias) => String(dias || '').split('').map((d) => DIAS_SEMANA[d]).filter(Boolean).join(', ');
const diaDaSemana = (data) => new Date(`${String(data).slice(0, 10)}T12:00:00`).getDay();
/** O aluno tem contraturno nesta data ("AAAA-MM-DD...")? */
export const temContraturno = (a, data) => !!(a?.contraturno_turma_id && String(a.contraturno_dias || '').includes(String(diaDaSemana(data))));
/**
 * Horários do aluno numa data (todos do cadastro do aluno). Dia normal: entrada e saída do aluno.
 * Dia de contraturno: entrada = a do contraturno (vazia = a normal); saída = a do contraturno.
 */
export function horarioDoDia(a, data) {
  const entrada = a.horario_entrada || null, saida = a.horario_saida || null;
  if (!temContraturno(a, data)) return { entrada, saida, contraturno: false };
  return { entrada: a.contraturno_entrada || entrada, saida: a.contraturno_saida || saida, contraturno: true, entradaNormal: entrada, saidaNormal: saida };
}
/** Num dia de contraturno, o aluno está no contraturno às hhmm? (fora da janela normal, do lado em que o contraturno acontece) */
export function estaNoContraturno(dia, hhmm) {
  if (!dia?.contraturno) return false;
  const t = minutosDoDia(hhmm);
  if (dia.saidaNormal && dia.saida && dia.saida > dia.saidaNormal && t >= minutosDoDia(dia.saidaNormal)) return true;
  if (dia.entradaNormal && dia.entrada && dia.entrada < dia.entradaNormal && t < minutosDoDia(dia.entradaNormal)) return true;
  return false;
}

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
  const alunos = db.prepare(`SELECT DISTINCT a.id, a.horario_entrada, a.horario_saida, a.contraturno_turma_id, a.contraturno_dias, a.contraturno_entrada, a.contraturno_saida
      FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id AND a.ativo = 1 WHERE ra.responsavel_id = ?`).all(responsavelId);
  const chegou = minutosDoDia(String(chegada).slice(11, 16));
  // Regra do dia: o 1º registro do aluno no dia (por qualquer responsável) é a ENTREGA; tudo depois é RETIRADA.
  const jaPassou = new Set(db.prepare(`SELECT DISTINCT ra.aluno_id FROM fila_retirada f JOIN responsavel_aluno ra ON ra.responsavel_id = f.responsavel_id
      WHERE date(f.chegada) = date(?) AND f.chegada < ?`).all(chegada, chegada).map((r) => r.aluno_id));
  const candidatos = { entrega: [], retirada: [] };
  for (const x of alunos) {
    const { entrada, saida } = horarioDoDia(x, chegada);
    const mov = forcar || (jaPassou.has(x.id) ? 'retirada' : 'entrega');
    const previsto = mov === 'entrega' ? entrada : saida;
    candidatos[mov].push({ id: x.id, previsto, diferenca: previsto ? chegou - minutosDoDia(previsto) : null });
  }
  const movimento = candidatos.retirada.length ? 'retirada' : candidatos.entrega.length ? 'entrega' : null;
  if (!movimento) return null;
  const tol = h.toleranciaAlunoMin; // a mesma para a entrega e a retirada
  let lista = candidatos[movimento];
  if (movimento === 'retirada') {
    // Aluno já retirado hoje (antes desta chegada) não conta: o atraso é só de quem ainda está na escola
    const retirados = new Set(db.prepare(`SELECT DISTINCT ra.aluno_id FROM fila_retirada f JOIN responsavel_aluno ra ON ra.responsavel_id = f.responsavel_id
        WHERE f.status = 'entregue' AND COALESCE(f.movimento, 'retirada') <> 'entrega' AND date(f.chegada) = date(?) AND f.entregue_em <= ?`)
      .all(chegada, chegada).map((r) => r.aluno_id));
    lista = lista.filter((c) => !retirados.has(c.id));
    if (!lista.length) return { movimento, situacao: null, diferenca_min: null, previsto: null, atraso_min: null, saida_prevista: null, atraso_alunos: null };
  }
  lista = lista.filter((c) => c.diferenca !== null); // aluno sem horário cadastrado: sem atraso/adiantamento
  if (!lista.length) return { movimento, situacao: null, diferenca_min: null, previsto: null, atraso_min: null, saida_prevista: null, atraso_alunos: null };
  const pior = lista.reduce((a, b) => (b.diferenca > a.diferenca ? b : a));
  const situacao = classificar(pior.diferenca, tol);
  const atrasoAlunos = movimento === 'retirada'
    ? JSON.stringify(Object.fromEntries(lista.map((c) => [c.id, classificar(c.diferenca, tol) === 'atrasado' ? c.diferenca : 0]))) : null;
  return {
    movimento, situacao, diferenca_min: pior.diferenca, previsto: pior.previsto, atraso_alunos: atrasoAlunos,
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
