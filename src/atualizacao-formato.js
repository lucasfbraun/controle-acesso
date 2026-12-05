// Formato do pacote de atualização assinado (.sipre). Sem efeitos colaterais: usado pelo gerador (fornecedor),
// pelo servidor (confere antes de aceitar) e pelo aplicador que roda como root (confere de novo).
//
//   "SIPREUPD1\n" | uint32 BE tamanho do cabeçalho | cabeçalho JSON | conteúdo
//   cabeçalho: { formato: 1, versao, build, sha256 (do conteúdo), tamanho, assinatura }
//   conteúdo:  gzip(JSON { arquivos: { "src/x.js": base64, ... } })
//   assinatura: Ed25519 de "SIPRE-ATUALIZACAO\n<versao>\n<build>\n<sha256>" com a chave privada do fornecedor.
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { assinar, conferir } from './licenca-cripto.js';

const MAGICO = Buffer.from('SIPREUPD1\n');
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const mensagem = (h) => `SIPRE-ATUALIZACAO\n${h.versao}\n${h.build}\n${h.sha256}`;

/** Pastas e arquivos que uma atualização pode trocar. data/, config.json e node/ nunca. */
export const ENTRADAS = ['src', 'public', 'tools', 'docs', 'linux', 'package.json', 'config.example.json', 'README.md', 'BUILD'];
export function caminhoPermitido(c) {
  if (typeof c !== 'string' || !c || c.length > 300 || c.includes('\\') || c.startsWith('/') || /(^|\/)\.\.?(\/|$)/.test(c)) return false;
  const [topo, ...resto] = c.split('/');
  if (!ENTRADAS.includes(topo)) return false;
  return resto.length ? ['src', 'public', 'tools', 'docs', 'linux'].includes(topo) && resto.every((p) => /^[A-Za-z0-9._ -]+$/.test(p)) : !['src', 'public', 'tools', 'docs', 'linux'].includes(topo);
}

/** Monta o pacote. arquivos: Map/objeto caminho → Buffer. */
export function montarPacote({ versao, build, arquivos }, chavePrivada) {
  const lista = arquivos instanceof Map ? [...arquivos] : Object.entries(arquivos);
  const obj = {};
  for (const [c, buf] of lista) {
    if (!caminhoPermitido(c)) throw erro(`Caminho não permitido no pacote: ${c}`);
    obj[c] = Buffer.from(buf).toString('base64');
  }
  const conteudo = gzipSync(Buffer.from(JSON.stringify({ arquivos: obj })), { level: 9 });
  const h = { formato: 1, versao: String(versao), build: String(build), sha256: createHash('sha256').update(conteudo).digest('hex'), tamanho: conteudo.length };
  h.assinatura = assinar(mensagem(h), chavePrivada).toString('base64url');
  const cab = Buffer.from(JSON.stringify(h));
  const tam = Buffer.alloc(4); tam.writeUInt32BE(cab.length);
  return Buffer.concat([MAGICO, tam, cab, conteudo]);
}

/** Lê só o cabeçalho e confere a assinatura (sem descompactar). */
export function conferirPacote(buf, chavePublica) {
  if (!chavePublica) throw erro('Chave pública ausente: esta instalação não consegue conferir atualizações', 503);
  if (!Buffer.isBuffer(buf) || buf.length < MAGICO.length + 4 || !buf.subarray(0, MAGICO.length).equals(MAGICO)) throw erro('Arquivo não é um pacote de atualização do SIPRE');
  const n = buf.readUInt32BE(MAGICO.length);
  if (n > 64 * 1024 || MAGICO.length + 4 + n > buf.length) throw erro('Pacote corrompido');
  let h;
  try { h = JSON.parse(buf.subarray(MAGICO.length + 4, MAGICO.length + 4 + n).toString('utf8')); } catch { throw erro('Pacote corrompido'); }
  const conteudo = buf.subarray(MAGICO.length + 4 + n);
  if (h.formato !== 1 || !h.versao || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(h.build || '')) throw erro('Pacote com cabeçalho inválido');
  if (conteudo.length !== h.tamanho || createHash('sha256').update(conteudo).digest('hex') !== h.sha256) throw erro('Pacote corrompido (conteúdo não confere)');
  if (!conferir(mensagem(h), Buffer.from(String(h.assinatura || ''), 'base64url'), chavePublica)) throw erro('Assinatura do pacote não confere: ele não foi gerado pelo fornecedor ou foi alterado');
  return { versao: h.versao, build: h.build, conteudo };
}

/** Confere e devolve { versao, build, arquivos: Map caminho → Buffer }. */
export function abrirPacote(buf, chavePublica) {
  const { versao, build, conteudo } = conferirPacote(buf, chavePublica);
  let dados;
  try { dados = JSON.parse(gunzipSync(conteudo, { maxOutputLength: 512 * 1024 * 1024 }).toString('utf8')); } catch { throw erro('Pacote corrompido (não descompacta)'); }
  const arquivos = new Map();
  for (const [c, b] of Object.entries(dados.arquivos || {})) {
    if (!caminhoPermitido(c)) throw erro(`Caminho não permitido no pacote: ${c}`);
    arquivos.set(c, Buffer.from(b, 'base64'));
  }
  if (!arquivos.has('src/server.js') || !arquivos.has('package.json')) throw erro('Pacote incompleto (faltam arquivos essenciais)');
  return { versao, build, arquivos };
}

/** Build instalado (arquivo BUILD na raiz: { versao, build }). Sem arquivo = desenvolvimento. */
export function lerBuild(texto) {
  try { const b = JSON.parse(texto); return { versao: b.versao || null, build: b.build || null }; } catch { return { versao: null, build: null }; }
}
