// Criptografia do licenciamento e das atualizações (sem banco, sem efeitos colaterais).
//
// Assinatura Ed25519 (chave pública): a ESCOLA guarda só a chave pública, que confere tokens e pacotes
// mas não consegue gerá-los. A chave PRIVADA fica só com o fornecedor (config.json → licenca.chavePrivada
// na máquina dele). Formato das chaves no config: "ed25519:<32 bytes em base64url>".
//
// Tokens:
//   CA2-<payload base64url>.<assinatura Ed25519 base64url>   (atual)
//   CA1-<payload>.<HMAC-SHA256 truncado>                     (legado: só confere se houver licenca.segredo)
// Payload: { i: id, v: vencimento, e: emissão, c?: cliente, m?: código da instalação, s?: série do leitor }
import { createHmac, createHash, createPublicKey, createPrivateKey, generateKeyPairSync, sign, verify, timingSafeEqual, randomBytes } from 'node:crypto';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { platform } from 'node:os';

const b64 = (buf) => Buffer.from(buf).toString('base64url');
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const PREFIXO_CHAVE = 'ed25519:';

// ---------------- Chaves ----------------
const bruto = (texto, nome) => {
  const s = String(texto || '').trim();
  if (!s.startsWith(PREFIXO_CHAVE)) throw erro(`${nome} inválida (esperado "${PREFIXO_CHAVE}...")`);
  const buf = Buffer.from(s.slice(PREFIXO_CHAVE.length), 'base64url');
  if (buf.length !== 32) throw erro(`${nome} inválida (tamanho)`);
  return buf;
};
export const ehChavePublica = (s) => { try { bruto(s, 'Chave'); return true; } catch { return false; } };

export function chavePublica(texto) {
  return createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: b64(bruto(texto, 'Chave pública')) }, format: 'jwk' });
}
export function chavePrivada(texto) {
  const d = bruto(texto, 'Chave privada');
  const x = createPublicKey(createPrivateKey({ key: { kty: 'OKP', crv: 'Ed25519', d: b64(d), x: b64(Buffer.alloc(32)) }, format: 'jwk' })).export({ format: 'jwk' }).x;
  return createPrivateKey({ key: { kty: 'OKP', crv: 'Ed25519', d: b64(d), x }, format: 'jwk' });
}
/** Novo par de chaves no formato do config.json. */
export function gerarParDeChaves() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const jwk = privateKey.export({ format: 'jwk' });
  return { chavePublica: PREFIXO_CHAVE + publicKey.export({ format: 'jwk' }).x, chavePrivada: PREFIXO_CHAVE + jwk.d };
}
/** Chave pública correspondente a uma privada. */
export const publicaDaPrivada = (priv) => PREFIXO_CHAVE + createPublicKey(chavePrivada(priv)).export({ format: 'jwk' }).x;

export const assinar = (dados, priv) => sign(null, Buffer.from(dados), chavePrivada(priv));
export const conferir = (dados, assinatura, pub) => { try { return verify(null, Buffer.from(dados), chavePublica(pub), Buffer.from(assinatura)); } catch { return false; } };

// ---------------- Código da instalação ----------------
// Derivado do identificador da máquina (Linux: /etc/machine-id; Windows: MachineGuid). Clonar o banco ou a
// pasta para outro computador muda o código, e tokens emitidos para esta instalação deixam de valer lá.
let _id = null;
export function idInstalacao(dirDados) {
  if (process.env.SIPRE_ID_INSTALACAO) return normalizarInstalacao(process.env.SIPRE_ID_INSTALACAO);
  if (_id) return _id;
  let base = null;
  try {
    if (platform() === 'linux') base = readFileSync('/etc/machine-id', 'utf8').trim() || null;
    else if (platform() === 'win32') {
      const s = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
      base = /MachineGuid\s+REG_SZ\s+(\S+)/i.exec(s)?.[1] || null;
    }
  } catch {}
  if (!base && dirDados) { // reserva: identificador aleatório guardado nos dados
    const arq = join(dirDados, 'instalacao-id');
    try { if (existsSync(arq)) base = readFileSync(arq, 'utf8').trim(); else { mkdirSync(dirDados, { recursive: true }); base = randomBytes(16).toString('hex'); writeFileSync(arq, base); } } catch {}
  }
  const h = createHash('sha256').update('sipre-instalacao:' + (base || 'desconhecida')).digest('hex').slice(0, 16).toUpperCase();
  _id = h.match(/.{4}/g).join('-');
  return _id;
}
export function normalizarInstalacao(s) {
  const t = String(s || '').toUpperCase().replace(/[^0-9A-F]/g, '');
  if (t.length !== 16) throw erro('Código da instalação inválido (16 caracteres, ex.: 1A2B-3C4D-5E6F-7A8B)');
  return t.match(/.{4}/g).join('-');
}
export function normalizarSerie(s) {
  const t = String(s || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z0-9._-]{4,40}$/.test(t)) throw erro('Número de série do leitor inválido');
  return t;
}

// ---------------- Tokens ----------------
/** Gera um token CA2 assinado com a chave privada. */
export function criarToken(payload, priv) {
  const corpo = `CA2-${b64(JSON.stringify(payload))}`;
  return `${corpo}.${b64(assinar(corpo, priv))}`;
}
/** Token legado CA1 (HMAC). Só para instalações antigas sem chave pública. */
export function criarTokenLegado(payload, segredo) {
  const corpo = `CA1-${b64(JSON.stringify(payload))}`;
  return `${corpo}.${b64(createHmac('sha256', segredo).update(corpo).digest().subarray(0, 18))}`;
}

/** Confere a assinatura e devolve o conteúdo do token. chaves: { publica, segredo } */
export function abrirToken(token, { publica, segredo } = {}) {
  const t = String(token || '').trim().replace(/\s+/g, '');
  const m = /^(CA([12])-[A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(t);
  if (!m) throw erro('Token em formato inválido');
  const [, corpo, versao, sig] = m;
  const recebido = Buffer.from(sig, 'base64url');
  if (versao === '2') {
    if (!publica) throw erro('Licenciamento não configurado nesta instalação (chave pública ausente).', 503);
    if (!conferir(corpo, recebido, publica)) throw erro('Token inválido (assinatura não confere)');
  } else {
    if (!segredo) throw erro('Token de formato antigo (CA1) não é aceito nesta instalação. Peça um token novo ao fornecedor.');
    const esperado = createHmac('sha256', segredo).update(corpo).digest().subarray(0, 18);
    if (recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) throw erro('Token inválido (assinatura não confere)');
  }
  let p;
  try { p = JSON.parse(Buffer.from(corpo.slice(4), 'base64url').toString('utf8')); } catch { throw erro('Token corrompido'); }
  if (!p.i || !/^\d{4}-\d{2}-\d{2}$/.test(p.v || '')) throw erro('Token corrompido');
  return { id: p.i, vencimento: p.v, emitido: p.e, cliente: p.c || null, instalacao: p.m || null, serie: p.s || null, token: t };
}
