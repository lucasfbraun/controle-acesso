import { createServer } from 'node:http';
import { createServer as createServerHttps } from 'node:https';
import { readFileSync, existsSync, writeFileSync, unlinkSync, statSync } from 'node:fs';
import { join, extname, normalize, basename, sep } from 'node:path';
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { networkInterfaces } from 'node:os';
import { config, RAIZ, DIR_FOTOS, DIR_EVENTOS } from './config.js';
import { db } from './db.js';
import { conectarPainel, processarAcesso, dePush, transmitir, transmitirFila, totalPaineis, montarRetirada,
  listarFila, marcarEntregue, desfazerEntrega, salvarObservacao, corrigirMovimento, cardAguardando } from './eventos.js';
import { criarRecados, obterRecado, editarRecado, excluirRecado, resolverRecado, consultarRecados, exportarRecadosXlsx, itensAbertosPorAluno, apagarRecadosDoAluno } from './recados.js';
import { obterIdentidade, salvarIdentidade, cssIdentidade, DIR_MARCA } from './identidade.js';
import { lerFiltros, consultarRetiradas, consultarAcessos, consultarAtrasos, consultarFrequencia, exportarXlsx, opcoesHistorico, VINCULOS } from './relatorios.js';
import { obterHorarios, salvarHorarios, lerHora, lerDias, migrarHorariosParaOCadastro } from './horarios.js';
import { PERMISSOES, login, logout, cookieSessao, usuarioDaRequisicao, temPermissao, listarUsuarios, salvarUsuario, excluirUsuario,
  trocarMinhaSenha, listarPerfis, salvarPerfil, excluirPerfil, tokenDaRequisicao } from './auth.js';
import { verificarSistema, executarTestes, ultimoResultado, coberturaFuncionalidades, testesEmExecucao } from './diagnostico.js';
import { obterRetencao, salvarRetencao, iniciarRetencao, textoPolitica } from './retencao.js';
import { obterConfigBackup, salvarConfigBackup, verificarPasta, listarPastas, fazerBackup, listarBackups, caminhoBackup, importarBackup, iniciarAgendador } from './backup.js';
import { PERM_LICENCIADOR, garantirLicenciador, capturarAcessosOcultos, sanearAcessosImportados, gerarTokens, inserirToken, listarLicencas, resumoLicencas, removerLicenca, listarTokensGerados,
  revogarToken, reativarToken, listarRevogados, ocultarDatas, PERM_GERAR_TOKENS, PERM_SUPORTE, listarGeradores, salvarGerador, excluirGerador,
  podeGerarTokens, tipoLicenciamento, codigoInstalacao } from './licencas.js';
import { estadoAtualizacao, receberAtualizacao, buildAtual } from './atualizacao.js';
import { arquivarPessoa } from './sincronizacao.js';
import { demonstracaoAtiva, definirDemonstracao, pessoasDaDemonstracao, limparDemonstracao } from './demonstracao.js';
import { darCiencia } from './negados.js';
import { obterConfigSmtp, salvarConfigSmtp, enviarEmail, emailValido, enviarManterAtiva, iniciarManterAtiva } from './email.js';
import { resumoRedefinicao, redefinirBanco, FRASE_CONFIRMACAO } from './redefinicao.js';
import { recuperacaoDisponivel, solicitarRedefinicao, conferirToken, redefinirSenha } from './recuperacao.js';
import { MODELOS_HOMOLOGADOS, listarDispositivos, statusDispositivos, iniciarTodos, criarDispositivo, atualizarDispositivo, excluirDispositivo,
  renovarLicenca, testarConexao, sincronizarEmTodos, sincronizarAgora, acaoDispositivo, aoMudarStatus, temDispositivoAtivo, aplicarLicencas,
  saudeDispositivo, fotoAoVivo, resetFabrica } from './dispositivos.js';

const PUBLIC = join(RAIZ, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.json': 'application/json', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json; charset=utf-8' };

// ---------------- Dispositivos (leitores faciais licenciados) ----------------
const statusLeitor = () => statusDispositivos();
aoMudarStatus(() => transmitir('leitor', statusLeitor()));
iniciarTodos();
iniciarAgendador();
iniciarRetencao();
iniciarManterAtiva();

// ---------------- Utilidades HTTP ----------------
function enviar(res, status, corpo, tipo = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': tipo });
  res.end(typeof corpo === 'string' || Buffer.isBuffer(corpo) ? corpo : JSON.stringify(corpo));
}

function lerCorpo(req, limite = 10 * 1024 * 1024) {
  return new Promise((ok, falha) => {
    const partes = []; let tam = 0;
    req.on('data', (c) => { tam += c.length; if (tam > limite) { falha(Object.assign(new Error('Conteúdo enviado é grande demais'), { status: 413 })); req.destroy(); } else partes.push(c); });
    req.on('end', () => ok(Buffer.concat(partes)));
    req.on('error', falha);
  });
}

async function lerJson(req) {
  const b = await lerCorpo(req);
  if (!b.length) return {};
  try { return JSON.parse(b.toString('utf8')); } catch { throw Object.assign(new Error('Dados inválidos (JSON malformado)'), { status: 400 }); }
}


/** Manifesto do aplicativo instalável (PWA) da administração; o nome segue a identidade visual. */
export function manifestoApp() {
  const nome = String(obterIdentidade().nomeEscola || '').trim() || 'Retirada Escolar';
  return {
    id: '/admin', name: `${nome} · Administração`, short_name: nome.length > 20 ? 'Administração' : nome,
    description: 'Administração do sistema de retirada escolar', lang: 'pt-BR',
    start_url: '/admin', scope: '/', display: 'standalone', background_color: '#f4f6f3', theme_color: '#f4f6f3',
    icons: [{ src: '/img/app-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: '/img/app-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }],
  };
}

function servirArquivo(res, caminho, cache = false) {
  if (!existsSync(caminho) || !statSync(caminho).isFile()) return enviar(res, 404, { erro: 'não encontrado' });
  res.writeHead(200, { 'Content-Type': MIME[extname(caminho).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': cache ? 'private, max-age=86400' : 'no-cache' });
  res.end(readFileSync(caminho));
}

/** Limite de toda imagem enviada (fotos, logos, fundo). O leitor facial aceita no máximo 100 KB. */
export const LIMITE_IMAGEM_BYTES = 100 * 1024;

/** Salva uma foto recebida como data URL (JPEG/PNG). Recusa acima de 100 KB. Retorna o nome do arquivo. */
function salvarFoto(dataUrl, prefixo) {
  const m = /^data:image\/(jpeg|png);base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw Object.assign(new Error('Foto inválida (esperado JPG ou PNG)'), { status: 400 });
  const buf = Buffer.from(m[2], 'base64');
  const ehJpg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const ehPng = buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!ehJpg && !ehPng) throw Object.assign(new Error('Foto inválida: o arquivo não é uma imagem JPG ou PNG'), { status: 400 });
  if (buf.length > LIMITE_IMAGEM_BYTES) {
    throw Object.assign(new Error(`Foto com ${Math.ceil(buf.length / 1024)} KB: o limite é 100 KB`), { status: 400 });
  }
  const nome = `${prefixo}-${Date.now()}.${ehPng ? 'png' : 'jpg'}`;
  writeFileSync(join(DIR_FOTOS, nome), buf);
  return { nome, tamanho: buf.length };
}

function apagarFoto(nome) {
  if (nome) try { unlinkSync(join(DIR_FOTOS, basename(nome))); } catch {}
}

// ---------------- Rotas da API ----------------
const ehSoGerador = (u) => !!u && u.permissoes.length > 0 && u.permissoes.every((p) => p === PERM_GERAR_TOKENS);
const LIVRES_GERADOR = new Set(['/api/eu', '/api/eu/senha', '/api/logout']);
const rotas = [];
/** Permissão exigida por padrão, conforme o recurso. `null` = basta estar logado. */
function permissaoPadrao(metodo, padrao) {
  if (/^\/api\/(turmas|alunos|responsaveis|funcionarios|simular)/.test(padrao)) return 'cadastros';
  if (/^\/api\/(eventos|retiradas|relatorio)/.test(padrao)) return 'historico';
  if (padrao.startsWith('/api/leitor')) return 'leitor';
  if (/^\/api\/(usuarios|perfis|permissoes)/.test(padrao)) return 'usuarios';
  if (padrao.startsWith('/api/fila') && metodo !== 'GET') return 'painel.entregar';
  if (padrao.startsWith('/api/fila') || padrao.startsWith('/api/painel')) return 'painel.ver';
  if (padrao === '/api/identidade' && metodo !== 'GET') return 'identidade';
  return null;
}

/**
 * Registra rota. opts.publica: sem login; opts.perm: permissão exigida (padrão por recurso).
 * O usuário logado fica em req.usuario.
 */
const rota = (metodo, padrao, fn, { publica = false, perm } = {}) => {
  const chaves = [];
  const re = new RegExp('^' + padrao.replace(/:(\w+)/g, (_, k) => { chaves.push(k); return '([^/]+)'; }) + '$');
  rotas.push({ metodo, padrao, re, chaves, fn, publica, perm: perm === undefined ? permissaoPadrao(metodo, padrao) : perm });
};

const naoAutenticado = (res) => enviar(res, 401, { erro: 'Faça login para continuar', codigo: 'login' });
const semPermissao = (res, perm) => enviar(res, 403, { erro: `Seu perfil não tem a permissão: ${PERMISSOES[perm] || perm}`, codigo: 'permissao' });

// --- Turmas
const lerPeriodo = (v) => { const t = String(v ?? '').trim(); if (!t) return null;
  if (!['Manhã', 'Tarde', 'Integral'].includes(t)) throw Object.assign(new Error('Período inválido (use Manhã, Tarde ou Integral)'), { status: 400 }); return t; };
rota('GET', '/api/turmas', () => {
  return db.prepare(`SELECT t.*, (SELECT COUNT(*) FROM alunos a WHERE a.turma_id = t.id AND a.ativo = 1) AS total_alunos,
                       (SELECT COUNT(*) FROM alunos a WHERE a.contraturno_turma_id = t.id AND a.ativo = 1) AS total_contraturno
                       FROM turmas t ORDER BY t.nome`).all();
});
const NOME_TURMA_MAX = 60;
const conferirNomeTurma = (nome) => {
  if (!nome?.trim()) throw Object.assign(new Error('Nome obrigatório'), { status: 400 });
  if (nome.trim().length > NOME_TURMA_MAX) throw Object.assign(new Error(`Nome da turma: até ${NOME_TURMA_MAX} caracteres`), { status: 400 });
};
rota('POST', '/api/turmas', async (req) => {
  const { nome, periodo } = await lerJson(req); // horários ficam no cadastro de cada aluno
  conferirNomeTurma(nome);
  const r = db.prepare('INSERT INTO turmas (nome, periodo) VALUES (?, ?)').run(nome.trim(), lerPeriodo(periodo));
  return { id: Number(r.lastInsertRowid) };
});
rota('PUT', '/api/turmas/:id', async (req, p) => {
  const { nome, periodo } = await lerJson(req);
  conferirNomeTurma(nome);
  if (!db.prepare('SELECT 1 FROM turmas WHERE id = ?').get(p.id)) throw Object.assign(new Error('Turma não encontrada'), { status: 404 });
  db.prepare('UPDATE turmas SET nome = ?, periodo = ? WHERE id = ?').run(nome.trim(), lerPeriodo(periodo), p.id);
  transmitirFila(); // painéis abertos mostram a turma nova na hora
  return { ok: true };
});
rota('DELETE', '/api/turmas/:id', (req, p) => {
  db.prepare('UPDATE alunos SET contraturno_turma_id = NULL, contraturno_dias = NULL, contraturno_entrada = NULL, contraturno_saida = NULL WHERE contraturno_turma_id = ?').run(p.id);
  db.prepare('DELETE FROM turmas WHERE id = ?').run(p.id); transmitirFila(); return { ok: true }; });

// --- Tolerâncias (aluno: entrega e retirada; funcionário: entrada e saída)
rota('GET', '/api/horarios', () => obterHorarios(), { perm: 'cadastros|historico' });
rota('PUT', '/api/horarios', async (req) => salvarHorarios(await lerJson(req)), { perm: 'cadastros' });

// --- Alunos
rota('GET', '/api/alunos', () => {
  const itens = itensAbertosPorAluno();
  return db.prepare(`SELECT a.*, t.nome AS turma, ct.nome AS contraturno_turma FROM alunos a LEFT JOIN turmas t ON t.id = a.turma_id
                      LEFT JOIN turmas ct ON ct.id = a.contraturno_turma_id
                      WHERE a.ativo = 1 ORDER BY a.nome`).all()
    .map((a) => ({ ...a, itens_abertos: itens.get(a.id) || 0 }));
});
const erro400 = (msg) => Object.assign(new Error(msg), { status: 400 });
/** Horários próprios (entrada/saída) vindos do formulário; undefined = manter os atuais. */
function lerHorariosPessoa(dados, atual = {}) {
  return {
    entrada: dados.horario_entrada === undefined ? (atual.horario_entrada ?? null) : lerHora(dados.horario_entrada, 'Horário de entrada'),
    saida: dados.horario_saida === undefined ? (atual.horario_saida ?? null) : lerHora(dados.horario_saida, 'Horário de saída'),
  };
}
/** CPF: aceita com ou sem pontuação, confere os dígitos verificadores e grava como 000.000.000-00. */
function lerCpf(valor, rotulo = 'CPF') {
  const d = String(valor ?? '').replace(/\D/g, '');
  if (!d) throw erro400(`${rotulo} obrigatório`);
  const dv = (n) => { let soma = 0; for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i); const r = (soma * 10) % 11; return r === 10 ? 0 : r; };
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d) || dv(9) !== Number(d[9]) || dv(10) !== Number(d[10])) throw erro400(`${rotulo} inválido`);
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}
/** Texto obrigatório: undefined = manter o atual (edição parcial pela API); vazio = erro. */
function exigir(valor, atual, rotulo) {
  const v = valor === undefined ? atual : valor;
  const t = String(v ?? '').trim();
  if (!t) throw erro400(`${rotulo} obrigatório`);
  return t;
}
/** Campos obrigatórios do aluno: nome, turma, horário de entrada e de saída. CPF é opcional (se informado: válido e único). */
function validarAluno(dados, atual = {}, id = null) {
  const nome = exigir(dados.nome, atual.nome, 'Nome');
  const cpfTxt = dados.cpf === undefined ? atual.cpf : dados.cpf;
  const cpf = String(cpfTxt ?? '').replace(/\D/g, '') ? lerCpf(cpfTxt, 'CPF do aluno') : null;
  const turmaId = Number(dados.turma_id === undefined ? atual.turma_id : dados.turma_id) || null;
  if (!turmaId) throw erro400('Turma obrigatória');
  if (!db.prepare('SELECT 1 FROM turmas WHERE id = ?').get(turmaId)) throw erro400('Turma inexistente');
  const hr = lerHorariosPessoa(dados, atual);
  if (!hr.entrada) throw erro400('Horário de entrada obrigatório');
  if (!hr.saida) throw erro400('Horário de saída obrigatório');
  if (hr.entrada >= hr.saida) throw erro400('O horário de entrada deve ser antes do horário de saída');
  const dup = cpf && db.prepare('SELECT nome FROM alunos WHERE cpf = ? AND id <> ?').get(cpf, id ?? 0);
  if (dup) throw erro400(`CPF já cadastrado para o aluno ${dup.nome}`);
  const resp = cpf && responsavelComCpf(cpf);
  if (resp) throw erro400(`Este CPF já é do responsável ${resp.nome}: aluno e responsável não podem ter o mesmo CPF`);
  return { nome, cpf, turmaId, hr, ct: lerContraturno(dados, atual, turmaId, hr) };
}
/** CPF comparado só pelos dígitos (cadastros antigos podem estar sem pontuação). */
const SO_DIGITOS = (col) => `replace(replace(replace(${col}, '.', ''), '-', ''), ' ', '')`;
const digitos = (cpf) => String(cpf ?? '').replace(/\D/g, '');
const responsavelComCpf = (cpf, excetoId = 0) => db.prepare(`SELECT nome FROM responsaveis WHERE tipo = 'responsavel' AND sync_status NOT IN ('remover', 'excluido') AND id <> ? AND ${SO_DIGITOS('documento')} = ?`).get(excetoId, digitos(cpf));
const alunoComCpf = (cpf) => db.prepare(`SELECT nome FROM alunos WHERE ${SO_DIGITOS('cpf')} = ?`).get(digitos(cpf));
/** Contraturno (opcional): turma diferente da principal + dias da semana; horários vazios = os normais / o da turma. */
function lerContraturno(dados, atual, turmaId, hr = {}) {
  const v = (k) => (dados[k] === undefined ? atual[k] : dados[k]);
  const id = Number(v('contraturno_turma_id')) || null;
  if (!id) return { id: null, dias: null, entrada: null, saida: null };
  if (id === turmaId) throw erro400('A turma do contraturno deve ser diferente da turma principal');
  if (!db.prepare('SELECT 1 FROM turmas WHERE id = ?').get(id)) throw erro400('Turma do contraturno inexistente');
  const dias = lerDias(v('contraturno_dias'));
  if (!dias) throw erro400('Marque os dias da semana do contraturno');
  const saida = lerHora(v('contraturno_saida'), 'Saída no contraturno');
  if (!saida) throw erro400('Informe o horário de saída nos dias de contraturno');
  const entrada = lerHora(v('contraturno_entrada'), 'Entrada no contraturno');
  if ((entrada || hr.entrada) && (entrada || hr.entrada) >= saida) {
    throw erro400(entrada ? 'No contraturno, a entrada deve ser antes da saída' : `A saída nos dias de contraturno deve ser depois da entrada do aluno (${hr.entrada})`);
  }
  return { id, dias, entrada, saida };
}
/** Vínculos pelo lado do aluno: quem pode retirá-lo (só responsáveis; funcionários não entram). */
/** Confere os responsáveis do vínculo (antes de gravar o aluno). null = não mexer nos vínculos. */
function validarResponsaveisDoAluno(responsaveis) {
  if (!Array.isArray(responsaveis)) return null;
  const ids = [...new Set(responsaveis.map(Number))].filter((n) => Number.isInteger(n) && n > 0);
  const validos = new Set(db.prepare("SELECT id FROM responsaveis WHERE tipo = 'responsavel' AND sync_status NOT IN ('remover', 'excluido')").all().map((r) => r.id));
  const invalidos = ids.filter((id) => !validos.has(id));
  if (invalidos.length) throw Object.assign(new Error(`Responsável inexistente: ${invalidos.join(', ')}`), { status: 400 });
  return ids;
}
function gravarResponsaveisDoAluno(alunoId, responsaveis) {
  const ids = validarResponsaveisDoAluno(responsaveis);
  if (!ids) return;
  db.prepare('DELETE FROM responsavel_aluno WHERE aluno_id = ?').run(alunoId);
  const ins = db.prepare('INSERT OR IGNORE INTO responsavel_aluno (responsavel_id, aluno_id) VALUES (?, ?)');
  for (const id of ids) ins.run(id, alunoId);
}
rota('POST', '/api/alunos', async (req) => {
  const dados = await lerJson(req);
  const { foto, responsaveis } = dados;
  const { nome, cpf, turmaId, hr, ct } = validarAluno(dados);
  validarResponsaveisDoAluno(responsaveis);
  const arq = foto ? salvarFoto(foto, 'aluno').nome : null;
  const r = db.prepare(`INSERT INTO alunos (nome, cpf, turma_id, foto, horario_entrada, horario_saida, contraturno_turma_id, contraturno_dias, contraturno_entrada, contraturno_saida)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(nome, cpf, turmaId, arq, hr.entrada, hr.saida, ct.id, ct.dias, ct.entrada, ct.saida);
  const id = Number(r.lastInsertRowid);
  gravarResponsaveisDoAluno(id, responsaveis);
  transmitirFila();
  return { id };
});
rota('PUT', '/api/alunos/:id', async (req, p) => {
  const dados = await lerJson(req);
  const { foto, responsaveis } = dados;
  const atual = db.prepare('SELECT nome, cpf, turma_id, foto, horario_entrada, horario_saida, contraturno_turma_id, contraturno_dias, contraturno_entrada, contraturno_saida FROM alunos WHERE id = ?').get(p.id);
  if (!atual) throw Object.assign(new Error('Aluno não encontrado'), { status: 404 });
  const { nome, cpf, turmaId, hr, ct } = validarAluno(dados, atual, Number(p.id));
  let arq = atual.foto;
  validarResponsaveisDoAluno(responsaveis);
  if (foto) { arq = salvarFoto(foto, 'aluno').nome; apagarFoto(atual.foto); }
  db.prepare(`UPDATE alunos SET nome = ?, cpf = ?, turma_id = ?, foto = ?, horario_entrada = ?, horario_saida = ?,
              contraturno_turma_id = ?, contraturno_dias = ?, contraturno_entrada = ?, contraturno_saida = ? WHERE id = ?`)
    .run(nome, cpf, turmaId, arq, hr.entrada, hr.saida, ct.id, ct.dias, ct.entrada, ct.saida, p.id);
  gravarResponsaveisDoAluno(Number(p.id), responsaveis);
  transmitirFila(); // painéis abertos mostram foto, turma e vínculos novos na hora
  return { ok: true };
});
rota('DELETE', '/api/alunos/:id', (req, p) => {
  const a = db.prepare('SELECT foto FROM alunos WHERE id = ?').get(p.id);
  apagarRecadosDoAluno(p.id);
  db.prepare('DELETE FROM alunos WHERE id = ?').run(p.id);
  apagarFoto(a?.foto);
  transmitirFila();
  return { ok: true };
});

// --- Pessoas cadastradas no leitor: responsáveis (entram na fila) e funcionários (só acesso)
const TIPOS_PESSOA = { responsaveis: 'responsavel', funcionarios: 'funcionario' };

/** Normaliza a lista de dispositivos com acesso: null = todos (inclusive futuros). */
function lerDispositivosPermitidos(valor) {
  if (valor === null || valor === undefined || valor === 'todos') return null;
  if (!Array.isArray(valor)) throw erro400('Lista de dispositivos inválida');
  const ids = [...new Set(valor.map(Number))].filter((n) => Number.isInteger(n) && n > 0);
  if (!ids.length) throw erro400('Selecione ao menos um dispositivo ou escolha "Todos os dispositivos"');
  const existentes = new Set(db.prepare('SELECT id FROM dispositivos').all().map((d) => d.id));
  const invalidos = ids.filter((id) => !existentes.has(id));
  if (invalidos.length) throw erro400(`Dispositivo inexistente: ${invalidos.join(', ')}`);
  return JSON.stringify(ids);
}

/** Confere os alunos do vínculo (antes de gravar o responsável). */
function validarAlunosDoVinculo(alunos) {
  if (!Array.isArray(alunos)) return;
  const existentes = new Set(db.prepare('SELECT id FROM alunos').all().map((a) => a.id));
  const invalidos = [...new Set(alunos.map(Number))].filter((id) => !existentes.has(id));
  if (invalidos.length) throw Object.assign(new Error(`Aluno inexistente: ${invalidos.join(', ')} (atualize a página e marque de novo)`), { status: 400 });
}
function gravarVinculos(id, alunos = []) {
  validarAlunosDoVinculo(alunos);
  db.prepare('DELETE FROM responsavel_aluno WHERE responsavel_id = ?').run(id);
  const ins = db.prepare('INSERT OR IGNORE INTO responsavel_aluno (responsavel_id, aluno_id) VALUES (?, ?)');
  for (const a of alunos) ins.run(id, Number(a));
}

const agendarSync = (id) => sincronizarEmTodos(id);
const agoraLocal = () => new Date().toLocaleString('sv-SE');

for (const [rotaBase, tipo] of Object.entries(TIPOS_PESSOA)) {
  const rotulo = tipo === 'responsavel' ? 'Responsável' : 'Funcionário';
  const prefixoFoto = tipo === 'responsavel' ? 'resp' : 'func';
  const obter = (id) => {
    const r = db.prepare("SELECT * FROM responsaveis WHERE id = ? AND tipo = ? AND sync_status <> 'excluido'").get(id, tipo);
    if (!r) throw Object.assign(new Error(`${rotulo} não encontrado`), { status: 404 });
    return r;
  };

  /** Obrigatórios — responsável: nome, parentesco, CPF (único), telefone; funcionário: nome, tipo (interno/prestador), cargo, documento, telefone e jornada. */
  const validarPessoa = (dados, atual = {}, id = null) => {
    const nome = exigir(dados.nome, atual.nome, 'Nome');
    const telefone = exigir(dados.telefone, atual.telefone, 'Telefone');
    if (tipo === 'responsavel') {
      const parentesco = exigir(dados.parentesco, atual.parentesco, 'Parentesco');
      const documento = lerCpf(dados.documento === undefined ? atual.documento : dados.documento, 'CPF do responsável');
      const dup = db.prepare("SELECT nome FROM responsaveis WHERE tipo = 'responsavel' AND sync_status NOT IN ('remover', 'excluido') AND documento = ? AND id <> ?").get(documento, id ?? 0);
      if (dup) throw erro400(`CPF já cadastrado para o responsável ${dup.nome}`);
      const al = alunoComCpf(documento);
      if (al) throw erro400(`Este CPF já é do aluno ${al.nome}: aluno e responsável não podem ter o mesmo CPF`);
      return { nome, telefone, parentesco, documento, cargo: atual.cargo ?? null, vinculo: null, hr: { entrada: atual.horario_entrada ?? null, saida: atual.horario_saida ?? null } };
    }
    const vinculo = dados.vinculo === undefined ? atual.vinculo : dados.vinculo;
    if (!Object.hasOwn(VINCULOS, vinculo ?? '')) throw erro400('Tipo do funcionário obrigatório (interno ou prestador de serviço)');
    const cargo = exigir(dados.cargo, atual.cargo, 'Cargo');
    if (cargo.length > 80) throw erro400('Cargo: até 80 caracteres');
    const documento = exigir(dados.documento, atual.documento, 'Documento');
    const hr = lerHorariosPessoa(dados, atual);
    if (!hr.entrada) throw erro400('Horário de entrada obrigatório');
    if (!hr.saida) throw erro400('Horário de saída obrigatório');
    return { nome, telefone, cargo, vinculo, documento, parentesco: atual.parentesco ?? null, hr };
  };

  rota('GET', `/api/${rotaBase}`, () => {
    const lista = db.prepare("SELECT * FROM responsaveis WHERE sync_status NOT IN ('remover', 'excluido') AND tipo = ? ORDER BY nome").all(tipo);
    const vinc = db.prepare('SELECT aluno_id FROM responsavel_aluno WHERE responsavel_id = ?');
    return lista.map((r) => ({ ...r, dispositivos: r.dispositivos ? JSON.parse(r.dispositivos) : null,
      ...(tipo === 'responsavel' ? { alunos: vinc.all(r.id).map((v) => v.aluno_id) } : {}) }));
  });

  rota('POST', `/api/${rotaBase}`, async (req) => {
    const dados = await lerJson(req);
    const { foto, alunos, ativo, dispositivos, consentimento } = dados;
    const { nome, documento, telefone, parentesco, cargo, vinculo, hr } = validarPessoa(dados);
    const consentimentoEm = consentimento ? agoraLocal() : null;
    const disp = lerDispositivosPermitidos(dispositivos);
    if (tipo === 'responsavel') validarAlunosDoVinculo(alunos);
    const f = foto ? salvarFoto(foto, prefixoFoto) : { nome: null }; // foto opcional: pode ser cadastrada depois
    const r = db.prepare('INSERT INTO responsaveis (nome, documento, telefone, parentesco, cargo, vinculo, foto, ativo, tipo, dispositivos, consentimento_em, horario_entrada, horario_saida) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(nome, documento, telefone, parentesco, cargo, vinculo, f.nome, ativo === false ? 0 : 1, tipo, disp, consentimentoEm, hr.entrada, hr.saida);
    const id = Number(r.lastInsertRowid);
    if (tipo === 'responsavel') { gravarVinculos(id, alunos); transmitirFila(); }
    agendarSync(id);
    return { id };
  });

  rota('PUT', `/api/${rotaBase}/:id`, async (req, p) => {
    const dados = await lerJson(req);
    const { foto, alunos, ativo, dispositivos, consentimento } = dados;
    const atual = obter(p.id);
    const { nome, documento, telefone, parentesco, cargo, vinculo, hr } = validarPessoa(dados, atual, Number(p.id));
    const consentimentoEm = consentimento === undefined ? atual.consentimento_em : consentimento ? (atual.consentimento_em || agoraLocal()) : null;
    const disp = dispositivos === undefined ? atual.dispositivos : lerDispositivosPermitidos(dispositivos);
    let arq = atual.foto;
    if (tipo === 'responsavel') validarAlunosDoVinculo(alunos);
    if (foto) { arq = salvarFoto(foto, prefixoFoto).nome; apagarFoto(atual.foto); }
    db.prepare("UPDATE responsaveis SET nome = ?, documento = ?, telefone = ?, parentesco = ?, cargo = ?, vinculo = ?, foto = ?, ativo = ?, dispositivos = ?, consentimento_em = ?, horario_entrada = ?, horario_saida = ?, sync_status = 'pendente' WHERE id = ?")
      .run(nome, documento, telefone, parentesco, cargo, vinculo, arq, ativo === false ? 0 : 1, disp, consentimentoEm, hr.entrada, hr.saida, p.id);
    if (tipo === 'responsavel' && alunos) gravarVinculos(Number(p.id), alunos);
    if (tipo === 'responsavel') transmitirFila(); // painéis abertos mostram os alunos vinculados na hora
    agendarSync(Number(p.id));
    return { ok: true };
  });

  // Ativar/inativar rápido (inativo continua no leitor com validade vencida: o leitor nega o acesso).
  rota('POST', `/api/${rotaBase}/:id/ativo`, async (req, p) => {
    obter(p.id);
    const { ativo } = await lerJson(req);
    db.prepare("UPDATE responsaveis SET ativo = ?, sync_status = 'pendente' WHERE id = ?").run(ativo ? 1 : 0, p.id);
    if (tipo === 'responsavel') transmitirFila();
    agendarSync(Number(p.id));
    return { ok: true };
  });

  rota('DELETE', `/api/${rotaBase}/:id`, (req, p) => {
    const r = obter(p.id);
    apagarFoto(r.foto);
    if (temDispositivoAtivo()) {
      // Marca para remoção; o registro só é apagado após remover de todos os dispositivos (funciona offline).
      db.prepare("UPDATE responsaveis SET sync_status = 'remover', foto = NULL WHERE id = ?").run(p.id);
      db.prepare('DELETE FROM responsavel_aluno WHERE responsavel_id = ?').run(p.id);
      agendarSync(Number(p.id));
    } else {
      arquivarPessoa(Number(p.id)); // guarda o nome para o histórico
    }
    return { ok: true };
  });

  rota('POST', `/api/${rotaBase}/:id/sincronizar`, async (req, p) => {
    obter(p.id);
    await sincronizarAgora(Number(p.id));
    return { ok: true };
  });
}

// --- Eventos / status
rota('GET', '/api/eventos', (req) => consultarAcessos(lerFiltros(req.url)));
rota('GET', '/api/atrasos', (req) => consultarAtrasos(lerFiltros(req.url)), { perm: 'historico' });
rota('GET', '/api/frequencia', (req) => consultarFrequencia(lerFiltros(req.url)), { perm: 'historico' });
rota('GET', '/api/relatorio/:tipo', (req, p, res) => {
  const tipo = p.tipo.replace(/\.xlsx$/, '');
  const { nome, buffer } = exportarXlsx(tipo, lerFiltros(req.url), obterIdentidade().nomeEscola, textoPolitica());
  res.writeHead(200, {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${nome}"`,
    'Content-Length': buffer.length,
  });
  res.end(buffer);
  return undefined;
});
rota('GET', '/api/status', () => ({ leitor: statusLeitor(), paineis: totalPaineis(),
  pendentes: db.prepare("SELECT COUNT(*) AS n FROM responsaveis WHERE sync_status IN ('pendente','erro','remover')").get().n }), { perm: null });
rota('POST', '/api/leitor/:id/:acao', async (req, p) => acaoDispositivo(p.id, p.acao));
// Saúde do leitor (diagnóstico), câmera ao vivo (snapshot, não é gravado) e reset de fábrica (só o licenciador)
rota('GET', '/api/dispositivos/:id/saude', (req, p) => saudeDispositivo(p.id), { perm: 'leitor|dispositivos' });
rota('GET', '/api/leitor/:id/camera', async (req, p, res) => {
  const buf = await fotoAoVivo(p.id);
  res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': buf.length, 'Cache-Control': 'no-store' });
  res.end(buf);
  return undefined;
});
rota('POST', '/api/dispositivos/:id/reset-fabrica', async (req, p) => resetFabrica(p.id, await lerJson(req), req.usuario), { perm: `${PERM_LICENCIADOR}|${PERM_SUPORTE}` }); // licenciador ou usuário de acesso total

// --- Dispositivos e licenças (escola)
rota('GET', '/api/modelos', () => MODELOS_HOMOLOGADOS, { perm: 'dispositivos' });
// A escola não vê vencimentos nem datas das licenças; só o licenciador.
const ehLicenciador = (req) => !!req.usuario?.permissoes?.includes(PERM_LICENCIADOR);
const resumoPara = (req) => { const r = resumoLicencas(); if (ehLicenciador(req)) return r; const { proximoVencimento, vencidas, revogadas, ...resto } = r; return resto; };
rota('GET', '/api/dispositivos', (req) => ({
  dispositivos: ehLicenciador(req) ? listarDispositivos() : listarDispositivos().map((d) => ({ ...d, licenca: d.licenca ? { id: d.licenca.id, valida: d.licenca.valida } : null })),
  licencas: resumoPara(req),
}), { perm: null });
rota('POST', '/api/dispositivos', async (req) => criarDispositivo(await lerJson(req)), { perm: 'dispositivos' });
rota('PUT', '/api/dispositivos/:id', async (req, p) => atualizarDispositivo(Number(p.id), await lerJson(req)), { perm: 'dispositivos' });
rota('DELETE', '/api/dispositivos/:id', (req, p) => { excluirDispositivo(Number(p.id)); return { ok: true }; }, { perm: 'dispositivos' });
rota('POST', '/api/dispositivos/testar', async (req) => testarConexao(await lerJson(req)), { perm: 'dispositivos' });
rota('POST', '/api/dispositivos/:id/renovar', (req, p) => renovarLicenca(Number(p.id)), { perm: 'dispositivos' });
rota('GET', '/api/licencas', (req) => ({
  instalacao: codigoInstalacao(),
  resumo: resumoPara(req),
  licencas: listarLicencas().map((l) => {
    if (ehLicenciador(req)) { const { token, ...r } = l; return r; }
    const r = ocultarDatas(l); return { ...r, situacao: ['vencida', 'revogada'].includes(r.situacao) ? 'inativa' : r.situacao };
  }),
}), { perm: 'dispositivos' });
rota('POST', '/api/licencas', async (req) => {
  const l = inserirToken((await lerJson(req)).token); transmitir('leitor', statusLeitor());
  return ehLicenciador(req) ? l : ocultarDatas(l);
}, { perm: 'dispositivos' });
rota('DELETE', '/api/licencas/:id', (req, p) => { removerLicenca(p.id); return { ok: true }; }, { perm: 'dispositivos' });

// --- Atualização por pacote assinado pelo fornecedor (.sipre)
rota('GET', '/api/atualizacao', () => estadoAtualizacao(), { perm: 'diagnostico' });
rota('POST', '/api/atualizacao', async (req) => receberAtualizacao(await lerCorpo(req, 300 * 1024 * 1024)), { perm: 'diagnostico' });

// --- Diagnóstico: mapa de funcionalidades, verificação do ambiente e testes automatizados
rota('GET', '/api/diagnostico', () => {
  const ultimo = ultimoResultado();
  return { funcionalidades: coberturaFuncionalidades(ultimo?.testes || []), ultimo, emExecucao: testesEmExecucao() };
}, { perm: 'diagnostico' });
rota('POST', '/api/diagnostico/verificar', () => verificarSistema(), { perm: 'diagnostico' });
rota('POST', '/api/diagnostico/testes', async () => {
  const r = await executarTestes();
  return { ...r, funcionalidades: coberturaFuncionalidades(r.testes) };
}, { perm: 'diagnostico' });
// Tabela de rotas e permissões (usada para garantir que o licenciador alcança todas)
rota('GET', '/api/diagnostico/rotas', () => rotas.map((r) => ({ metodo: r.metodo, rota: r.padrao, publica: r.publica, permissao: r.perm || null })), { perm: 'diagnostico' });

// --- Retenção de dados (LGPD): leitura para quem vê o histórico; alteração para quem administra backup
rota('GET', '/api/retencao', () => obterRetencao(), { perm: 'historico|backup' });
rota('PUT', '/api/retencao', async (req) => salvarRetencao(await lerJson(req)), { perm: 'backup' });

// --- Backup (escola: configurar e gerar; licenciador: importar)
rota('GET', '/api/backup', () => ({ config: obterConfigBackup(), backups: listarBackups() }), { perm: 'backup' });
rota('PUT', '/api/backup', async (req) => salvarConfigBackup(await lerJson(req)), { perm: 'backup' });
rota('POST', '/api/backup/agora', () => fazerBackup({ motivo: 'manual' }), { perm: 'backup' });
rota('POST', '/api/backup/verificar-pasta', async (req) => verificarPasta((await lerJson(req)).pasta), { perm: 'backup' });
rota('GET', '/api/backup/pastas', (req) => listarPastas(new URL(req.url, 'http://x').searchParams.get('caminho') || ''), { perm: 'backup' });
rota('GET', '/api/backup/baixar/:arquivo', (req, p, res) => {
  const caminho = caminhoBackup(decodeURIComponent(p.arquivo));
  const buf = readFileSync(caminho);
  res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${basename(caminho)}"`, 'Content-Length': buf.length });
  res.end(buf);
  return undefined;
}, { perm: 'backup' });

/** Importação: arquivo enviado (corpo binário) ou um backup da pasta configurada; senha no cabeçalho X-Senha-Backup (base64). */
async function rotaImportar(req) {
  const senha = Buffer.from(String(req.headers['x-senha-backup'] || ''), 'base64').toString('utf8');
  const arquivo = new URL(req.url, 'http://x').searchParams.get('arquivo');
  const buf = arquivo ? readFileSync(caminhoBackup(arquivo)) : await lerCorpo(req, 1024 * 1024 * 1024);
  const ocultos = capturarAcessosOcultos();
  const r = await importarBackup(buf, senha, { aoRestaurar: () => sanearAcessosImportados(ocultos) });
  migrarHorariosParaOCadastro({ forcar: true }); // backup de versão anterior: horários da turma/período vão para o cadastro do aluno
  garantirLicenciador();
  iniciarTodos();
  transmitirFila();
  return r;
}
rota('POST', '/api/licenciador/importar', rotaImportar, { perm: PERM_LICENCIADOR });
rota('GET', '/api/licenciador/backups', () => ({ pasta: obterConfigBackup().pasta, backups: listarBackups() }), { perm: PERM_LICENCIADOR });

// --- Licenciador (acesso oculto)
// Gerar tokens: só o licenciador (PERM_GERAR_TOKENS ficou como legado; nenhum perfil o recebe mais).
const PERM_TOKENS = `${PERM_LICENCIADOR}|${PERM_GERAR_TOKENS}`;
rota('POST', '/api/licenciador/tokens', async (req) => gerarTokens(await lerJson(req), req.usuario), { perm: PERM_TOKENS });
rota('GET', '/api/licenciador/tokens', (req) => listarTokensGerados(req.usuario), { perm: PERM_TOKENS });
// Cadastro de geradores de tokens: só o licenciador
rota('GET', '/api/licenciador/geradores', () => listarGeradores(), { perm: PERM_LICENCIADOR });
rota('POST', '/api/licenciador/geradores', async (req) => salvarGerador(null, await lerJson(req)), { perm: PERM_LICENCIADOR });
rota('PUT', '/api/licenciador/geradores/:id', async (req, p) => salvarGerador(Number(p.id), await lerJson(req)), { perm: PERM_LICENCIADOR });
rota('DELETE', '/api/licenciador/geradores/:id', (req, p) => { excluirGerador(Number(p.id)); return { ok: true }; }, { perm: PERM_LICENCIADOR });
// --- E-mail (SMTP / Brevo): configurado pelo licenciador
rota('GET', '/api/licenciador/smtp', () => obterConfigSmtp(), { perm: PERM_LICENCIADOR });
rota('PUT', '/api/licenciador/smtp', async (req) => salvarConfigSmtp(await lerJson(req)), { perm: PERM_LICENCIADOR });
rota('POST', '/api/licenciador/smtp/testar', async (req) => {
  const { para } = await lerJson(req);
  if (!emailValido(para)) throw Object.assign(new Error('Informe um e-mail de destino válido'), { status: 400 });
  await enviarEmail({ para, assunto: 'Teste de e-mail · Retirada Escolar',
    texto: 'Este é um e-mail de teste enviado pelo licenciador. Se você recebeu, o SMTP está funcionando.',
    html: '<p style="font-family:-apple-system,Segoe UI,Arial,sans-serif">Este é um e-mail de teste enviado pelo licenciador.<br>Se você recebeu, o <b>SMTP está funcionando</b>.</p>' });
  return { ok: true };
}, { perm: PERM_LICENCIADOR });

// --- Redefinir o banco de dados (só o licenciador; senha + frase de confirmação; backup antes)
rota('GET', '/api/licenciador/redefinir', () => ({ ...resumoRedefinicao(), frase: FRASE_CONFIRMACAO }), { perm: PERM_LICENCIADOR });
rota('POST', '/api/licenciador/redefinir', async (req) => {
  const r = await redefinirBanco(await lerJson(req), req.usuario);
  transmitirFila(); transmitir('leitor', statusLeitor());
  return r;
}, { perm: PERM_LICENCIADOR });
rota('POST', '/api/licenciador/smtp/manter-ativa', async () => { await enviarManterAtiva({ forcar: true }); return obterConfigSmtp(); }, { perm: PERM_LICENCIADOR });

// --- Esqueceu a senha? (rotas públicas)
rota('GET', '/api/senha/disponivel', () => ({ disponivel: recuperacaoDisponivel() }), { publica: true });
rota('POST', '/api/senha/esqueci', async (req) => solicitarRedefinicao((await lerJson(req)).identificador, req.socket.remoteAddress), { publica: true });
rota('POST', '/api/senha/conferir', async (req) => conferirToken((await lerJson(req)).token), { publica: true });
rota('POST', '/api/senha/redefinir', async (req) => { const { token, nova } = await lerJson(req); return redefinirSenha(token, nova); }, { publica: true });

rota('GET', '/api/licenciador/info', () => ({ podeGerar: podeGerarTokens(), tipo: tipoLicenciamento(), instalacao: codigoInstalacao() }), { perm: PERM_LICENCIADOR });
rota('GET', '/api/licenciador/licencas', () => ({ resumo: resumoLicencas(), instalacao: codigoInstalacao(), licencas: listarLicencas().map(({ token, ...l }) => l), revogadas: listarRevogados() }), { perm: PERM_LICENCIADOR });
rota('POST', '/api/licenciador/revogar', async (req) => {
  const r = revogarToken(await lerJson(req));
  aplicarLicencas(); transmitir('leitor', statusLeitor());
  return r;
}, { perm: PERM_LICENCIADOR });
rota('DELETE', '/api/licenciador/revogar/:id', (req, p) => {
  reativarToken(p.id); aplicarLicencas(); transmitir('leitor', statusLeitor());
  return { ok: true };
}, { perm: PERM_LICENCIADOR });

// --- Teste manual do painel (simula reconhecimento)
rota('POST', '/api/simular/:id', (req, p) => {
  if (!db.prepare("SELECT 1 FROM responsaveis WHERE id = ? AND tipo = 'responsavel' AND sync_status NOT IN ('remover', 'excluido')").get(p.id)) throw Object.assign(new Error('Responsável não encontrado'), { status: 404 });
  return processarAcesso({ utc: Math.floor(Date.now() / 1000), userId: p.id, liberado: true, metodo: 15, erro: 0, origem: 'simulador' });
});

// --- Painel / fila de retirada (exige login: painel.ver para ver, painel.entregar para confirmar)
rota('GET', '/api/painel/config', () => config.painel);
rota('GET', '/api/painel/stream', (req, params, res) => {
  conectarPainel(req, res);
  res.write(`event: leitor\ndata: ${JSON.stringify(statusLeitor())}\n\n`);
  res.write(`event: fila\ndata: ${JSON.stringify(listarFila())}\n\n`);
  return undefined;
});
rota('GET', '/api/fila', () => listarFila());
// Modo demonstração (showroom): liga/desliga no admin; no painel, limpa as passagens de teste
rota('GET', '/api/demonstracao', () => ({ ativo: demonstracaoAtiva() }), { perm: 'diagnostico' });
rota('PUT', '/api/demonstracao', async (req) => { const r = definirDemonstracao((await lerJson(req)).ativo, req.usuario); transmitirFila(); return r; }, { perm: 'diagnostico' });
rota('GET', '/api/fila/demonstracao', (req) => pessoasDaDemonstracao({ anteriores: new URL(req.url, 'http://x').searchParams.get('anteriores') === '1' }), { perm: 'painel.entregar' });
rota('POST', '/api/fila/demonstracao/limpar', async (req) => {
  const d = await lerJson(req);
  const r = limparDemonstracao({ pessoa: d.pessoa, anteriores: d.anteriores === true }, req.usuario);
  transmitirFila();
  return r;
}, { perm: 'painel.entregar' });
rota('POST', '/api/fila/:id/entregar', async (req, p) => {
  const { observacao } = await lerJson(req);
  if (!marcarEntregue(Number(p.id), observacao, req.usuario)) throw Object.assign(new Error('Item não encontrado'), { status: 404 });
  return { ok: true };
});
rota('POST', '/api/fila/:id/desfazer', (req, p) => { desfazerEntrega(Number(p.id), req.usuario); return { ok: true }; });
rota('POST', '/api/fila/:id/observacao', async (req, p) => {
  const { observacao, conferir } = await lerJson(req);
  salvarObservacao(Number(p.id), observacao, conferir);
  return { ok: true };
});
rota('POST', '/api/fila/negados/:id/ciente', (req, p) => { const r = darCiencia(Number(p.id), req.usuario); transmitirFila(); return r; });
rota('POST', '/api/fila/:id/movimento', async (req, p) => corrigirMovimento(Number(p.id), (await lerJson(req)).movimento, req.usuario));

// --- Recados pelo painel (portaria: permissão painel.entregar)
const cardOu404 = (id) => {
  const f = cardAguardando(id);
  if (!f) throw Object.assign(new Error('Este card não está mais na fila'), { status: 404 });
  return f;
};
/** Item para devolver registrado no card (alunos: os do card; padrão todos os que ainda não saíram). */
rota('POST', '/api/fila/:id/recados', async (req, p) => {
  const f = cardOu404(p.id);
  const d = await lerJson(req);
  const doCard = new Set(f.criancas.map((c) => c.id));
  const alunos = Array.isArray(d.alunos) && d.alunos.length ? d.alunos.map(Number) : f.criancas.filter((c) => !c.retirado).map((c) => c.id);
  if (alunos.some((a) => !doCard.has(a))) throw Object.assign(new Error('Aluno não pertence a este responsável'), { status: 400 });
  const ids = criarRecados({ ...d, alunos, tipo: d.tipo || 'item', origem: 'portaria', filaId: f.id, usuario: req.usuario });
  transmitirFila();
  return { ids };
});
rota('POST', '/api/fila/:id/recados/:rid/resolver', async (req, p) => {
  const f = cardOu404(p.id);
  const r = obterRecado(p.rid);
  if (!f.criancas.some((c) => c.id === r.aluno_id)) throw Object.assign(new Error('Recado de outro aluno'), { status: 400 });
  if (f.movimento === 'entrega') throw Object.assign(new Error('Recados são conferidos na saída. Se o responsável veio buscar o aluno, use "Trocar para retirada" no card.'), { status: 409 });
  const d = await lerJson(req);
  const out = resolverRecado(r.id, { acao: d.acao, motivo: d.motivo, filaId: f.id, usuario: req.usuario });
  transmitirFila();
  return out;
});
/** Desfaz um engano: só itens registrados nesta mesma passagem e ainda em aberto. */
rota('DELETE', '/api/fila/:id/recados/:rid', (req, p) => {
  const r = obterRecado(p.rid);
  if (r.fila_origem_id !== Number(p.id)) throw Object.assign(new Error('Só é possível remover o que foi registrado neste card'), { status: 403 });
  if (!cardAguardando(Number(p.id))) throw Object.assign(new Error('A entrega já foi confirmada: o item fica registrado. Para corrigir, use Admin → Recados.'), { status: 409 });
  excluirRecado(r.id);
  transmitirFila();
  return { ok: true };
});

// --- Recados: aba do admin (permissão "recados")
rota('GET', '/api/recados', (req) => {
  const q = new URL(req.url, 'http://x').searchParams;
  return consultarRecados({ inicio: q.get('inicio'), fim: q.get('fim'), situacao: q.get('situacao'), tipo: q.get('tipo'), categoria: q.get('categoria'), busca: q.get('busca') });
}, { perm: 'recados' });
rota('POST', '/api/recados', async (req) => {
  const ids = criarRecados({ ...(await lerJson(req)), origem: 'admin', filaId: null, usuario: req.usuario });
  transmitirFila();
  return { ids };
}, { perm: 'recados' });
rota('PUT', '/api/recados/:id', async (req, p) => { const r = editarRecado(p.id, await lerJson(req)); transmitirFila(); return r; }, { perm: 'recados' });
rota('DELETE', '/api/recados/:id', (req, p) => { excluirRecado(p.id); transmitirFila(); return { ok: true }; }, { perm: 'recados' });
rota('POST', '/api/recados/:id/resolver', async (req, p) => {
  const d = await lerJson(req);
  const r = resolverRecado(p.id, { acao: d.acao, motivo: d.motivo, usuario: req.usuario });
  transmitirFila();
  return r;
}, { perm: 'recados' });
rota('GET', '/api/recados/exportar.xlsx', (req, p, res) => {
  const q = new URL(req.url, 'http://x').searchParams;
  const filtros = { inicio: q.get('inicio'), fim: q.get('fim'), situacao: q.get('situacao'), tipo: q.get('tipo'), categoria: q.get('categoria'), busca: q.get('busca') };
  const { nome, buffer } = exportarRecadosXlsx(filtros, obterIdentidade().nomeEscola, textoPolitica());
  res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${nome}"`, 'Content-Length': buffer.length });
  res.end(buffer);
  return undefined;
}, { perm: 'recados' });

// --- Sessão
rota('POST', '/api/login', async (req, p, res) => {
  const { login: lg, senha } = await lerJson(req);
  const { token, maxAge } = login(lg, senha, String(req.socket.remoteAddress || ''));
  res.setHeader('Set-Cookie', cookieSessao(token, maxAge, !!req.socket.encrypted));
  return { ok: true };
}, { publica: true });
rota('POST', '/api/logout', (req, p, res) => {
  logout(req);
  res.setHeader('Set-Cookie', cookieSessao('', 0, !!req.socket.encrypted));
  return { ok: true };
}, { publica: true });
rota('GET', '/api/eu', (req) => req.usuario, { perm: null });
rota('POST', '/api/eu/senha', async (req) => {
  const { atual, nova } = await lerJson(req);
  trocarMinhaSenha(req.usuario.id, atual, nova, tokenDaRequisicao(req));
  return { ok: true };
}, { perm: null });

// --- Usuários e perfis de acesso
rota('GET', '/api/permissoes', () => PERMISSOES);
rota('GET', '/api/usuarios', () => listarUsuarios());
rota('POST', '/api/usuarios', async (req) => salvarUsuario(null, await lerJson(req)));
rota('PUT', '/api/usuarios/:id', async (req, p) => {
  const dados = await lerJson(req);
  if (Number(p.id) === req.usuario?.id && dados.ativo === false) throw Object.assign(new Error('Você não pode desativar o seu próprio usuário (peça a outro administrador)'), { status: 400 });
  return salvarUsuario(Number(p.id), dados);
});
rota('DELETE', '/api/usuarios/:id', (req, p) => { excluirUsuario(Number(p.id), req.usuario); return { ok: true }; });
rota('GET', '/api/perfis', () => listarPerfis());
rota('POST', '/api/perfis', async (req) => salvarPerfil(null, await lerJson(req)));
rota('PUT', '/api/perfis/:id', async (req, p) => salvarPerfil(Number(p.id), await lerJson(req)));
rota('DELETE', '/api/perfis/:id', (req, p) => { excluirPerfil(Number(p.id)); return { ok: true }; });

// --- Identidade visual
rota('GET', '/api/identidade', () => obterIdentidade(), { publica: true });
rota('PUT', '/api/identidade', async (req) => {
  const i = salvarIdentidade(await lerJson(req));
  transmitir('identidade', i); // painéis abertos recarregam a marca na hora
  return i;
});

// --- Histórico de retiradas (admin)
rota('GET', '/api/retiradas', (req) => consultarRetiradas(lerFiltros(req.url)));
rota('GET', '/api/historico/opcoes', () => opcoesHistorico(), { perm: 'historico' });

// ---------------- Receptor push (Servidor de Envio de Eventos) ----------------
function extrairJsonPush(buf, contentType = '') {
  const texto = buf.toString('utf8');
  if (/json/i.test(contentType) && texto.trim().startsWith('{')) return JSON.parse(texto);
  for (const parte of texto.split('--myboundary')) {
    const i = parte.indexOf('{'), j = parte.lastIndexOf('}');
    if (i >= 0 && j > i) { try { return JSON.parse(parte.slice(i, j + 1)); } catch {} }
  }
  return null;
}

// Origem permitida para eventos push: a própria máquina (simulador) ou o IP de um dispositivo cadastrado.
const IPS_LOCAIS = new Set(['127.0.0.1', '::1']);
const cacheDns = new Map(); // nome -> { ips, ate }
async function ipsDoHost(host) {
  const c = cacheDns.get(host);
  if (c && c.ate > Date.now()) return c.ips;
  let ips = [];
  try { ips = (await dnsLookup(host, { all: true })).map((r) => r.address.replace(/^::ffff:/, '')); } catch {}
  cacheDns.set(host, { ips, ate: Date.now() + 5 * 60_000 });
  return ips;
}
async function origemPushPermitida(req) {
  const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (IPS_LOCAIS.has(ip)) return true;
  const enderecos = db.prepare('SELECT ip FROM dispositivos WHERE ativo = 1').all().map((d) => String(d.ip).trim());
  if (enderecos.includes(ip)) return true;
  for (const host of enderecos.filter((e) => !isIP(e))) if ((await ipsDoHost(host)).includes(ip)) return true;
  return false;
}

async function receberPush(req, res) {
  if (!(await origemPushPermitida(req))) {
    console.warn('[push] origem não autorizada:', req.socket.remoteAddress);
    req.resume();
    return enviar(res, 403, 'origem não autorizada', 'text/plain');
  }
  try {
    const corpo = extrairJsonPush(await lerCorpo(req, 5 * 1024 * 1024), req.headers['content-type']);
    for (const item of corpo?.Events || []) if (item.Code === 'AccessControl') processarAcesso(dePush(item));
  } catch (e) {
    console.warn('[push] evento inválido:', e.message);
  }
  enviar(res, 200, 'OK', 'text/plain'); // 200 confirma a entrega; senão o leitor retransmite
}

// ---------------- Servidor ----------------
// Cabeçalhos de segurança em todas as respostas. A CSP proíbe script inline e de outras origens:
// todo JavaScript está em /js/*.js (nenhum handler on*= nem <script> no HTML), então uma falha de
// escape não vira código executável. style-src aceita 'unsafe-inline' por causa dos atributos style=.
process.on('unhandledRejection', (e) => console.error('[erro não tratado]', e?.stack || e));

export const CABECALHOS_SEGURANCA = {
  'Content-Security-Policy': [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "media-src 'self' blob:", "connect-src 'self'", "font-src 'self'", "object-src 'none'", "base-uri 'self'",
    "form-action 'self'", "frame-ancestors 'self'", // 'self': o painel abre dentro do admin; sites de fora não
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=()',
};

// Identifica a versão em execução. Painel e admin abertos comparam com a que carregaram e recarregam
// sozinhos depois de uma atualização (senão seguiriam com o JavaScript antigo na memória do navegador).
const ID_BUILD = (() => { const b = buildAtual(); return `${b.versao}|${b.build || 'inicio-' + new Date().toISOString()}`; })();

async function tratarRequisicao(req, res) {
  for (const [k, v] of Object.entries(CABECALHOS_SEGURANCA)) res.setHeader(k, v);
  res.setHeader('X-Build', ID_BUILD);
  let caminho = req.url;
  try {
    const url = new URL(req.url, 'http://localhost');
    try { caminho = decodeURIComponent(url.pathname); } catch { return enviar(res, 400, { erro: 'endereço inválido' }); }
    if (caminho.includes('\0')) return enviar(res, 400, { erro: 'endereço inválido' });

    if (req.method === 'POST' && caminho === config.leitor.caminhoPush) return receberPush(req, res);

    if (caminho.startsWith('/api/')) {
      for (const r of rotas) {
        const m = r.metodo === req.method && r.re.exec(caminho);
        if (!m) continue;
        if (!r.publica) {
          req.usuario = usuarioDaRequisicao(req);
          if (!req.usuario) return naoAutenticado(res);
          // Senha inicial ou redefinida: só pode consultar a si mesmo, trocar a senha ou sair.
          if (req.usuario.trocarSenha && !['/api/eu', '/api/eu/senha'].includes(caminho)) {
            return enviar(res, 403, { erro: 'Troque sua senha para continuar', codigo: 'trocar_senha' });
          }
          // Gerador de tokens: além das rotas de tokens, só pode consultar a si mesmo, trocar a senha e sair.
          if (!r.perm && ehSoGerador(req.usuario) && !LIVRES_GERADOR.has(caminho)) return semPermissao(res, PERM_LICENCIADOR);
          if (!temPermissao(req.usuario, r.perm)) return semPermissao(res, r.perm);
        }
        const params = Object.fromEntries(r.chaves.map((k, i) => [k, m[i + 1]]));
        const out = await r.fn(req, params, res);
        if (out !== undefined) enviar(res, 200, out);
        return;
      }
      return enviar(res, 404, { erro: 'rota não encontrada' });
    }

    // Fotos de alunos/responsáveis só para usuários logados (dados pessoais de menores).
    if (caminho.startsWith('/fotos/') || caminho.startsWith('/eventos-fotos/')) {
      if (!usuarioDaRequisicao(req)) return enviar(res, 401, { erro: 'login necessário' });
      const dir = caminho.startsWith('/fotos/') ? DIR_FOTOS : DIR_EVENTOS;
      return servirArquivo(res, join(dir, basename(caminho)), true);
    }
    if (caminho === '/identidade.css') {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(cssIdentidade());
    }
    if (caminho.startsWith('/marca/')) {
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'"); // SVG enviado não executa script
      return servirArquivo(res, join(DIR_MARCA, basename(caminho)), true);
    }
    if (caminho === '/') { res.writeHead(302, { Location: '/painel.html' }); return res.end(); }
    if (caminho === '/admin') return servirArquivo(res, join(PUBLIC, 'admin.html'));
    if (caminho === '/sw.js') return servirArquivo(res, join(PUBLIC, 'js', 'sw.js'));
    if (caminho === '/manifest.webmanifest') return enviar(res, 200, JSON.stringify(manifestoApp()), 'application/manifest+json; charset=utf-8');
    if (caminho === '/licenciador') return servirArquivo(res, join(PUBLIC, 'licenciador.html'));
    if (caminho === '/redefinir-senha') return servirArquivo(res, join(PUBLIC, 'redefinir-senha.html'));
    const alvo = normalize(join(PUBLIC, caminho));
    if (alvo !== PUBLIC && !alvo.startsWith(PUBLIC + sep)) return enviar(res, 403, { erro: 'proibido' }); // só dentro de public/ (não "public-x")
    return servirArquivo(res, alvo);
  } catch (e) {
    console.error('[http]', req.method, caminho, e.status ? e.message : (e.stack || e.message));
    // Erros previstos (com status) têm mensagem para o usuário; os inesperados não expõem detalhes internos.
    if (!res.headersSent) enviar(res, e.status || 500, { erro: e.status ? e.message : 'Erro interno do servidor. Tente novamente.' });
  }
}

const servidor = createServer(tratarRequisicao);

servidor.listen(config.servidor.porta, config.servidor.host, () => {
  const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log(`\n  Painel:  http://localhost:${config.servidor.porta}/painel.html`);
  console.log(`  Admin:   http://localhost:${config.servidor.porta}/admin`);
  for (const ip of ips) console.log(`  Rede:    http://${ip}:${config.servidor.porta}/painel.html`);
  const s = statusDispositivos();
  console.log(`  Dispositivos: ${s.total} cadastrado(s), ${s.ativos} ativo(s) com licença\n`);
});

// HTTPS na rede local (opcional): necessário para usar a câmera do navegador em outros computadores.
// Certificado gerado por: npm run https:configurar
if (config.https?.pfx) {
  const caminhoPfx = join(RAIZ, config.https.pfx);
  if (existsSync(caminhoPfx)) {
    try {
      const seguro = createServerHttps({ pfx: readFileSync(caminhoPfx), passphrase: config.https.senha || '' }, tratarRequisicao);
      const porta = config.https.porta || 3443;
      seguro.listen(porta, config.servidor.host, () => {
        config.https.ativo = true;
        const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
        console.log(`  HTTPS:   https://localhost:${porta}/admin` + ips.map((ip) => `\n  HTTPS:   https://${ip}:${porta}/admin`).join('') + '\n');
      });
      seguro.on('error', (e) => { config.https.ativo = false; config.https.erro = e.message; console.warn('[https] não foi possível iniciar:', e.message); });
    } catch (e) {
      console.warn('[https] certificado inválido:', e.message);
    }
  } else {
    console.warn(`[https] certificado não encontrado em ${caminhoPfx} (execute npm run https:configurar)`);
  }
}
