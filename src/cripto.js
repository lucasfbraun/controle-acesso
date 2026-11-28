// Cifra de dados sensíveis guardados no banco (ex.: senhas dos leitores, necessárias em texto para o Digest).
// AES-256-GCM com chave da instalação em config.json → cripto.chave (gerada automaticamente se faltar).
// Atenção: a chave fica fora do banco. Ao importar um backup em outra instalação, as senhas dos
// leitores precisam ser informadas de novo (a aplicação avisa).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { config, RAIZ } from './config.js';

const PREFIXO = 'enc1:';

function obterChave() {
  if (config.cripto?.chave) return Buffer.from(config.cripto.chave, 'base64');
  const chave = randomBytes(32).toString('base64');
  const caminho = process.env.CONFIG || join(RAIZ, 'config.json');
  try {
    const cfg = existsSync(caminho) ? JSON.parse(readFileSync(caminho, 'utf8')) : {};
    cfg.cripto = { chave };
    writeFileSync(caminho, JSON.stringify(cfg, null, 2) + '\n');
    console.log('[cripto] chave de cifra de dados gerada em config.json (cripto.chave).');
  } catch (e) {
    console.warn('[cripto] não foi possível gravar a chave em config.json:', e.message);
  }
  config.cripto = { chave };
  return Buffer.from(chave, 'base64');
}
const CHAVE = obterChave();

export const estaCifrado = (v) => typeof v === 'string' && v.startsWith(PREFIXO);

export function cifrar(texto) {
  if (texto == null || estaCifrado(texto)) return texto;
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', CHAVE, iv);
  const dados = Buffer.concat([c.update(String(texto), 'utf8'), c.final()]);
  return PREFIXO + Buffer.concat([iv, c.getAuthTag(), dados]).toString('base64');
}

/** Decifra; valores antigos em texto puro são devolvidos como estão. */
export function decifrar(valor) {
  if (!estaCifrado(valor)) return valor;
  const buf = Buffer.from(valor.slice(PREFIXO.length), 'base64');
  try {
    const d = createDecipheriv('aes-256-gcm', CHAVE, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
  } catch {
    throw Object.assign(new Error('Senha do dispositivo não pode ser lida nesta instalação (informe a senha novamente em Dispositivos → Editar)'), { status: 400 });
  }
}
