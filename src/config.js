import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DIR_DADOS = process.env.DIR_DADOS || join(RAIZ, 'data');
export const DIR_FOTOS = join(DIR_DADOS, 'fotos');
export const DIR_EVENTOS = join(DIR_DADOS, 'eventos');

const PADRAO = JSON.parse(readFileSync(join(RAIZ, 'config.example.json'), 'utf8'));

function mesclar(base, extra) {
  const out = { ...base };
  for (const [k, v] of Object.entries(extra || {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) ? mesclar(base[k] || {}, v) : v;
  }
  return out;
}

const caminho = process.env.CONFIG || join(RAIZ, 'config.json');
const local = existsSync(caminho) ? JSON.parse(readFileSync(caminho, 'utf8')) : {};
if (!existsSync(caminho)) {
  console.warn(`[config] ${caminho} não encontrado — usando config.example.json (copie e ajuste).`);
}

export const config = mesclar(PADRAO, local);

/** Lê um JSON de dados; se estiver corrompido, avisa no log e usa o padrão (em vez de derrubar a tela). */
export function lerJsonSeguro(caminho, padrao = {}) {
  if (!existsSync(caminho)) return padrao;
  try { return JSON.parse(readFileSync(caminho, 'utf8')); }
  catch (e) { console.warn(`[config] ${caminho} está corrompido (${e.message}); usando valores padrão.`); return padrao; }
}
if (process.env.PORTA) config.servidor.porta = Number(process.env.PORTA);
