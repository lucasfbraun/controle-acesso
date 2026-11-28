import { createServer } from 'node:http';
import { readFileSync, existsSync, writeFileSync, unlinkSync, statSync } from 'node:fs';
import { join, extname, normalize, basename } from 'node:path';
import { networkInterfaces } from 'node:os';
import { config, RAIZ, DIR_FOTOS, DIR_EVENTOS } from './config.js';
import { db } from './db.js';
import { LeitorIntelbras } from './intelbras.js';
import { conectarPainel, processarAcesso, deStreamAttach, dePush, transmitir, totalPaineis, montarRetirada,
  listarFila, marcarEntregue, desfazerEntrega, salvarObservacao } from './eventos.js';
import { sincronizarResponsavel, sincronizarPendentes, recuperarEventos } from './sincronizacao.js';
import { obterIdentidade, salvarIdentidade, cssIdentidade, DIR_MARCA } from './identidade.js';

const PUBLIC = join(RAIZ, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.json': 'application/json', '.ico': 'image/x-icon' };

// ---------------- Leitor ----------------
const leitor = config.leitor.habilitado ? new LeitorIntelbras(config.leitor) : null;
const estadoLeitor = { conectado: false, erro: null, info: null, hora: null };

function statusLeitor() {
  return { habilitado: !!leitor, modo: config.leitor.modoEventos, ip: config.leitor.ip, ...estadoLeitor,
    ultimoContato: leitor?.ultimoContato ?? null };
}

if (leitor) {
  // Ao (re)conectar: lê info, acerta relógio e envia cadastros pendentes.
  async function aoConectar() {
    console.log('[leitor] conectado');
    try { estadoLeitor.info = await leitor.info(); } catch {}
    try { estadoLeitor.hora = await leitor.sincronizarHora(); if (estadoLeitor.hora.ajustado) console.log('[leitor] relógio ajustado', estadoLeitor.hora); } catch (e) { console.warn('[leitor] falha ao ajustar hora:', e.message); }
    sincronizarPendentes(leitor);
  }

  function marcarConexao(ok, erro) {
    if (ok) estadoLeitor.erro = null; else estadoLeitor.erro = erro;
    if (ok === estadoLeitor.conectado) return;
    estadoLeitor.conectado = ok;
    if (ok) aoConectar(); else console.warn('[leitor] desconectado:', erro);
    transmitir('leitor', statusLeitor());
  }

  // Fonte principal de eventos: consulta dos registros gravados no leitor.
  // (O firmware 2025-06-18 não envia AccessControl pelo stream attach.)
  let falhas = 0;
  setInterval(async () => {
    try {
      const r = await recuperarEventos(leitor);
      falhas = 0;
      leitor.ultimoContato = new Date();
      marcarConexao(true);
      if (r.novos) console.log(`[leitor] ${r.novos} acesso(s) novo(s)`);
    } catch (e) {
      if (++falhas >= 3) marcarConexao(false, e.message);
    }
  }, config.leitor.intervaloConsultaMs);

  // Stream attach mantido como canal complementar (outros firmwares enviam AccessControl por ele).
  leitor.on('evento', (ev) => {
    if (ev.code === 'AccessControl') processarAcesso(deStreamAttach(ev));
  });
  if (config.leitor.modoEventos === 'attach') leitor.iniciarStream();
  setInterval(() => estadoLeitor.conectado && sincronizarPendentes(leitor), 60_000);
}

// ---------------- Utilidades HTTP ----------------
function enviar(res, status, corpo, tipo = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': tipo });
  res.end(typeof corpo === 'string' || Buffer.isBuffer(corpo) ? corpo : JSON.stringify(corpo));
}

function lerCorpo(req, limite = 10 * 1024 * 1024) {
  return new Promise((ok, falha) => {
    const partes = []; let tam = 0;
    req.on('data', (c) => { tam += c.length; if (tam > limite) { falha(new Error('Corpo muito grande')); req.destroy(); } else partes.push(c); });
    req.on('end', () => ok(Buffer.concat(partes)));
    req.on('error', falha);
  });
}

async function lerJson(req) {
  const b = await lerCorpo(req);
  return b.length ? JSON.parse(b.toString('utf8')) : {};
}

function autorizado(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ')) return false;
  const [, senha] = Buffer.from(h.slice(6), 'base64').toString().split(':');
  return senha === config.admin.senha;
}

function pedirLogin(res, req) {
  // Requisições da tela de admin (fetch) não recebem WWW-Authenticate para evitar o pop-up nativo do navegador.
  const h = { 'Content-Type': 'application/json; charset=utf-8' };
  if (!req?.headers['x-admin']) h['WWW-Authenticate'] = 'Basic realm="Administracao Escola"';
  res.writeHead(401, h);
  res.end(JSON.stringify({ erro: 'Senha de administração inválida' }));
}

function servirArquivo(res, caminho, cache = false) {
  if (!existsSync(caminho) || !statSync(caminho).isFile()) return enviar(res, 404, { erro: 'não encontrado' });
  res.writeHead(200, { 'Content-Type': MIME[extname(caminho).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': cache ? 'public, max-age=86400' : 'no-cache' });
  res.end(readFileSync(caminho));
}

/** Salva uma foto recebida como data URL (JPEG/PNG). Retorna o nome do arquivo. */
function salvarFoto(dataUrl, prefixo) {
  const m = /^data:image\/(jpeg|png);base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw new Error('Foto inválida (esperado data URL JPEG/PNG)');
  const buf = Buffer.from(m[2], 'base64');
  const nome = `${prefixo}-${Date.now()}.${m[1] === 'png' ? 'png' : 'jpg'}`;
  writeFileSync(join(DIR_FOTOS, nome), buf);
  return { nome, tamanho: buf.length };
}

function apagarFoto(nome) {
  if (nome) try { unlinkSync(join(DIR_FOTOS, basename(nome))); } catch {}
}

// ---------------- Rotas da API ----------------
const rotas = [];
const rota = (metodo, padrao, fn, { publica = false } = {}) => {
  const chaves = [];
  const re = new RegExp('^' + padrao.replace(/:(\w+)/g, (_, k) => { chaves.push(k); return '([^/]+)'; }) + '$');
  rotas.push({ metodo, re, chaves, fn, publica });
};

// --- Turmas
rota('GET', '/api/turmas', () => db.prepare(`SELECT t.*, (SELECT COUNT(*) FROM alunos a WHERE a.turma_id = t.id AND a.ativo = 1) AS total_alunos
                                             FROM turmas t ORDER BY t.nome`).all());
rota('POST', '/api/turmas', async (req) => {
  const { nome, periodo } = await lerJson(req);
  if (!nome?.trim()) throw Object.assign(new Error('Nome obrigatório'), { status: 400 });
  const r = db.prepare('INSERT INTO turmas (nome, periodo) VALUES (?, ?)').run(nome.trim(), periodo || null);
  return { id: Number(r.lastInsertRowid) };
});
rota('PUT', '/api/turmas/:id', async (req, p) => {
  const { nome, periodo } = await lerJson(req);
  db.prepare('UPDATE turmas SET nome = ?, periodo = ? WHERE id = ?').run(nome, periodo || null, p.id);
  return { ok: true };
});
rota('DELETE', '/api/turmas/:id', (req, p) => { db.prepare('DELETE FROM turmas WHERE id = ?').run(p.id); return { ok: true }; });

// --- Alunos
rota('GET', '/api/alunos', () => db.prepare(`SELECT a.*, t.nome AS turma FROM alunos a LEFT JOIN turmas t ON t.id = a.turma_id
                                             WHERE a.ativo = 1 ORDER BY a.nome`).all());
rota('POST', '/api/alunos', async (req) => {
  const { nome, turma_id, foto } = await lerJson(req);
  if (!nome?.trim()) throw Object.assign(new Error('Nome obrigatório'), { status: 400 });
  const arq = foto ? salvarFoto(foto, 'aluno').nome : null;
  const r = db.prepare('INSERT INTO alunos (nome, turma_id, foto) VALUES (?, ?, ?)').run(nome.trim(), turma_id || null, arq);
  return { id: Number(r.lastInsertRowid) };
});
rota('PUT', '/api/alunos/:id', async (req, p) => {
  const { nome, turma_id, foto } = await lerJson(req);
  const atual = db.prepare('SELECT foto FROM alunos WHERE id = ?').get(p.id);
  if (!atual) throw Object.assign(new Error('Aluno não encontrado'), { status: 404 });
  let arq = atual.foto;
  if (foto) { arq = salvarFoto(foto, 'aluno').nome; apagarFoto(atual.foto); }
  db.prepare('UPDATE alunos SET nome = ?, turma_id = ?, foto = ? WHERE id = ?').run(nome, turma_id || null, arq, p.id);
  return { ok: true };
});
rota('DELETE', '/api/alunos/:id', (req, p) => {
  const a = db.prepare('SELECT foto FROM alunos WHERE id = ?').get(p.id);
  db.prepare('DELETE FROM alunos WHERE id = ?').run(p.id);
  apagarFoto(a?.foto);
  return { ok: true };
});

// --- Responsáveis
rota('GET', '/api/responsaveis', () => {
  const lista = db.prepare("SELECT * FROM responsaveis WHERE sync_status <> 'remover' ORDER BY nome").all();
  const vinc = db.prepare('SELECT aluno_id FROM responsavel_aluno WHERE responsavel_id = ?');
  return lista.map((r) => ({ ...r, alunos: vinc.all(r.id).map((v) => v.aluno_id) }));
});

function gravarVinculos(id, alunos = []) {
  db.prepare('DELETE FROM responsavel_aluno WHERE responsavel_id = ?').run(id);
  const ins = db.prepare('INSERT OR IGNORE INTO responsavel_aluno (responsavel_id, aluno_id) VALUES (?, ?)');
  for (const a of alunos) ins.run(id, Number(a));
}

function agendarSync(id) {
  if (leitor) sincronizarResponsavel(leitor, id).catch((e) => console.warn(`[sync] responsável ${id}:`, e.message));
}

rota('POST', '/api/responsaveis', async (req) => {
  const { nome, documento, telefone, parentesco, foto, alunos } = await lerJson(req);
  if (!nome?.trim()) throw Object.assign(new Error('Nome obrigatório'), { status: 400 });
  if (!foto) throw Object.assign(new Error('Foto do responsável é obrigatória (usada no reconhecimento facial)'), { status: 400 });
  const f = salvarFoto(foto, 'resp');
  if (f.tamanho > 100 * 1024) { apagarFoto(f.nome); throw Object.assign(new Error('Foto acima de 100KB (limite do leitor)'), { status: 400 }); }
  const r = db.prepare('INSERT INTO responsaveis (nome, documento, telefone, parentesco, foto) VALUES (?, ?, ?, ?, ?)')
    .run(nome.trim(), documento || null, telefone || null, parentesco || null, f.nome);
  const id = Number(r.lastInsertRowid);
  gravarVinculos(id, alunos);
  agendarSync(id);
  return { id };
});
rota('PUT', '/api/responsaveis/:id', async (req, p) => {
  const { nome, documento, telefone, parentesco, foto, alunos, ativo } = await lerJson(req);
  const atual = db.prepare('SELECT * FROM responsaveis WHERE id = ?').get(p.id);
  if (!atual) throw Object.assign(new Error('Responsável não encontrado'), { status: 404 });
  let arq = atual.foto;
  if (foto) {
    const f = salvarFoto(foto, 'resp');
    if (f.tamanho > 100 * 1024) { apagarFoto(f.nome); throw Object.assign(new Error('Foto acima de 100KB (limite do leitor)'), { status: 400 }); }
    arq = f.nome; apagarFoto(atual.foto);
  }
  db.prepare("UPDATE responsaveis SET nome = ?, documento = ?, telefone = ?, parentesco = ?, foto = ?, ativo = ?, sync_status = 'pendente' WHERE id = ?")
    .run(nome, documento || null, telefone || null, parentesco || null, arq, ativo === false ? 0 : 1, p.id);
  if (alunos) gravarVinculos(Number(p.id), alunos);
  agendarSync(Number(p.id));
  return { ok: true };
});
rota('DELETE', '/api/responsaveis/:id', (req, p) => {
  const r = db.prepare('SELECT foto FROM responsaveis WHERE id = ?').get(p.id);
  if (!r) return { ok: true };
  apagarFoto(r.foto);
  if (leitor) {
    // Marca para remoção; o registro só é apagado após remover do leitor (funciona offline).
    db.prepare("UPDATE responsaveis SET sync_status = 'remover', foto = NULL WHERE id = ?").run(p.id);
    db.prepare('DELETE FROM responsavel_aluno WHERE responsavel_id = ?').run(p.id);
    agendarSync(Number(p.id));
  } else {
    db.prepare('DELETE FROM responsaveis WHERE id = ?').run(p.id);
  }
  return { ok: true };
});
rota('POST', '/api/responsaveis/:id/sincronizar', async (req, p) => {
  if (!leitor) throw Object.assign(new Error('Leitor desabilitado na configuração'), { status: 400 });
  await sincronizarResponsavel(leitor, Number(p.id));
  return { ok: true };
});

// --- Eventos / status
rota('GET', '/api/eventos', (req) => {
  const limite = Math.min(Number(new URL(req.url, 'http://x').searchParams.get('limite')) || 100, 1000);
  return db.prepare(`SELECT e.*, r.nome AS responsavel FROM eventos e LEFT JOIN responsaveis r ON r.id = e.responsavel_id
                     ORDER BY e.id DESC LIMIT ?`).all(limite);
});
rota('GET', '/api/status', () => ({ leitor: statusLeitor(), paineis: totalPaineis(),
  pendentes: db.prepare("SELECT COUNT(*) AS n FROM responsaveis WHERE sync_status IN ('pendente','erro','remover')").get().n }), { publica: true });
rota('POST', '/api/leitor/recuperar', async () => {
  if (!leitor) throw Object.assign(new Error('Leitor desabilitado'), { status: 400 });
  return recuperarEventos(leitor);
});
rota('POST', '/api/leitor/hora', async () => {
  if (!leitor) throw Object.assign(new Error('Leitor desabilitado'), { status: 400 });
  return leitor.sincronizarHora(0);
});

// --- Teste manual do painel (simula reconhecimento)
rota('POST', '/api/simular/:id', (req, p) => {
  if (!montarRetirada(Number(p.id))) throw Object.assign(new Error('Responsável não encontrado'), { status: 404 });
  return processarAcesso({ utc: Math.floor(Date.now() / 1000), userId: p.id, liberado: true, metodo: 15, erro: 0, origem: 'simulador' });
});

// --- Painel / fila de retirada (rotas abertas na rede local: o painel da TV não tem login)
rota('GET', '/api/painel/config', () => config.painel, { publica: true });
rota('GET', '/api/painel/stream', (req, params, res) => {
  conectarPainel(req, res);
  res.write(`event: leitor\ndata: ${JSON.stringify(statusLeitor())}\n\n`);
  res.write(`event: fila\ndata: ${JSON.stringify(listarFila())}\n\n`);
  return undefined;
}, { publica: true });
rota('GET', '/api/fila', () => listarFila(), { publica: true });
rota('POST', '/api/fila/:id/entregar', async (req, p) => {
  const { observacao } = await lerJson(req);
  if (!marcarEntregue(Number(p.id), observacao)) throw Object.assign(new Error('Item não encontrado'), { status: 404 });
  return { ok: true };
}, { publica: true });
rota('POST', '/api/fila/:id/desfazer', (req, p) => { desfazerEntrega(Number(p.id)); return { ok: true }; }, { publica: true });
rota('POST', '/api/fila/:id/observacao', async (req, p) => {
  const { observacao } = await lerJson(req);
  salvarObservacao(Number(p.id), observacao);
  return { ok: true };
}, { publica: true });

// --- Identidade visual
rota('GET', '/api/identidade', () => obterIdentidade(), { publica: true });
rota('PUT', '/api/identidade', async (req) => {
  const i = salvarIdentidade(await lerJson(req));
  transmitir('identidade', i); // painéis abertos recarregam a marca na hora
  return i;
});

// --- Histórico de retiradas (admin)
rota('GET', '/api/retiradas', (req) => {
  const data = new URL(req.url, 'http://x').searchParams.get('data') || new Date().toLocaleDateString('sv-SE');
  return db.prepare(`SELECT f.*, r.nome AS responsavel, r.parentesco,
                       (SELECT group_concat(a.nome, ', ') FROM responsavel_aluno ra JOIN alunos a ON a.id = ra.aluno_id WHERE ra.responsavel_id = f.responsavel_id) AS alunos
                       FROM fila_retirada f JOIN responsaveis r ON r.id = f.responsavel_id
                      WHERE date(f.chegada) = ? ORDER BY f.chegada DESC`).all(data);
});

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

async function receberPush(req, res) {
  try {
    const corpo = extrairJsonPush(await lerCorpo(req, 20 * 1024 * 1024), req.headers['content-type']);
    for (const item of corpo?.Events || []) if (item.Code === 'AccessControl') processarAcesso(dePush(item));
  } catch (e) {
    console.warn('[push] evento inválido:', e.message);
  }
  enviar(res, 200, 'OK', 'text/plain'); // 200 confirma a entrega; senão o leitor retransmite
}

// ---------------- Servidor ----------------
const servidor = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const caminho = decodeURIComponent(url.pathname);

  try {
    if (req.method === 'POST' && caminho === config.leitor.caminhoPush) return receberPush(req, res);

    if (caminho.startsWith('/api/')) {
      for (const r of rotas) {
        const m = r.metodo === req.method && r.re.exec(caminho);
        if (!m) continue;
        if (!r.publica && !autorizado(req)) return pedirLogin(res, req);
        const params = Object.fromEntries(r.chaves.map((k, i) => [k, m[i + 1]]));
        const out = await r.fn(req, params, res);
        if (out !== undefined) enviar(res, 200, out);
        return;
      }
      return enviar(res, 404, { erro: 'rota não encontrada' });
    }

    if (caminho.startsWith('/fotos/')) return servirArquivo(res, join(DIR_FOTOS, basename(caminho)), true);
    if (caminho === '/identidade.css') {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(cssIdentidade());
    }
    if (caminho.startsWith('/marca/')) {
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'"); // SVG enviado não executa script
      return servirArquivo(res, join(DIR_MARCA, basename(caminho)), true);
    }
    if (caminho.startsWith('/eventos-fotos/')) return servirArquivo(res, join(DIR_EVENTOS, basename(caminho)), true);
    if (caminho === '/') { res.writeHead(302, { Location: '/painel.html' }); return res.end(); }
    if (caminho === '/admin') return servirArquivo(res, join(PUBLIC, 'admin.html'));
    const alvo = normalize(join(PUBLIC, caminho));
    if (!alvo.startsWith(PUBLIC)) return enviar(res, 403, { erro: 'proibido' });
    return servirArquivo(res, alvo);
  } catch (e) {
    console.error('[http]', req.method, caminho, e.message);
    if (!res.headersSent) enviar(res, e.status || 500, { erro: e.message });
  }
});

servidor.listen(config.servidor.porta, config.servidor.host, () => {
  const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log(`\n  Painel:  http://localhost:${config.servidor.porta}/painel.html`);
  console.log(`  Admin:   http://localhost:${config.servidor.porta}/admin`);
  for (const ip of ips) console.log(`  Rede:    http://${ip}:${config.servidor.porta}/painel.html`);
  console.log(`  Leitor:  ${leitor ? `${config.leitor.ip} (modo ${config.leitor.modoEventos})` : 'desabilitado'}\n`);
});
