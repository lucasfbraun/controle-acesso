// Recados do aluno e itens para devolver ao responsável.
// Regras:
//  - O recado é do ALUNO (não da passagem): aparece em todo card seguinte do aluno, com qualquer responsável autorizado.
//  - Origem: "entrada" (observação digitada no card de entrega), "portaria" (item registrado no painel) ou "admin" (secretaria).
//  - Data do recado (padrão: hoje; a secretaria pode escolher um dia futuro): o aviso vale só nesse dia; o item para
//    devolver aparece a partir desse dia e fica em aberto até a baixa. Antes do dia, o recado fica "agendado".
//    Recados do painel (portaria/observação da entrada) são sempre do dia.
//  - "Conferir na saída" (sempre ligado para item) bloqueia o "Entregue" de um card de retirada até o conferente agir:
//    aviso → "Li e conferi"; item → "Devolvido" ou "Não devolvido" (com motivo).
//  - Aviso sem conferência só aparece; ao confirmar a retirada ele é marcado como "visto".
import { db } from './db.js';
import { gerarXlsx } from './xlsx.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS recados (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    aluno_id              INTEGER NOT NULL,
    tipo                  TEXT NOT NULL,                 -- 'aviso' | 'item'
    categoria             TEXT,                          -- item: remedio | objeto | documento | outro
    texto                 TEXT NOT NULL,
    conferir              INTEGER NOT NULL DEFAULT 0,    -- 1 = exige conferência na saída (item: sempre)
    origem                TEXT NOT NULL,                 -- 'entrada' | 'portaria' | 'admin'
    fila_origem_id        INTEGER,                       -- passagem em que foi registrado (entrada/portaria)
    criado_em             TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    criado_por_nome       TEXT,
    status                TEXT NOT NULL DEFAULT 'aberto', -- aberto | conferido | devolvido | nao_devolvido | visto
    resolvido_em          TEXT,
    resolvido_por_nome    TEXT,
    resolvido_fila_id     INTEGER,
    resolvido_responsavel TEXT,                          -- responsável presente na baixa (nome e parentesco)
    motivo                TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_recados_aluno ON recados(aluno_id, status);
  CREATE INDEX IF NOT EXISTS idx_recados_criado ON recados(criado_em);
`);
// Log de alterações do recado (ex.: baixa desfeita), uma linha por alteração.
if (!db.prepare('PRAGMA table_info(recados)').all().some((c) => c.name === 'alteracoes')) db.exec('ALTER TABLE recados ADD COLUMN alteracoes TEXT');
// Data do recado (AAAA-MM-DD): os recados anteriores valem no dia em que foram criados.
if (!db.prepare('PRAGMA table_info(recados)').all().some((c) => c.name === 'data')) {
  db.exec("ALTER TABLE recados ADD COLUMN data TEXT; UPDATE recados SET data = date(criado_em) WHERE data IS NULL; CREATE INDEX IF NOT EXISTS idx_recados_data ON recados(data);");
}

export const TIPOS = { aviso: 'Aviso', item: 'Item para devolver' };
export const CATEGORIAS = { remedio: 'Remédio', objeto: 'Objeto', documento: 'Documento', outro: 'Outro' };
export const ORIGENS = { entrada: 'Observação da entrada', portaria: 'Portaria', admin: 'Secretaria' };
/** Situação exibida (inclui as derivadas: aviso de outro dia não resolvido). */
export const SITUACOES = {
  aberto: 'Em aberto', conferido: 'Conferido', devolvido: 'Devolvido', nao_devolvido: 'Não devolvido',
  visto: 'Exibido na saída', expirado: 'Expirou sem saída', nao_conferido: 'Não conferido', agendado: 'Agendado',
};
/** Até quantos dias à frente a data do recado pode ser marcada. */
export const DIAS_MAX_AGENDAR = 365;
const TEXTO_MAX = 300, MOTIVO_MAX = 200;
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const hoje = () => new Date().toLocaleDateString('sv-SE');

const DATA = `COALESCE(r.data, date(r.criado_em))`;
/** Vigente = vale agora: item em aberto a partir da sua data, ou aviso em aberto cuja data é hoje. */
const VIGENTE = `r.status = 'aberto' AND ((r.tipo = 'item' AND ${DATA} <= date('now','localtime')) OR (r.tipo <> 'item' AND ${DATA} = date('now','localtime')))`;
/** Agendado = em aberto, com data futura (ainda não aparece no painel). */
const AGENDADO = `r.status = 'aberto' AND ${DATA} > date('now','localtime')`;
/** Exige ação do conferente na saída. */
export const exigeConferencia = (r) => r.status === 'aberto' && (r.tipo === 'item' || !!r.conferir);

const dataDo = (r) => r.data || String(r.criado_em).slice(0, 10);
/** Situação efetiva: em aberto com data futura = "agendado"; aviso aberto de dia anterior vira "não conferido" (se exigia) ou "expirou". */
export function situacao(r) {
  if (r.status !== 'aberto') return r.status;
  const d = dataDo(r), h = hoje();
  if (d > h) return 'agendado';
  if (r.tipo === 'item' || d === h) return r.status;
  return r.conferir ? 'nao_conferido' : 'expirado';
}

/** Data escolhida para o recado: AAAA-MM-DD, de hoje até DIAS_MAX_AGENDAR dias à frente. Vazio = hoje. */
function lerData(valor, atual = null) {
  const v = String(valor ?? '').trim();
  if (!v) return atual || hoje();
  if (v === atual) return v; // mantém a data que já estava (mesmo que já tenha passado)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const d = m && new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (!d || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) throw erro('Data do recado inválida');
  if (v < hoje()) throw erro('A data do recado não pode ser anterior a hoje');
  const max = new Date(); max.setDate(max.getDate() + DIAS_MAX_AGENDAR);
  if (v > max.toLocaleDateString('sv-SE')) throw erro(`A data do recado pode ser no máximo ${DIAS_MAX_AGENDAR} dias à frente`);
  return v;
}

const SELECT = `SELECT r.*, a.nome AS aluno, t.nome AS turma FROM recados r
  LEFT JOIN alunos a ON a.id = r.aluno_id LEFT JOIN turmas t ON t.id = a.turma_id`;
const comSituacao = (r) => { const s = situacao(r); return { ...r, conferir: !!r.conferir, situacao: s, exige: s === 'aberto' && exigeConferencia(r) }; };

/** Recados vigentes dos alunos (para os cards do painel), mais antigos primeiro. */
export function vigentesDosAlunos(alunoIds) {
  const ids = [...new Set(alunoIds.map(Number))].filter((n) => Number.isInteger(n) && n > 0);
  if (!ids.length) return [];
  return db.prepare(`${SELECT} WHERE ${VIGENTE} AND r.aluno_id IN (${ids.map(() => '?').join(',')}) ORDER BY r.criado_em, r.id`).all(...ids).map(comSituacao);
}

/**
 * Recados de um card: os vigentes dos alunos que ainda não saíram, exceto os registrados nesta mesma passagem
 * (esses aparecem à parte, como "registrados nesta entrega", para poder corrigir um engano).
 */
export function recadosDoCard(f) {
  const alunos = (f.criancas || []).filter((c) => !c.retirado).map((c) => c.id);
  const todos = vigentesDosAlunos(alunos);
  return {
    recados: todos.filter((r) => r.fila_origem_id !== f.id),
    registrados: todos.filter((r) => r.fila_origem_id === f.id),
  };
}

/** Pendências que impedem confirmar a SAÍDA deste card (cards de entrega não bloqueiam). */
export function pendenciasDaSaida(f) {
  if (f.movimento === 'entrega') return [];
  return recadosDoCard(f).recados.filter((r) => r.exige);
}

function lerAlunos(alunos) {
  const ids = [...new Set((Array.isArray(alunos) ? alunos : [alunos]).map(Number))].filter((n) => Number.isInteger(n) && n > 0);
  if (!ids.length) throw erro('Escolha ao menos um aluno');
  const existentes = new Set(db.prepare(`SELECT id FROM alunos WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids).map((a) => a.id));
  const faltam = ids.filter((id) => !existentes.has(id));
  if (faltam.length) throw erro(`Aluno inexistente: ${faltam.join(', ')}`);
  return ids;
}

function lerConteudo({ tipo, categoria, texto, conferir }) {
  if (!TIPOS[tipo]) throw erro('Tipo de recado inválido (aviso ou item)');
  const t = String(texto ?? '').trim();
  if (!t) throw erro(tipo === 'item' ? 'Descreva o item (ex.: "Amoxicilina, 1 frasco")' : 'Escreva o recado');
  if (t.length > TEXTO_MAX) throw erro(`Recado com mais de ${TEXTO_MAX} caracteres`);
  let cat = null;
  if (tipo === 'item') {
    cat = categoria || 'outro';
    if (!CATEGORIAS[cat]) throw erro('Categoria inválida (remédio, objeto, documento ou outro)');
  }
  return { tipo, categoria: cat, texto: t, conferir: tipo === 'item' || !!conferir ? 1 : 0 };
}

/** Cria o mesmo recado para um ou mais alunos (irmãos). @returns ids criados */
export function criarRecados({ alunos, origem = 'admin', filaId = null, usuario = null, ...dados }) {
  if (!ORIGENS[origem]) throw erro('Origem inválida');
  const ids = lerAlunos(alunos);
  const c = lerConteudo(dados);
  const data = origem === 'admin' ? lerData(dados.data) : hoje(); // do painel: sempre do dia
  const ins = db.prepare(`INSERT INTO recados (aluno_id, tipo, categoria, texto, conferir, origem, fila_origem_id, criado_por_nome, data)
                          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  return ids.map((id) => Number(ins.run(id, c.tipo, c.categoria, c.texto, c.conferir, origem, filaId, usuario?.nome ?? null, data).lastInsertRowid));
}

export function obterRecado(id) {
  const r = db.prepare(`${SELECT} WHERE r.id = ?`).get(Number(id));
  if (!r) throw erro('Recado não encontrado', 404);
  return comSituacao(r);
}

/** Editar (só em aberto): texto, categoria, conferência e data. */
export function editarRecado(id, dados) {
  const r = obterRecado(id);
  if (r.status !== 'aberto') throw erro('Recado já resolvido: não pode ser alterado', 409);
  const c = lerConteudo({ tipo: r.tipo, categoria: dados.categoria ?? r.categoria, texto: dados.texto ?? r.texto, conferir: dados.conferir ?? r.conferir });
  const data = dados.data === undefined ? dataDo(r) : lerData(dados.data, dataDo(r));
  db.prepare('UPDATE recados SET categoria = ?, texto = ?, conferir = ?, data = ? WHERE id = ?').run(c.categoria, c.texto, c.conferir, data, r.id);
  return obterRecado(r.id);
}

/** Excluir: só em aberto (o que já teve baixa fica no histórico). */
export function excluirRecado(id) {
  const r = obterRecado(id);
  if (r.status !== 'aberto') throw erro('Recado já resolvido: fica no histórico e não pode ser excluído', 409);
  db.prepare('DELETE FROM recados WHERE id = ?').run(r.id);
  return { ok: true };
}

/**
 * Baixa de um recado. acao: conferido (aviso) | devolvido | nao_devolvido (item; motivo obrigatório).
 * filaId: passagem em que a baixa foi feita (o responsável presente fica registrado).
 */
export function resolverRecado(id, { acao, motivo, filaId = null, usuario = null } = {}) {
  const r = obterRecado(id);
  if (r.status !== 'aberto') {
    throw erro(`Este recado já foi resolvido${r.resolvido_por_nome ? ` por ${r.resolvido_por_nome}` : ''}${r.resolvido_em ? ` às ${r.resolvido_em.slice(11, 16)}` : ''}`, 409);
  }
  const validas = r.tipo === 'item' ? ['devolvido', 'nao_devolvido'] : ['conferido'];
  if (!validas.includes(acao)) throw erro(r.tipo === 'item' ? 'Escolha "Devolvido" ou "Não devolvido"' : 'Ação inválida para aviso');
  const m = String(motivo ?? '').trim().slice(0, MOTIVO_MAX);
  if (acao === 'nao_devolvido' && !m) throw erro('Informe o motivo de não devolver o item');
  let responsavel = null;
  if (filaId) {
    const p = db.prepare('SELECT r.nome, r.parentesco FROM fila_retirada f JOIN responsaveis r ON r.id = f.responsavel_id WHERE f.id = ?').get(Number(filaId));
    if (p) responsavel = p.parentesco ? `${p.nome} (${p.parentesco})` : p.nome;
  }
  db.prepare(`UPDATE recados SET status = ?, resolvido_em = datetime('now','localtime'), resolvido_por_nome = ?, resolvido_fila_id = ?,
              resolvido_responsavel = ?, motivo = ? WHERE id = ? AND status = 'aberto'`)
    .run(acao, usuario?.nome ?? null, filaId ? Number(filaId) : null, responsavel, m || null, r.id);
  return obterRecado(r.id);
}

/** Retirada confirmada: avisos sem conferência dos alunos desse card passam a "exibido na saída". */
export function marcarVistos(f, usuario) {
  const ids = recadosDoCard(f).recados.filter((r) => r.tipo === 'aviso' && !r.conferir).map((r) => r.id);
  if (!ids.length) return 0;
  const p = f.responsavel ? (f.responsavel.parentesco ? `${f.responsavel.nome} (${f.responsavel.parentesco})` : f.responsavel.nome) : null;
  const up = db.prepare(`UPDATE recados SET status = 'visto', resolvido_em = datetime('now','localtime'), resolvido_por_nome = ?, resolvido_fila_id = ?, resolvido_responsavel = ?
                         WHERE id = ? AND status = 'aberto'`);
  for (const id of ids) up.run(usuario?.nome ?? null, f.id, p, id);
  return ids.length;
}

/** Desfazer uma confirmação: volta o que ela fez com os recados. */
export function desfazerRecadosDaPassagem(filaId, movimento, usuario = null) {
  if (movimento === 'entrega') {
    // Observação da entrada vira recado só ao confirmar; desfazer remove (se ninguém conferiu ainda).
    db.prepare("DELETE FROM recados WHERE fila_origem_id = ? AND origem = 'entrada' AND status = 'aberto'").run(filaId);
  }
  // Baixas feitas neste card (devolvido, não devolvido, li e conferi, exibido) voltam a pendente; o que havia fica no log.
  const baixados = db.prepare("SELECT * FROM recados WHERE resolvido_fila_id = ? AND status <> 'aberto'").all(filaId);
  if (!baixados.length) return 0;
  const agora = db.prepare("SELECT strftime('%d/%m/%Y %H:%M','now','localtime') AS t").get().t;
  const up = db.prepare(`UPDATE recados SET status = 'aberto', resolvido_em = NULL, resolvido_por_nome = NULL, resolvido_fila_id = NULL,
                         resolvido_responsavel = NULL, motivo = NULL, alteracoes = ? WHERE id = ?`);
  for (const r of baixados) {
    const antes = [SITUACOES[r.status] || r.status, r.resolvido_em && `em ${fmtDH(r.resolvido_em)}`, r.resolvido_por_nome && `por ${r.resolvido_por_nome}`,
      r.resolvido_responsavel && `responsável ${r.resolvido_responsavel}`, r.motivo && `motivo: ${r.motivo}`].filter(Boolean).join(' ');
    const linha = `${agora}: voltou para pendente (confirmação desfeita${usuario?.nome ? ` por ${usuario.nome}` : ''}). Antes: ${antes}`;
    up.run(r.alteracoes ? `${r.alteracoes}\n${linha}` : linha, r.id);
  }
  return baixados.length;
}

/** Observação do card de entrega vira recado dos alunos (ao confirmar a entrega). */
export function recadoDaEntrada(f, usuario) {
  const texto = String(f.observacao ?? '').trim();
  if (!texto) return [];
  if (db.prepare("SELECT 1 FROM recados WHERE fila_origem_id = ? AND origem = 'entrada'").get(f.id)) return []; // já criado
  const alunos = (f.criancas || []).filter((c) => !c.retirado).map((c) => c.id);
  if (!alunos.length) return [];
  return criarRecados({ alunos, origem: 'entrada', filaId: f.id, usuario, tipo: 'aviso', texto: texto.slice(0, TEXTO_MAX), conferir: !!f.obs_conferir });
}

/** Lista do dia para o painel (só leitura): vigentes + resolvidos hoje. */
export function recadosDoDia() {
  const lista = db.prepare(`${SELECT} WHERE ${VIGENTE} OR date(r.resolvido_em) = date('now','localtime') ORDER BY (r.status = 'aberto') DESC, a.nome, r.criado_em`).all().map(comSituacao);
  return { abertos: lista.filter((r) => r.status === 'aberto').length, pendentes: lista.filter((r) => r.exige).length, lista };
}

/** Histórico (admin): período pela data do recado; "aberto" (vale agora) e "agendado" ignoram o período. */
export function consultarRecados({ inicio, fim, situacao: sit, tipo, categoria, busca, limite = 5000 } = {}) {
  const w = [], p = [];
  if (sit === 'aberto') w.push(VIGENTE);
  else if (sit === 'agendado') w.push(AGENDADO);
  else {
    if (inicio) { w.push(`${DATA} >= ?`); p.push(inicio); }
    if (fim) { w.push(`${DATA} <= ?`); p.push(fim); }
  }
  if (tipo) { w.push('r.tipo = ?'); p.push(tipo); }
  if (categoria) { w.push('r.categoria = ?'); p.push(categoria); }
  for (const t of String(busca || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8)) {
    w.push(`lower(COALESCE(a.nome,'') || ' ' || COALESCE(t.nome,'') || ' ' || r.texto || ' ' || COALESCE(r.criado_por_nome,'') || ' ' || COALESCE(r.resolvido_por_nome,'') || ' ' || COALESCE(r.resolvido_responsavel,'') || ' ' || COALESCE(r.motivo,'') || ' ' || COALESCE(r.alteracoes,'')) LIKE ?`);
    p.push(`%${t}%`);
  }
  const ordem = sit === 'agendado' ? `${DATA}, r.criado_em, r.id` : `${DATA} DESC, r.criado_em DESC, r.id DESC`;
  let lista = db.prepare(`${SELECT}${w.length ? ' WHERE ' + w.join(' AND ') : ''} ORDER BY ${ordem} LIMIT ?`).all(...p, Math.min(Number(limite) || 5000, 5000)).map(comSituacao);
  if (sit && sit !== 'aberto') lista = lista.filter((r) => r.situacao === sit);
  const resumo = { total: lista.length };
  for (const k of Object.keys(SITUACOES)) resumo[k] = lista.filter((r) => r.situacao === k).length;
  const abertos = db.prepare(`SELECT r.tipo, r.conferir, ${DATA} AS data FROM recados r WHERE ${VIGENTE}`).all();
  resumo.abertosAgora = abertos.length;
  resumo.itensAbertos = abertos.filter((r) => r.tipo === 'item').length;
  resumo.itensAntigos = abertos.filter((r) => r.tipo === 'item' && r.data < hoje()).length;
  resumo.agendadosAgora = db.prepare(`SELECT COUNT(*) AS n FROM recados r WHERE ${AGENDADO}`).get().n;
  return { lista, resumo };
}

/** Quantos itens em aberto cada aluno tem (selo na lista de alunos). */
export function itensAbertosPorAluno() {
  return new Map(db.prepare(`SELECT r.aluno_id, COUNT(*) AS n FROM recados r WHERE r.tipo = 'item' AND ${VIGENTE} GROUP BY r.aluno_id`).all().map((x) => [x.aluno_id, x.n]));
}

export function apagarRecadosDoAluno(alunoId) {
  db.prepare('DELETE FROM recados WHERE aluno_id = ?').run(Number(alunoId));
}

const fmtDH = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}` : '');
/** Planilha do histórico de recados (mesmos filtros da aba). */
export function exportarRecadosXlsx(filtros, nomeEscola = '', aviso = '') {
  const { lista } = consultarRecados(filtros);
  const especial = { aberto: ['em aberto', 'em-aberto'], agendado: ['agendados', 'agendados'] }[filtros.situacao];
  const per = especial ? especial[0] : [filtros.inicio, filtros.fim].filter(Boolean).map((d) => d.split('-').reverse().join('/')).join(' a ');
  return {
    nome: `recados_${especial ? especial[1] : `${filtros.inicio || ''}_${filtros.fim || ''}`}.xlsx`,
    buffer: gerarXlsx({
      titulo: `${nomeEscola ? nomeEscola + ' — ' : ''}Recados e itens — ${per}`,
      nomeAba: 'Recados',
      colunas: [{ titulo: 'Data do recado', largura: 12 }, { titulo: 'Registrado em', largura: 17 }, { titulo: 'Aluno', largura: 30 }, { titulo: 'Turma', largura: 14 }, { titulo: 'Tipo', largura: 18 },
        { titulo: 'Categoria', largura: 12 }, { titulo: 'Recado', largura: 44 }, { titulo: 'Conferir na saída', largura: 10 }, { titulo: 'Origem', largura: 22 },
        { titulo: 'Registrado por', largura: 22 }, { titulo: 'Situação', largura: 18 }, { titulo: 'Resolvido em', largura: 17 }, { titulo: 'Resolvido por', largura: 22 },
        { titulo: 'Responsável presente', largura: 28 }, { titulo: 'Motivo', largura: 30 }, { titulo: 'Alterações', largura: 50 }],
      linhas: lista.map((r) => [dataDo(r).split('-').reverse().join('/'), fmtDH(r.criado_em), r.aluno || `Aluno ${r.aluno_id}`, r.turma || '', TIPOS[r.tipo], CATEGORIAS[r.categoria] || '', r.texto,
        r.tipo === 'item' || r.conferir ? 'Sim' : 'Não', ORIGENS[r.origem] || r.origem, r.criado_por_nome || '', SITUACOES[r.situacao] || r.situacao,
        fmtDH(r.resolvido_em), r.resolvido_por_nome || '', r.resolvido_responsavel || '', r.motivo || '', r.alteracoes || '']),
      rodape: aviso ? [aviso] : [],
    }),
  };
}
