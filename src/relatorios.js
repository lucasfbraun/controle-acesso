// Consultas do histórico (retiradas e acessos) com filtros, e exportação.
import { db, normalizar } from './db.js';
import { gerarXlsx } from './xlsx.js';
import { CATEGORIAS } from './recados.js';
import { obterHorarios, minutosDoDia, separarBatidas, classificar, ROTULO_SITUACAO } from './horarios.js';

const MOVIMENTO = { entrega: 'Entrega', retirada: 'Retirada' };

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const hoje = () => new Date().toLocaleDateString('sv-SE');

/** Tipo do funcionário. */
export const VINCULOS = { interno: 'Interno', prestador: 'Prestador de serviço' };

/** Filtros de funcionário: tipo (interno/prestador) e cargo. */
function filtroFuncionario({ vinculo, cargo }, cond, args) {
  if (vinculo) { cond.push('r.vinculo = ?'); args.push(vinculo); }
  if (cargo) { cond.push("lower(trim(COALESCE(r.cargo, ''))) = lower(?)"); args.push(cargo); }
}

/** Filtro de pontualidade do histórico de funcionários (entrada e saída comparadas à jornada, com a tolerância do funcionário). */
export const PONTUALIDADE_FUNC = {
  fora: 'só fora do horário', entrada_atrasada: 'só entrada atrasada', entrada_adiantada: 'só entrada adiantada',
  saida_adiantada: 'só saída adiantada', saida_atrasada: 'só saída atrasada', no_horario: 'só no horário',
};
// Filtro Pontualidade do histórico de alunos: [movimento, situação]. Os valores simples (atrasado/adiantado/no_horario) seguem valendo.
export const PONTUALIDADE_ALUNO = {
  fora: { rotulo: 'Fora do horário (qualquer)', filtro: [null, 'fora'] },
  entrega_atrasada: { rotulo: 'Entrega atrasada', filtro: ['entrega', 'atrasado'] },
  entrega_adiantada: { rotulo: 'Entrega adiantada', filtro: ['entrega', 'adiantado'] },
  retirada_adiantada: { rotulo: 'Retirada adiantada', filtro: ['retirada', 'adiantado'] },
  retirada_atrasada: { rotulo: 'Retirada atrasada', filtro: ['retirada', 'atrasado'] },
  atrasado: { rotulo: 'Atrasados', filtro: [null, 'atrasado'] },
  adiantado: { rotulo: 'Adiantados', filtro: [null, 'adiantado'] },
  no_horario: { rotulo: 'No horário', filtro: [null, 'no_horario'] },
};
const passaPontualidade = (d, p) => {
  if (!p) return true;
  const e = d.situacao_entrada, sa = d.situacao_saida;
  if (p === 'fora') return e === 'atrasado' || e === 'adiantado' || sa === 'atrasado' || sa === 'adiantado';
  if (p === 'entrada_atrasada') return e === 'atrasado';
  if (p === 'entrada_adiantada') return e === 'adiantado';
  if (p === 'saida_adiantada') return sa === 'adiantado';
  if (p === 'saida_atrasada') return sa === 'atrasado';
  if (p === 'no_horario') return (e === 'no_horario' || !e) && (sa === 'no_horario' || !sa) && (e || sa) && !d.ocorrencia;
  return true;
};

/** Lê e valida filtros da query string. */
export function lerFiltros(url) {
  const q = new URL(url, 'http://x').searchParams;
  const invalido = (msg) => Object.assign(new Error(msg), { status: 400 });
  // Só "fim" informado: considera aquele dia (antes virava "de hoje até fim").
  let inicio = q.get('inicio') || q.get('data') || q.get('fim') || hoje();
  let fim = q.get('fim') || q.get('data') || inicio;
  const dataReal = (d) => DATA.test(d) && new Date(d + 'T12:00:00').toLocaleDateString('sv-SE') === d;
  if (!dataReal(inicio) || !dataReal(fim)) throw invalido('Datas inválidas (use AAAA-MM-DD com uma data existente)');
  if (fim < inicio) [inicio, fim] = [fim, inicio];
  const tipo = q.get('tipo') || '';
  const hora = (campo) => {
    const v = (q.get(campo) || '').trim();
    if (!v) return '';
    const m = /^(\d{1,2}):([0-5]\d)$/.exec(v);
    if (!m || Number(m[1]) > 23) throw invalido(`Horário inválido: ${v} (use HH:MM)`);
    return `${m[1].padStart(2, '0')}:${m[2]}`;
  };
  const limiteTxt = q.get('limite');
  const limite = limiteTxt == null || limiteTxt === '' ? 5000 : Math.trunc(Number(limiteTxt));
  if (!Number.isFinite(limite) || limite < 1) throw invalido('Limite inválido');
  const status = q.get('status') || '', resultado = q.get('resultado') || '';
  if (status && !['aguardando', 'entregue'].includes(status)) throw invalido('Situação inválida');
  if (resultado && !['liberado', 'negado'].includes(resultado)) throw invalido('Resultado inválido');
  if (tipo && !['responsavel', 'funcionario', 'nao_identificado', 'nao_funcionario'].includes(tipo)) throw invalido('Tipo de pessoa inválido');
  return {
    inicio, fim,
    status,                                 // aguardando | entregue
    resultado,                              // liberado | negado
    tipo,                                   // vazio = todos
    dispositivo: Number(q.get('dispositivo')) || null,
    turma: Number(q.get('turma')) || null,
    entreguePor: (q.get('entreguePor') || '').trim(),
    horaInicio: hora('horaInicio'),
    horaFim: hora('horaFim'),
    esperaMin: Math.max(0, Number(q.get('esperaMin')) || 0),
    atrasados: q.get('atrasados') === '1',
    situacao: PONTUALIDADE_ALUNO[q.get('situacao')] ? q.get('situacao') : '',
    movimento: ['entrega', 'retirada'].includes(q.get('movimento')) ? q.get('movimento') : '',
    pontualidade: PONTUALIDADE_FUNC[q.get('pontualidade')] ? q.get('pontualidade') : '', // funcionário: ver PONTUALIDADE_FUNC
    vinculo: VINCULOS[q.get('vinculo')] ? q.get('vinculo') : '',  // funcionário: interno | prestador
    cargo: (q.get('cargo') || '').trim().slice(0, 80),           // funcionário: cargo exato (sem diferenciar maiúsculas)
    busca: (q.get('busca') || '').trim(),
    limite: Math.min(limite, 20000),
  };
}

/**
 * Quebra a busca em termos: palavras soltas ou "frases entre aspas".
 * Cada termo precisa aparecer em pelo menos um dos campos (sem diferenciar acentos e maiúsculas).
 */
export const MAX_TERMOS = 20;
export function termosBusca(busca) {
  const termos = [];
  for (const m of String(busca || '').matchAll(/"([^"]*)"|(\S+)/g)) {
    // Aspas soltas (frase não fechada) são ignoradas: "maria vira maria.
    const t = normalizar((m[1] ?? m[2]).replace(/"/g, '').trim()).replace(/\s+/g, ' ');
    if (t) termos.push(t);
  }
  if (termos.length > MAX_TERMOS) throw Object.assign(new Error(`Busca com termos demais (máximo ${MAX_TERMOS})`), { status: 400 });
  return termos;
}

// % e _ são curingas do LIKE: na busca do usuário valem como texto comum.
const escaparLike = (s) => s.replace(/[\\%_]/g, (c) => '\\' + c);

function condicaoBusca(busca, campos, cond, args) {
  for (const termo of termosBusca(busca)) {
    cond.push(`(${campos.map((c) => `sem_acento(${c}) LIKE ? ESCAPE '\\'`).join(' OR ')})`);
    for (let i = 0; i < campos.length; i++) args.push(`%${escaparLike(termo)}%`);
  }
}

function filtroHorario(expr, ini, fim, cond, args) {
  if (ini && fim && ini > fim) { cond.push(`(${expr} >= ? OR ${expr} <= ?)`); args.push(ini, fim); return; } // atravessa a meia-noite
  if (ini) { cond.push(`${expr} >= ?`); args.push(ini); }
  if (fim) { cond.push(`${expr} <= ?`); args.push(fim); }
}

// Alunos e turmas vinculados a uma pessoa (para busca e exibição)
const ALUNOS_DE = (col) => `(SELECT group_concat(a.nome || ' ' || COALESCE(t.nome, ''), ' ') FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id
  LEFT JOIN turmas t ON t.id = a.turma_id WHERE ra.responsavel_id = ${col})`;

export function consultarRetiradas({ inicio, fim, status, busca, dispositivo, turma, entreguePor, horaInicio, horaFim, esperaMin, atrasados, situacao, movimento, limite = 5000 }) {
  const cond = ['date(f.chegada) BETWEEN ? AND ?'];
  const args = [inicio, fim];
  if (status === 'aguardando' || status === 'entregue') { cond.push('f.status = ?'); args.push(status); }
  if (dispositivo) { cond.push('e.dispositivo_id = ?'); args.push(dispositivo); }
  if (turma) { cond.push('EXISTS (SELECT 1 FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id WHERE ra.responsavel_id = f.responsavel_id AND (a.turma_id = ? OR a.contraturno_turma_id = ?))'); args.push(turma, turma); }
  if (entreguePor === '__ninguem__') cond.push('f.entregue_por_nome IS NULL');
  else if (entreguePor) { cond.push('f.entregue_por_nome = ? COLLATE NOCASE'); args.push(entreguePor); }
  filtroHorario("strftime('%H:%M', f.chegada)", horaInicio, horaFim, cond, args);
  if (esperaMin) { cond.push("(julianday(COALESCE(f.entregue_em, datetime('now','localtime'))) - julianday(f.chegada)) * 1440 >= ?"); args.push(esperaMin); }
  if (atrasados) cond.push("f.situacao = 'atrasado'");
  if (PONTUALIDADE_ALUNO[situacao]) {
    // Registros antigos sem situação gravada (só atraso_min) contam como retirada atrasada
    const [mov, sit] = PONTUALIDADE_ALUNO[situacao].filtro;
    const ATRASADO = "(f.situacao = 'atrasado' OR (f.situacao IS NULL AND f.atraso_min > 0))";
    cond.push(sit === 'atrasado' ? ATRASADO : sit === 'fora' ? `(f.situacao = 'adiantado' OR ${ATRASADO})` : `f.situacao = '${sit}'`);
    if (mov) cond.push(`COALESCE(f.movimento, 'retirada') = '${mov}'`);
  }
  if (movimento) { cond.push("COALESCE(f.movimento, 'retirada') = ?"); args.push(movimento); }
  condicaoBusca(busca, ['r.nome', 'r.parentesco', 'r.documento', 'r.telefone', 'f.observacao', 'f.entregue_por_nome', 'd.nome', ALUNOS_DE('f.responsavel_id'),
    "(SELECT group_concat(rc.texto, ' ') FROM recados rc WHERE rc.fila_origem_id = f.id OR rc.resolvido_fila_id = f.id)"], cond, args);
  return comRecados(db.prepare(`
    SELECT f.id, f.responsavel_id, f.chegada, f.atraso_min, f.saida_prevista, f.movimento, f.situacao, f.diferenca_min, f.horario_previsto,
           f.status, f.entregue_em, f.entregue_por_nome, f.observacao, r.nome AS responsavel, r.parentesco,
           d.nome AS dispositivo,
           (SELECT group_concat(a.nome || CASE WHEN t.nome IS NOT NULL THEN ' (' || t.nome || ')' ELSE '' END, ', ')
              FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id LEFT JOIN turmas t ON t.id = a.turma_id
             WHERE ra.responsavel_id = f.responsavel_id) AS alunos,
           CAST((julianday(COALESCE(f.entregue_em, datetime('now','localtime'))) - julianday(f.chegada)) * 1440 AS INTEGER) AS espera_min
      FROM fila_retirada f JOIN responsaveis r ON r.id = f.responsavel_id
 LEFT JOIN eventos e ON e.id = f.evento_id
 LEFT JOIN dispositivos d ON d.id = e.dispositivo_id
     WHERE ${cond.join(' AND ')}
  ORDER BY f.chegada DESC LIMIT ?`).all(...args, limite));
}

const BAIXA_REC = { devolvido: 'devolvido', nao_devolvido: 'não devolvido', conferido: 'conferido', visto: 'exibido na saída' };
/**
 * Recados e itens de cada passagem (coluna "Recados/itens" do histórico de alunos):
 * os registrados nesta passagem (ex.: objeto deixado na entrada) e os conferidos/baixados nela (ex.: devolvido na saída).
 * A observação da própria entrada já está na coluna Observação; aqui ela só aparece quando é conferida/exibida na saída.
 */
function comRecados(lista) {
  if (!lista.length) return lista;
  const ids = lista.map((f) => f.id);
  const marcas = ids.map(() => '?').join(',');
  const recs = db.prepare(`SELECT rc.tipo, rc.categoria, rc.texto, rc.origem, rc.status, rc.motivo, rc.fila_origem_id, rc.resolvido_fila_id, a.nome AS aluno
      FROM recados rc LEFT JOIN alunos a ON a.id = rc.aluno_id
     WHERE rc.fila_origem_id IN (${marcas}) OR rc.resolvido_fila_id IN (${marcas}) ORDER BY rc.id`).all(...ids, ...ids);
  const porFila = new Map();
  const juntar = (filaId, texto, aluno) => {
    if (!porFila.has(filaId)) porFila.set(filaId, new Map());
    const m = porFila.get(filaId);
    if (!m.has(texto)) m.set(texto, []);
    const primeiro = (aluno || '').trim().split(/\s+/)[0];
    if (primeiro && !m.get(texto).includes(primeiro)) m.get(texto).push(primeiro);
  };
  for (const r of recs) {
    const rotulo = r.tipo === 'item' ? (CATEGORIAS[r.categoria] || 'Item') : r.origem === 'entrada' ? 'Obs. da entrada' : 'Recado';
    const base = `${rotulo}: ${r.texto}`;
    if (r.fila_origem_id && r.fila_origem_id !== r.resolvido_fila_id && r.origem !== 'entrada') juntar(r.fila_origem_id, base, r.aluno);
    if (r.resolvido_fila_id) juntar(r.resolvido_fila_id, `${base} — ${BAIXA_REC[r.status] || r.status}${r.motivo ? ' (' + r.motivo + ')' : ''}`, r.aluno);
  }
  for (const f of lista) {
    const m = porFila.get(f.id);
    f.recados = m ? [...m].map(([texto, alunos]) => (alunos.length ? `${alunos.join(', ')} · ${texto}` : texto)).join('; ') : '';
  }
  return lista;
}

export function consultarAcessos({ inicio, fim, resultado, busca, tipo, dispositivo, turma, horaInicio, horaFim, vinculo, cargo, limite = 5000 }) {
  const quando = "datetime(e.utc, 'unixepoch', 'localtime')";
  const cond = [`date(${quando}) BETWEEN ? AND ?`];
  const args = [inicio, fim];
  if (resultado === 'liberado') cond.push('e.liberado = 1');
  if (resultado === 'negado') cond.push('e.liberado = 0');
  if (tipo === 'responsavel' || tipo === 'funcionario') { cond.push('r.tipo = ?'); args.push(tipo); }
  if (tipo === 'nao_identificado') cond.push('r.id IS NULL');
  if (tipo === 'nao_funcionario') cond.push("(r.id IS NULL OR r.tipo = 'responsavel')"); // histórico de alunos/responsáveis
  if (dispositivo) { cond.push('e.dispositivo_id = ?'); args.push(dispositivo); }
  if (turma) { cond.push('EXISTS (SELECT 1 FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id WHERE ra.responsavel_id = r.id AND (a.turma_id = ? OR a.contraturno_turma_id = ?))'); args.push(turma, turma); }
  filtroHorario(`strftime('%H:%M', ${quando})`, horaInicio, horaFim, cond, args);
  filtroFuncionario({ vinculo, cargo }, cond, args);
  condicaoBusca(busca, ['r.nome', 'r.cargo', 'r.parentesco', 'r.documento', 'e.user_id', 'd.nome', ALUNOS_DE('r.id')], cond, args);
  return db.prepare(`
    SELECT e.id, ${quando} AS quando, e.user_id, e.liberado, e.metodo, e.erro, e.origem,
           r.nome AS responsavel, r.tipo AS tipo_pessoa, r.cargo, r.vinculo, r.parentesco, d.nome AS dispositivo
      FROM eventos e LEFT JOIN responsaveis r ON r.id = e.responsavel_id LEFT JOIN dispositivos d ON d.id = e.dispositivo_id
     WHERE ${cond.join(' AND ')}
  ORDER BY e.utc DESC, e.id DESC LIMIT ?`).all(...args, limite);
}

const fmtData = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '');
const periodo = (f) => (f.inicio === f.fim ? fmtData(f.inicio) : `${fmtData(f.inicio)} a ${fmtData(f.fim)}`);
export const ROTULO_TIPO = { responsavel: 'Responsável', funcionario: 'Funcionário' };
const nomeLeitor = (e) => e.dispositivo || (e.origem === 'simulador' ? 'Simulação' : '');

// Códigos documentados em "Parâmetros Retornados em Eventos" (Intelbras).
const ERROS = { 0: '', 16: 'Não autorizado', 17: 'Credencial perdida/cancelada', 18: 'Sem permissão nesta porta', 19: 'Modo de abertura incorreto' };

function descreverFiltros(f) {
  const partes = [];
  if (f.tipo) partes.push({ nao_identificado: 'não identificados', responsavel: 'responsáveis', funcionario: 'funcionários', nao_funcionario: 'responsáveis e não identificados' }[f.tipo]);
  if (f.dispositivo) { const d = db.prepare('SELECT nome FROM dispositivos WHERE id = ?').get(f.dispositivo); if (d) partes.push(`leitor ${d.nome}`); }
  if (f.turma) { const tu = db.prepare('SELECT nome FROM turmas WHERE id = ?').get(f.turma); if (tu) partes.push(`turma ${tu.nome}`); }
  if (f.entreguePor) partes.push(f.entreguePor === '__ninguem__' ? 'sem entrega confirmada' : `entregue por ${f.entreguePor}`);
  if (f.horaInicio || f.horaFim) partes.push(`horário ${f.horaInicio || '00:00'}–${f.horaFim || '23:59'}`);
  if (f.esperaMin) partes.push(`espera ≥ ${f.esperaMin} min`);
  if (f.atrasados) partes.push('só atrasados');
  if (PONTUALIDADE_ALUNO[f.situacao]) partes.push(`só ${PONTUALIDADE_ALUNO[f.situacao].rotulo.toLowerCase()}`);
  if (f.movimento) partes.push(f.movimento === 'entrega' ? 'só entregas' : 'só retiradas');
  if (f.resultado) partes.push(f.resultado === 'liberado' ? 'liberados' : 'negados');
  if (f.status) partes.push(f.status === 'entregue' ? 'entregues' : 'aguardando');
  if (f.vinculo) partes.push(f.vinculo === 'interno' ? 'só internos' : 'só prestadores de serviço');
  if (f.cargo) partes.push(`cargo ${f.cargo}`);
  if (f.busca) partes.push(`busca "${f.busca}"`);
  return partes.length ? ` (${partes.join(', ')})` : '';
}

export function exportarXlsx(tipo, filtros, nomeEscola = '', aviso = '') {
  const rodape = aviso ? [aviso] : [];
  const cab = nomeEscola ? nomeEscola + ' — ' : '';
  if (tipo === 'retiradas') {
    const linhas = consultarRetiradas(filtros).map((f) => [
      fmtData(f.chegada), f.chegada.slice(11, 16), f.responsavel, f.parentesco || '', f.alunos || '', f.dispositivo || '',
      f.status === 'entregue' ? 'Entregue' : 'Aguardando', f.entregue_em ? f.entregue_em.slice(11, 16) : '', f.entregue_por_nome || '',
      f.espera_min ?? '', MOVIMENTO[f.movimento] || '', f.horario_previsto || f.saida_prevista || '', ROTULO_SITUACAO[f.situacao] || '',
      f.diferenca_min != null && f.situacao !== 'no_horario' ? Math.abs(f.diferenca_min) : '', f.observacao || '', f.recados || '',
    ]);
    return {
      nome: `retiradas_${filtros.inicio}_${filtros.fim}.xlsx`,
      buffer: gerarXlsx({
        titulo: `${cab}Retiradas — ${periodo(filtros)}${descreverFiltros(filtros)}`,
        nomeAba: 'Retiradas',
        colunas: [{ titulo: 'Data', largura: 12 }, { titulo: 'Chegada', largura: 10 }, { titulo: 'Responsável', largura: 30 },
          { titulo: 'Parentesco', largura: 14 }, { titulo: 'Alunos (turma)', largura: 44 }, { titulo: 'Leitor', largura: 22 }, { titulo: 'Situação', largura: 13 },
          { titulo: 'Entregue às', largura: 12 }, { titulo: 'Entregue por', largura: 24 }, { titulo: 'Espera (min)', largura: 13 },
          { titulo: 'Movimento', largura: 12 }, { titulo: 'Horário previsto', largura: 15 }, { titulo: 'Pontualidade', largura: 14 },
          { titulo: 'Diferença (min)', largura: 15 }, { titulo: 'Observação', largura: 40 }, { titulo: 'Recados/itens', largura: 50 }],
        linhas,
        rodape,
      }),
    };
  }
  if (tipo === 'acessos') {
    const linhas = consultarAcessos(filtros).map((e) => [
      fmtData(e.quando), e.quando.slice(11, 19), e.responsavel || (e.user_id ? `ID ${e.user_id}` : 'Não identificado'),
      e.tipo_pessoa === 'funcionario' && e.vinculo ? `Funcionário (${VINCULOS[e.vinculo].toLowerCase()})` : ROTULO_TIPO[e.tipo_pessoa] || 'Não identificado', e.cargo || e.parentesco || '', nomeLeitor(e),
      e.liberado ? 'Liberado' : 'Negado', e.liberado ? '' : (ERROS[e.erro] ?? `Código ${e.erro}`),
    ]);
    return {
      nome: `acessos_${filtros.inicio}_${filtros.fim}.xlsx`,
      buffer: gerarXlsx({
        titulo: `${cab}Acessos nos leitores — ${periodo(filtros)}${descreverFiltros(filtros)}`,
        nomeAba: 'Acessos',
        colunas: [{ titulo: 'Data', largura: 12 }, { titulo: 'Hora', largura: 10 }, { titulo: 'Pessoa', largura: 32 },
          { titulo: 'Tipo', largura: 16 }, { titulo: 'Cargo / parentesco', largura: 20 }, { titulo: 'Leitor', largura: 22 },
          { titulo: 'Resultado', largura: 12 }, { titulo: 'Motivo', largura: 28 }],
        linhas,
        rodape,
      }),
    };
  }
  if (tipo === 'atrasos') {
    const a = consultarAtrasos(filtros);
    const linhas = a.responsaveis.map((x) => [x.responsavel, x.parentesco || '', x.alunos || '', x.vezes, x.retiradas, x.media, x.maior, fmtData(x.ultima)]);
    return {
      nome: `atrasos_${filtros.inicio}_${filtros.fim}.xlsx`,
      buffer: gerarXlsx({
        titulo: `${cab}Atrasos de responsáveis — ${periodo(filtros)}${descreverFiltros({ ...filtros, atrasados: false })}`,
        nomeAba: 'Atrasos',
        colunas: [{ titulo: 'Responsável', largura: 30 }, { titulo: 'Parentesco', largura: 14 }, { titulo: 'Alunos (turma)', largura: 44 },
          { titulo: 'Atrasos', largura: 10 }, { titulo: 'Retiradas', largura: 11 }, { titulo: 'Atraso médio (min)', largura: 18 },
          { titulo: 'Maior atraso (min)', largura: 18 }, { titulo: 'Último atraso', largura: 14 }],
        linhas,
        rodape: [`Atraso = retirada depois do horário de saída do aluno (cadastro do aluno) + tolerância do aluno. ${a.resumo.atrasadas} de ${a.resumo.avaliadas} retiradas com horário definido (${a.resumo.percentual}%).`, ...rodape],
      }),
    };
  }
  if (tipo === 'frequencia') {
    const fr = consultarFrequencia(filtros);
    const linhas = fr.dias.map((d) => [fmtData(d.dia), d.funcionario, VINCULOS[d.vinculo] || '', d.cargo || '', d.horario_entrada || '', d.entrada || '', ROTULO_SITUACAO[d.situacao_entrada] || '',
      d.horario_saida || '', d.saida || '', ROTULO_SITUACAO[d.situacao_saida] || '', (d.intervalo || []).join(' '), d.passagens, d.situacao]);
    return {
      nome: `frequencia_funcionarios_${filtros.inicio}_${filtros.fim}.xlsx`,
      buffer: gerarXlsx({
        titulo: `${cab}Frequência de funcionários — ${periodo(filtros)}${descreverFiltros({ ...filtros, atrasados: false })}${filtros.atrasados ? ' (só ocorrências)' : ''}${filtros.pontualidade ? ` (${PONTUALIDADE_FUNC[filtros.pontualidade]})` : ''}`,
        nomeAba: 'Frequência',
        colunas: [{ titulo: 'Data', largura: 12 }, { titulo: 'Funcionário', largura: 30 }, { titulo: 'Tipo', largura: 20 }, { titulo: 'Cargo', largura: 18 },
          { titulo: 'Entrada prevista', largura: 15 }, { titulo: 'Entrada', largura: 10 }, { titulo: 'Horário entrada', largura: 15 },
          { titulo: 'Saída prevista', largura: 14 }, { titulo: 'Saída', largura: 10 }, { titulo: 'Horário saída', largura: 14 },
          { titulo: 'Intervalo', largura: 16 }, { titulo: 'Passagens', largura: 11 }, { titulo: 'Situação', largura: 40 }],
        linhas,
        rodape: [`Entrada = 1ª passagem antes do meio da jornada; saída = última depois do meio; as do meio são intervalo. Adiantado/atrasado: fora da tolerância do funcionário (${fr.toleranciaFuncionarioMin} min, na entrada e na saída). Hoje, antes do horário de saída, conta como em expediente.`, ...rodape],
      }),
    };
  }
  throw Object.assign(new Error('Relatório desconhecido'), { status: 404 });
}

/**
 * Relatório de atrasos: quem chega depois do horário de saída (responsáveis e alunos que mais esperam).
 * Usa os mesmos filtros do histórico (período, turma, leitor, busca).
 */
export function consultarAtrasos(filtros) {
  const base = { ...filtros, status: '', atrasados: false, esperaMin: 0, entreguePor: filtros.entreguePor || '', limite: 20000 };
  const todas = consultarRetiradas(base).filter((f) => f.atraso_min != null && (f.movimento || 'retirada') === 'retirada');
  const atrasadas = todas.filter((f) => f.atraso_min > 0);
  const ids = atrasadas.map((f) => f.id);
  const porResp = new Map(), porAluno = new Map();
  if (ids.length) {
    const linhas = db.prepare(`SELECT f.id, f.responsavel_id, f.chegada, f.atraso_min, f.atraso_alunos, r.nome, r.parentesco
        FROM fila_retirada f JOIN responsaveis r ON r.id = f.responsavel_id WHERE f.id IN (${ids.map(() => '?').join(',')})`).all(...ids);
    const alunosDe = db.prepare(`SELECT a.id, a.nome, t.nome AS turma FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id
        LEFT JOIN turmas t ON t.id = a.turma_id WHERE ra.responsavel_id = ? ORDER BY a.nome`);
    const cacheAlunos = new Map();
    for (const l of linhas) {
      if (!cacheAlunos.has(l.responsavel_id)) cacheAlunos.set(l.responsavel_id, alunosDe.all(l.responsavel_id));
      const alunos = cacheAlunos.get(l.responsavel_id);
      const r = porResp.get(l.responsavel_id) || { responsavel_id: l.responsavel_id, responsavel: l.nome, parentesco: l.parentesco,
        alunos: alunos.map((a) => a.nome + (a.turma ? ` (${a.turma})` : '')).join(', '), vezes: 0, soma: 0, maior: 0, ultima: '' };
      r.vezes++; r.soma += l.atraso_min; r.maior = Math.max(r.maior, l.atraso_min); if (l.chegada > r.ultima) r.ultima = l.chegada;
      porResp.set(l.responsavel_id, r);
      // Atraso de cada aluno gravado na chegada; registros antigos (sem o detalhe) valem para todos os alunos do responsável
      let porId = null; try { porId = l.atraso_alunos ? JSON.parse(l.atraso_alunos) : null; } catch {}
      for (const a of alunos) {
        const min = porId ? Number(porId[a.id] || 0) : l.atraso_min;
        if (!(min > 0)) continue;
        const x = porAluno.get(a.id) || { aluno: a.nome, turma: a.turma || '', vezes: 0, soma: 0, maior: 0, dias: new Set() };
        const dia = l.chegada.slice(0, 10);
        if (!x.dias.has(dia)) { x.dias.add(dia); x.vezes++; x.soma += min; x.maior = Math.max(x.maior, min); }
        porAluno.set(a.id, x);
      }
    }
  }
  const retiradasDe = new Map();
  for (const f of todas) retiradasDe.set(f.responsavel_id, (retiradasDe.get(f.responsavel_id) || 0) + 1);
  const ordenar = (a, b) => b.vezes - a.vezes || b.soma - a.soma;
  const responsaveis = [...porResp.values()].sort(ordenar).map(({ soma, ...r }) => ({ ...r, media: Math.round(soma / r.vezes),
    retiradas: retiradasDe.get(r.responsavel_id) || r.vezes }));
  const alunos = [...porAluno.values()].sort(ordenar).map(({ soma, dias, ...a }) => ({ ...a, media: Math.round(soma / a.vezes) }));
  const somaTotal = atrasadas.reduce((s, f) => s + f.atraso_min, 0);
  return {
    resumo: { avaliadas: todas.length, atrasadas: atrasadas.length, percentual: todas.length ? Math.round((atrasadas.length / todas.length) * 100) : 0,
      mediaMin: atrasadas.length ? Math.round(somaTotal / atrasadas.length) : null },
    responsaveis, alunos,
  };
}

/**
 * Frequência diária dos funcionários. As batidas liberadas do dia são separadas pelo meio da jornada
 * (separarBatidas): 1ª antes do meio = entrada, última depois = saída, as do meio = intervalo.
 * Entrada e saída comparadas ao horário do cadastro com a tolerância do funcionário (a mesma nas duas):
 * adiantado (antes de previsto − tolerância), no horário, atrasado (depois de previsto + tolerância).
 * filtros.atrasados = só dias com ocorrência (entrada atrasada, saída adiantada, sem entrada ou sem saída).
 */
export function consultarFrequencia(filtros) {
  const { inicio, fim, busca, dispositivo, atrasados, pontualidade } = filtros;
  const quando = "datetime(e.utc, 'unixepoch', 'localtime')";
  const cond = [`date(${quando}) BETWEEN ? AND ?`, 'e.liberado = 1', "r.tipo = 'funcionario'"];
  const args = [inicio, fim];
  if (dispositivo) { cond.push('e.dispositivo_id = ?'); args.push(dispositivo); }
  filtroFuncionario(filtros, cond, args);
  condicaoBusca(busca, ['r.nome', 'r.cargo', 'r.documento'], cond, args);
  const linhas = db.prepare(`
    SELECT r.id, r.nome AS funcionario, r.cargo, r.vinculo, r.horario_entrada, r.horario_saida, date(${quando}) AS dia,
           group_concat(strftime('%H:%M', ${quando})) AS batidas, count(*) AS passagens
      FROM eventos e JOIN responsaveis r ON r.id = e.responsavel_id
     WHERE ${cond.join(' AND ')}
  GROUP BY r.id, date(${quando}) ORDER BY dia DESC, r.nome`).all(...args);
  const h = obterHorarios();
  const tolE = h.toleranciaFuncionarioMin, tolS = h.toleranciaFuncionarioMin;
  const agora = new Date(); const hojeTxt = agora.toLocaleDateString('sv-SE'); const agoraMin = agora.getHours() * 60 + agora.getMinutes();
  const dias = linhas.map(({ batidas, ...l }) => {
    const { entrada, saida, intervalo } = separarBatidas(String(batidas || '').split(',').filter(Boolean), l.horario_entrada, l.horario_saida);
    // Hoje, antes do horário de saída (ou sem jornada) e ainda sem saída: está trabalhando, não é ocorrência
    const emExpediente = !saida && l.dia === hojeTxt && (!l.horario_saida || agoraMin < minutosDoDia(l.horario_saida));
    const dif_entrada_min = l.horario_entrada && entrada ? minutosDoDia(entrada) - minutosDoDia(l.horario_entrada) : null;
    const dif_saida_min = l.horario_saida && saida ? minutosDoDia(saida) - minutosDoDia(l.horario_saida) : null;
    const situacao_entrada = classificar(dif_entrada_min, tolE), situacao_saida = classificar(dif_saida_min, tolS);
    const semEntrada = !entrada && !!l.horario_entrada;
    const partes = [
      situacao_entrada === 'atrasado' && `Entrada atrasada ${dif_entrada_min} min`,
      situacao_entrada === 'adiantado' && `Entrada adiantada ${-dif_entrada_min} min`,
      semEntrada && 'Sem registro de entrada',
      situacao_saida === 'adiantado' && `Saída adiantada ${-dif_saida_min} min`,
      situacao_saida === 'atrasado' && `Saída atrasada ${dif_saida_min} min`,
      !saida && !emExpediente && 'Sem registro de saída',
    ].filter(Boolean);
    const ocorrencia = situacao_entrada === 'atrasado' || situacao_saida === 'adiantado' || semEntrada || (!saida && !emExpediente);
    const semJornada = !l.horario_entrada && !l.horario_saida;
    return { ...l, entrada, saida, intervalo, dif_entrada_min, dif_saida_min, situacao_entrada, situacao_saida,
      // compatibilidade (relatórios e telas antigos)
      atraso_entrada_min: dif_entrada_min == null ? null : situacao_entrada === 'atrasado' ? dif_entrada_min : 0,
      saida_antecipada_min: dif_saida_min == null ? null : situacao_saida === 'adiantado' ? -dif_saida_min : 0,
      em_expediente: emExpediente, ocorrencia,
      situacao: partes.join(' · ') || (emExpediente ? 'Em expediente' : semJornada ? 'Sem horário cadastrado' : 'No horário') };
  });
  const filtrados = dias.filter((d) => (!atrasados || d.ocorrencia) && passaPontualidade(d, pontualidade));
  return {
    toleranciaFuncionarioMin: tolE, toleranciaEntradaMin: tolE, toleranciaSaidaMin: tolS, toleranciaMin: tolE,
    resumo: {
      registros: dias.length,
      funcionarios: new Set(dias.map((d) => d.id)).size,
      atrasos: dias.filter((d) => d.situacao_entrada === 'atrasado').length,
      adiantados: dias.filter((d) => d.situacao_entrada === 'adiantado').length,
      antecipadas: dias.filter((d) => d.situacao_saida === 'adiantado').length,
      saidasAtrasadas: dias.filter((d) => d.situacao_saida === 'atrasado').length,
      semEntrada: dias.filter((d) => !d.entrada && d.horario_entrada).length,
      semSaida: dias.filter((d) => !d.saida && !d.em_expediente).length,
    },
    dias: filtrados,
  };
}

/** Opções para os filtros do Histórico (turmas, quem já confirmou entregas, leitores). */
export function opcoesHistorico() {
  return {
    turmas: db.prepare('SELECT id, nome, periodo FROM turmas ORDER BY nome').all(),
    entregadores: db.prepare('SELECT DISTINCT entregue_por_nome AS nome FROM fila_retirada WHERE entregue_por_nome IS NOT NULL ORDER BY entregue_por_nome').all().map((r) => r.nome),
    leitores: db.prepare('SELECT id, nome FROM dispositivos ORDER BY nome').all(),
    cargos: db.prepare("SELECT MIN(trim(cargo)) AS c FROM responsaveis WHERE tipo = 'funcionario' AND sync_status NOT IN ('remover', 'excluido') AND trim(COALESCE(cargo, '')) <> '' GROUP BY lower(trim(cargo)) ORDER BY lower(trim(cargo))").all().map((r) => r.c),
  };
}

export { ERROS as MOTIVOS_NEGADO };
