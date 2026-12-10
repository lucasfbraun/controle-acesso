// Cliente HTTP com autenticação Digest (RFC 2617), usada por todos os equipamentos Intelbras.
import { createHash, randomBytes } from 'node:crypto';

const md5 = (s) => createHash('md5').update(s).digest('hex');

export function parseDesafio(header) {
  const out = {};
  const re = /(\w+)=("([^"]*)"|[^,\s]+)/g;
  let m;
  while ((m = re.exec(header.replace(/^Digest\s+/i, '')))) out[m[1]] = m[3] ?? m[2];
  return out;
}

export function montarAuthorization({ usuario, senha, metodo, uri, desafio, nc = 1 }) {
  const { realm, nonce, qop, opaque, algorithm } = desafio;
  const ha1 = md5(`${usuario}:${realm}:${senha}`);
  const ha2 = md5(`${metodo}:${uri}`);
  const ncHex = nc.toString(16).padStart(8, '0');
  const cnonce = randomBytes(8).toString('hex');
  const usaQop = qop && qop.split(',').map((s) => s.trim()).includes('auth');
  const response = usaQop
    ? md5(`${ha1}:${nonce}:${ncHex}:${cnonce}:auth:${ha2}`)
    : md5(`${ha1}:${nonce}:${ha2}`);
  let h = `Digest username="${usuario}", realm="${realm}", nonce="${nonce}", uri="${uri}", response="${response}"`;
  if (opaque) h += `, opaque="${opaque}"`;
  if (algorithm) h += `, algorithm=${algorithm}`;
  if (usaQop) h += `, qop=auth, nc=${ncHex}, cnonce="${cnonce}"`;
  return h;
}

/**
 * fetch com Digest: faz a requisição, e se receber 401 responde ao desafio.
 * Retorna o Response do fetch (o body pode ser lido como stream).
 */
/** Erro de rede/endereço → mensagem em português (mantém name/code para quem trata cancelamento). */
export function erroDeRede(e) {
  if (e?.status) return e;
  const code = e?.cause?.code || e?.cause?.errors?.[0]?.code || e?.code || '';
  let msg;
  if (e?.name === 'TimeoutError' || /TIMEOUT|ETIMEDOUT/.test(code)) msg = 'O leitor não respondeu a tempo. Confira se está ligado, o endereço IP e o cabo de rede.';
  else if (e?.name === 'AbortError') return e; // cancelado de propósito
  else if (code === 'ECONNREFUSED') msg = 'O leitor recusou a conexão. Confira a porta e se o equipamento terminou de ligar.';
  else if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') msg = 'Leitor fora da rede: o endereço IP não foi encontrado nesta rede.';
  else if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') msg = 'Endereço do leitor não encontrado. Confira o IP.';
  else if (code === 'ECONNRESET' || code === 'UND_ERR_SOCKET') msg = 'A conexão com o leitor caiu. Tente de novo.';
  else if (e?.code === 'ERR_INVALID_URL' || /Invalid URL/i.test(e?.message || '')) msg = 'Endereço do leitor inválido. Confira o IP.';
  else if (/fetch failed/i.test(e?.message || '')) msg = 'Não foi possível falar com o leitor. Confira se está ligado e na mesma rede.';
  else return e;
  return Object.assign(new Error(msg), { status: 400, code, name: e?.name === 'TimeoutError' ? 'TimeoutError' : 'Error', cause: e });
}

export async function digestFetch(url, opcoes = {}) {
  try { return await digestFetchBruto(url, opcoes); } catch (e) { throw erroDeRede(e); }
}

async function digestFetchBruto(url, { usuario, senha, method = 'GET', headers = {}, body, signal, timeoutMs = 15000 } = {}) {
  const u = new URL(url);
  const uri = u.pathname + u.search;
  const sinal = signal ?? (timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined);

  const primeira = await fetch(url, { method, headers, body, signal: sinal });
  if (primeira.status !== 401) return primeira;

  const www = primeira.headers.get('www-authenticate') || '';
  await primeira.arrayBuffer().catch(() => {});
  if (!/^Digest/i.test(www)) return primeira;

  const desafio = parseDesafio(www);
  const authorization = montarAuthorization({ usuario, senha, metodo: method, uri, desafio });
  return fetch(url, { method, headers: { ...headers, Authorization: authorization }, body, signal: sinal });
}
