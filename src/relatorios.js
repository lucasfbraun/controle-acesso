// Consultas do histórico (retiradas e acessos) com filtros, e exportação.
import { db, normalizar } from './db.js';
import { gerarXlsx } from './xlsx.js';

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const hoje = () => new Date().toLocaleDateString('sv-SE');

/** Lê e valida filtros da query string. */
export function lerFiltros(url) {
  const q = new URL(url, 'http://x').searchParams;
  let inicio = q.get('inicio') || q.get('data') || hoje();
  let fim = q.get('fim') || q.get('data') || inicio;
  if (!DATA.test(inicio) || !DATA.test(fim)) throw Object.assign(new Error('Datas inválidas (use AAAA-MM-DD)'), { status: 400 });
  if (fim < inicio) [inicio, fim] = [fim, inicio];
  const tipo = q.get('tipo') || '';
  const hora = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : '');
  return {
    inicio, fim,
    status: q.get('status') || '',          // aguardando | entregue
    resultado: q.get('resultado') || '',    // liberado | negado
    tipo: ['responsavel', 'funcionario', 'nao_identificado'].includes(tipo) ? tipo : '', // vazio = todos
    dispositivo: Number(q.get('dispositivo')) || null,
    turma: Number(q.get('turma')) || null,
    entreguePor: (q.get('entreguePor') || '').trim(),
    horaInicio: hora(q.get('horaInicio')),
    horaFim: hora(q.get('horaFim')),
    esperaMin: Math.max(0, Number(q.get('esperaMin')) || 0),
    busca: (q.get('busca') || '').trim(),
    limite: Math.min(Number(q.get('limite')) || 5000, 20000),
  };
}

/**
 * Quebra a busca em termos: palavras soltas ou "frases entre aspas".
 * Cada termo precisa aparecer em pelo menos um dos campos (sem diferenciar acentos e maiúsculas).
 */
export function termosBusca(busca) {
  const termos = [];
  for (const m of String(busca || '').matchAll(/"([^"]+)"|(\S+)/g)) {
    const t = normalizar((m[1] || m[2]).trim());
    if (t) termos.push(t);
  }
  return termos.slice(0, 10);
}

function condicaoBusca(busca, campos, cond, args) {
  for (const termo of termosBusca(busca)) {
    cond.push(`(${campos.map((c) => `sem_acento(${c}) LIKE ?`).join(' OR ')})`);
    for (let i = 0; i < campos.length; i++) args.push(`%${termo}%`);
  }
}

// Alunos e turmas vinculados a uma pessoa (para busca e exibição)
const ALUNOS_DE = (col) => `(SELECT group_concat(a.nome || ' ' || COALESCE(t.nome, ''), ' ') FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id
  LEFT JOIN turmas t ON t.id = a.turma_id WHERE ra.responsavel_id = ${col})`;

export function consultarRetiradas({ inicio, fim, status, busca, dispositivo, turma, entreguePor, horaInicio, horaFim, esperaMin, limite = 5000 }) {
  const cond = ['date(f.chegada) BETWEEN ? AND ?'];
  const args = [inicio, fim];
  if (status === 'aguardando' || status === 'entregue') { cond.push('f.status = ?'); args.push(status); }
  if (dispositivo) { cond.push('e.dispositivo_id = ?'); args.push(dispositivo); }
  if (turma) { cond.push('EXISTS (SELECT 1 FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id WHERE ra.responsavel_id = f.responsavel_id AND a.turma_id = ?)'); args.push(turma); }
  if (entreguePor === '__ninguem__') cond.push('f.entregue_por_nome IS NULL');
  else if (entreguePor) { cond.push('f.entregue_por_nome = ?'); args.push(entreguePor); }
  if (horaInicio) { cond.push("strftime('%H:%M', f.chegada) >= ?"); args.push(horaInicio); }
  if (horaFim) { cond.push("strftime('%H:%M', f.chegada) <= ?"); args.push(horaFim); }
  if (esperaMin) { cond.push("(julianday(COALESCE(f.entregue_em, datetime('now','localtime'))) - julianday(f.chegada)) * 1440 >= ?"); args.push(esperaMin); }
  condicaoBusca(busca, ['r.nome', 'r.parentesco', 'r.documento', 'r.telefone', 'f.observacao', 'f.entregue_por_nome', 'd.nome', ALUNOS_DE('f.responsavel_id')], cond, args);
  return db.prepare(`
    SELECT f.id, f.chegada, f.status, f.entregue_em, f.entregue_por_nome, f.observacao, r.nome AS responsavel, r.parentesco,
           d.nome AS dispositivo,
           (SELECT group_concat(a.nome || CASE WHEN t.nome IS NOT NULL THEN ' (' || t.nome || ')' ELSE '' END, ', ')
              FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id LEFT JOIN turmas t ON t.id = a.turma_id
             WHERE ra.responsavel_id = f.responsavel_id) AS alunos,
           CAST((julianday(COALESCE(f.entregue_em, datetime('now','localtime'))) - julianday(f.chegada)) * 1440 AS INTEGER) AS espera_min
      FROM fila_retirada f JOIN responsaveis r ON r.id = f.responsavel_id
 LEFT JOIN eventos e ON e.id = f.evento_id
 LEFT JOIN dispositivos d ON d.id = e.dispositivo_id
     WHERE ${cond.join(' AND ')}
  ORDER BY f.chegada DESC LIMIT ?`).all(...args, limite);
}

export function consultarAcessos({ inicio, fim, resultado, busca, tipo, dispositivo, turma, horaInicio, horaFim, limite = 5000 }) {
  const quando = "datetime(e.utc, 'unixepoch', 'localtime')";
  const cond = [`date(${quando}) BETWEEN ? AND ?`];
  const args = [inicio, fim];
  if (resultado === 'liberado') cond.push('e.liberado = 1');
  if (resultado === 'negado') cond.push('e.liberado = 0');
  if (tipo === 'responsavel' || tipo === 'funcionario') { cond.push('r.tipo = ?'); args.push(tipo); }
  if (tipo === 'nao_identificado') cond.push('r.id IS NULL');
  if (dispositivo) { cond.push('e.dispositivo_id = ?'); args.push(dispositivo); }
  if (turma) { cond.push('EXISTS (SELECT 1 FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id WHERE ra.responsavel_id = r.id AND a.turma_id = ?)'); args.push(turma); }
  if (horaInicio) { cond.push(`strftime('%H:%M', ${quando}) >= ?`); args.push(horaInicio); }
  if (horaFim) { cond.push(`strftime('%H:%M', ${quando}) <= ?`); args.push(horaFim); }
  condicaoBusca(busca, ['r.nome', 'r.cargo', 'r.parentesco', 'r.documento', 'e.user_id', 'd.nome', ALUNOS_DE('r.id')], cond, args);
  return db.prepare(`
    SELECT e.id, ${quando} AS quando, e.user_id, e.liberado, e.metodo, e.erro, e.origem,
           r.nome AS responsavel, r.tipo AS tipo_pessoa, r.cargo, r.parentesco, d.nome AS dispositivo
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
  if (f.tipo) partes.push(f.tipo === 'nao_identificado' ? 'não identificados' : `${ROTULO_TIPO[f.tipo].toLowerCase()}s`);
  if (f.dispositivo) { const d = db.prepare('SELECT nome FROM dispositivos WHERE id = ?').get(f.dispositivo); if (d) partes.push(`leitor ${d.nome}`); }
  if (f.turma) { const tu = db.prepare('SELECT nome FROM turmas WHERE id = ?').get(f.turma); if (tu) partes.push(`turma ${tu.nome}`); }
  if (f.entreguePor) partes.push(f.entreguePor === '__ninguem__' ? 'sem entrega confirmada' : `entregue por ${f.entreguePor}`);
  if (f.horaInicio || f.horaFim) partes.push(`horário ${f.horaInicio || '00:00'}–${f.horaFim || '23:59'}`);
  if (f.esperaMin) partes.push(`espera ≥ ${f.esperaMin} min`);
  if (f.resultado) partes.push(f.resultado === 'liberado' ? 'liberados' : 'negados');
  if (f.status) partes.push(f.status === 'entregue' ? 'entregues' : 'aguardando');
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
      f.espera_min ?? '', f.observacao || '',
    ]);
    return {
      nome: `retiradas_${filtros.inicio}_${filtros.fim}.xlsx`,
      buffer: gerarXlsx({
        titulo: `${cab}Retiradas — ${periodo(filtros)}${descreverFiltros(filtros)}`,
        nomeAba: 'Retiradas',
        colunas: [{ titulo: 'Data', largura: 12 }, { titulo: 'Chegada', largura: 10 }, { titulo: 'Responsável', largura: 30 },
          { titulo: 'Parentesco', largura: 14 }, { titulo: 'Alunos (turma)', largura: 44 }, { titulo: 'Leitor', largura: 22 }, { titulo: 'Situação', largura: 13 },
          { titulo: 'Entregue às', largura: 12 }, { titulo: 'Entregue por', largura: 24 }, { titulo: 'Espera (min)', largura: 13 }, { titulo: 'Observação', largura: 40 }],
        linhas,
        rodape,
      }),
    };
  }
  if (tipo === 'acessos') {
    const linhas = consultarAcessos(filtros).map((e) => [
      fmtData(e.quando), e.quando.slice(11, 19), e.responsavel || (e.user_id ? `ID ${e.user_id}` : 'Não identificado'),
      ROTULO_TIPO[e.tipo_pessoa] || 'Não identificado', e.cargo || e.parentesco || '', nomeLeitor(e),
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
  throw Object.assign(new Error('Relatório desconhecido'), { status: 404 });
}

/** Opções para os filtros do Histórico (turmas, quem já confirmou entregas, leitores). */
export function opcoesHistorico() {
  return {
    turmas: db.prepare('SELECT id, nome, periodo FROM turmas ORDER BY nome').all(),
    entregadores: db.prepare('SELECT DISTINCT entregue_por_nome AS nome FROM fila_retirada WHERE entregue_por_nome IS NOT NULL ORDER BY entregue_por_nome').all().map((r) => r.nome),
    leitores: db.prepare('SELECT id, nome FROM dispositivos ORDER BY nome').all(),
  };
}

export { ERROS as MOTIVOS_NEGADO };
