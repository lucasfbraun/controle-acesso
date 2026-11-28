// Consultas do histórico (retiradas e acessos) com filtros de período, e exportação.
import { db } from './db.js';
import { gerarXlsx } from './xlsx.js';

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const hoje = () => new Date().toLocaleDateString('sv-SE');

/** Lê e valida filtros comuns da query string. */
export function lerFiltros(url) {
  const q = new URL(url, 'http://x').searchParams;
  let inicio = q.get('inicio') || q.get('data') || hoje();
  let fim = q.get('fim') || q.get('data') || inicio;
  if (!DATA.test(inicio) || !DATA.test(fim)) throw Object.assign(new Error('Datas inválidas (use AAAA-MM-DD)'), { status: 400 });
  if (fim < inicio) [inicio, fim] = [fim, inicio];
  return {
    inicio, fim,
    status: q.get('status') || '',          // aguardando | entregue
    resultado: q.get('resultado') || '',    // liberado | negado
    busca: (q.get('busca') || '').trim(),
    limite: Math.min(Number(q.get('limite')) || 5000, 20000),
  };
}

export function consultarRetiradas({ inicio, fim, status, busca, limite = 5000 }) {
  const cond = ['date(f.chegada) BETWEEN ? AND ?'];
  const args = [inicio, fim];
  if (status === 'aguardando' || status === 'entregue') { cond.push('f.status = ?'); args.push(status); }
  if (busca) {
    cond.push(`(r.nome LIKE ? OR EXISTS (SELECT 1 FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id
                WHERE ra.responsavel_id = f.responsavel_id AND a.nome LIKE ?) OR f.observacao LIKE ?)`);
    args.push(`%${busca}%`, `%${busca}%`, `%${busca}%`);
  }
  return db.prepare(`
    SELECT f.id, f.chegada, f.status, f.entregue_em, f.entregue_por_nome, f.observacao, r.nome AS responsavel, r.parentesco,
           (SELECT group_concat(a.nome || CASE WHEN t.nome IS NOT NULL THEN ' (' || t.nome || ')' ELSE '' END, ', ')
              FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id LEFT JOIN turmas t ON t.id = a.turma_id
             WHERE ra.responsavel_id = f.responsavel_id) AS alunos,
           CAST((julianday(COALESCE(f.entregue_em, datetime('now','localtime'))) - julianday(f.chegada)) * 1440 AS INTEGER) AS espera_min
      FROM fila_retirada f JOIN responsaveis r ON r.id = f.responsavel_id
     WHERE ${cond.join(' AND ')}
  ORDER BY f.chegada DESC LIMIT ?`).all(...args, limite);
}

export function consultarAcessos({ inicio, fim, resultado, busca, limite = 5000 }) {
  const quando = "datetime(e.utc, 'unixepoch', 'localtime')";
  const cond = [`date(${quando}) BETWEEN ? AND ?`];
  const args = [inicio, fim];
  if (resultado === 'liberado') cond.push('e.liberado = 1');
  if (resultado === 'negado') cond.push('e.liberado = 0');
  if (busca) { cond.push('(r.nome LIKE ? OR e.user_id = ?)'); args.push(`%${busca}%`, busca); }
  return db.prepare(`
    SELECT e.id, ${quando} AS quando, e.user_id, e.liberado, e.metodo, e.erro, e.origem, r.nome AS responsavel
      FROM eventos e LEFT JOIN responsaveis r ON r.id = e.responsavel_id
     WHERE ${cond.join(' AND ')}
  ORDER BY e.utc DESC, e.id DESC LIMIT ?`).all(...args, limite);
}

const fmtData = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '');
const fmtDataHora = (s) => (s ? `${fmtData(s)} ${s.slice(11, 16)}` : '');
const periodo = (f) => (f.inicio === f.fim ? fmtData(f.inicio) : `${fmtData(f.inicio)} a ${fmtData(f.fim)}`);

// Códigos documentados em "Parâmetros Retornados em Eventos" (Intelbras).
const ERROS = { 0: '', 16: 'Não autorizado', 17: 'Credencial perdida/cancelada', 18: 'Sem permissão nesta porta', 19: 'Modo de abertura incorreto' };

export function exportarXlsx(tipo, filtros, nomeEscola = '') {
  if (tipo === 'retiradas') {
    const linhas = consultarRetiradas(filtros).map((f) => [
      fmtData(f.chegada), f.chegada.slice(11, 16), f.responsavel, f.parentesco || '', f.alunos || '',
      f.status === 'entregue' ? 'Entregue' : 'Aguardando', f.entregue_em ? f.entregue_em.slice(11, 16) : '', f.entregue_por_nome || '',
      f.espera_min ?? '', f.observacao || '',
    ]);
    return {
      nome: `retiradas_${filtros.inicio}_${filtros.fim}.xlsx`,
      buffer: gerarXlsx({
        titulo: `${nomeEscola ? nomeEscola + ' — ' : ''}Retiradas — ${periodo(filtros)}`,
        nomeAba: 'Retiradas',
        colunas: [{ titulo: 'Data', largura: 12 }, { titulo: 'Chegada', largura: 10 }, { titulo: 'Responsável', largura: 30 },
          { titulo: 'Parentesco', largura: 14 }, { titulo: 'Alunos (turma)', largura: 44 }, { titulo: 'Situação', largura: 13 },
          { titulo: 'Entregue às', largura: 12 }, { titulo: 'Entregue por', largura: 24 }, { titulo: 'Espera (min)', largura: 13 }, { titulo: 'Observação', largura: 40 }],
        linhas,
      }),
    };
  }
  if (tipo === 'acessos') {
    const linhas = consultarAcessos(filtros).map((e) => [
      fmtData(e.quando), e.quando.slice(11, 19), e.responsavel || (e.user_id ? `ID ${e.user_id}` : 'Não identificado'),
      e.liberado ? 'Liberado' : 'Negado', e.liberado ? '' : (ERROS[e.erro] ?? `Código ${e.erro}`), e.metodo === 15 ? 'Face' : String(e.metodo ?? ''), e.origem,
    ]);
    return {
      nome: `acessos_${filtros.inicio}_${filtros.fim}.xlsx`,
      buffer: gerarXlsx({
        titulo: `${nomeEscola ? nomeEscola + ' — ' : ''}Acessos no leitor facial — ${periodo(filtros)}`,
        nomeAba: 'Acessos',
        colunas: [{ titulo: 'Data', largura: 12 }, { titulo: 'Hora', largura: 10 }, { titulo: 'Pessoa', largura: 32 },
          { titulo: 'Resultado', largura: 12 }, { titulo: 'Motivo', largura: 28 }, { titulo: 'Método', largura: 10 }, { titulo: 'Origem', largura: 12 }],
        linhas,
      }),
    };
  }
  throw Object.assign(new Error('Relatório desconhecido'), { status: 404 });
}

export { ERROS as MOTIVOS_NEGADO };
