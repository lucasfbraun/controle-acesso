// Identidade visual configurável: nome da escola, logo e cores.
// Padrões vêm do config.json (chave "identidade"); alterações feitas pelo admin ficam em data/identidade.json.
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { join, basename } from 'node:path';
import { config, DIR_DADOS } from './config.js';

export const DIR_MARCA = join(DIR_DADOS, 'marca');
mkdirSync(DIR_MARCA, { recursive: true });
const ARQUIVO = join(DIR_DADOS, 'identidade.json');

const PADRAO = { nomeEscola: 'Retirada Escolar', corPrimaria: '#111111', corDestaque: '#ff5600', logo: null };
const HEX = /^#[0-9a-f]{6}$/i;

// Logo: recomendado horizontal 4:1 (ex.: 800×200 px), PNG transparente ou SVG, até 500 KB.
export const LOGO_MAX_BYTES = 500 * 1024;
const TIPOS_LOGO = { 'image/png': 'png', 'image/svg+xml': 'svg', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export function obterIdentidade() {
  const salvo = existsSync(ARQUIVO) ? JSON.parse(readFileSync(ARQUIVO, 'utf8')) : {};
  return { ...PADRAO, ...(config.identidade || {}), ...salvo };
}

export function salvarIdentidade({ nomeEscola, corPrimaria, corDestaque, logo, removerLogo }) {
  const atual = obterIdentidade();
  const novo = { ...atual };
  if (typeof nomeEscola === 'string' && nomeEscola.trim()) novo.nomeEscola = nomeEscola.trim().slice(0, 80);
  for (const [k, v] of [['corPrimaria', corPrimaria], ['corDestaque', corDestaque]]) {
    if (v !== undefined) {
      if (!HEX.test(v)) throw Object.assign(new Error(`Cor inválida: ${v} (use #RRGGBB)`), { status: 400 });
      novo[k] = v.toLowerCase();
    }
  }
  if (logo) {
    const m = /^data:(image\/[\w+.-]+);base64,(.+)$/.exec(logo);
    const ext = m && TIPOS_LOGO[m[1]];
    if (!ext) throw Object.assign(new Error('Logo deve ser PNG, SVG, JPG ou WEBP'), { status: 400 });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > LOGO_MAX_BYTES) throw Object.assign(new Error('Logo acima de 500 KB'), { status: 400 });
    const nome = `logo-${Date.now()}.${ext}`;
    writeFileSync(join(DIR_MARCA, nome), buf);
    apagarLogo(atual.logo);
    novo.logo = nome;
  } else if (removerLogo) {
    apagarLogo(atual.logo);
    novo.logo = null;
  }
  writeFileSync(ARQUIVO, JSON.stringify(novo, null, 2));
  return novo;
}

function apagarLogo(nome) {
  if (nome) try { unlinkSync(join(DIR_MARCA, basename(nome))); } catch {}
}

/** Cor de texto legível (preto/branco) sobre uma cor de fundo, pelo contraste WCAG. */
export function corTextoSobre(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.05) ? '#ffffff' : '#111111';
}

export function cssIdentidade() {
  const i = obterIdentidade();
  return `:root {
  --primaria: ${i.corPrimaria};
  --primaria-texto: ${corTextoSobre(i.corPrimaria)};
  --destaque: ${i.corDestaque};
  --destaque-texto: ${corTextoSobre(i.corDestaque)};
}\n`;
}
