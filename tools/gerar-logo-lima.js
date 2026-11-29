// Gera as versões da logo Lima e Lima usadas no sistema (Node puro, sem dependências):
//   public/img/lima-logo-escuro.png  → original (texto branco), para fundo escuro
//   public/img/lima-logo-claro.png   → texto branco trocado por grafite (#1d1d1f), para fundo claro
// Reduz a imagem (fator inteiro) e recorta as margens transparentes.
// Uso: node tools/gerar-logo-lima.js <logo-original.png> [largura-max=900]
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync, deflateSync, crc32 } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const [origem, maxArg] = process.argv.slice(2);
if (!origem) { console.error('Uso: node tools/gerar-logo-lima.js <logo.png> [largura-max]'); process.exit(1); }

function lerPng(buf) {
  let o = 8, w, h, tipo, prof, idat = [];
  while (o < buf.length) {
    const n = buf.readUInt32BE(o), t = buf.toString('ascii', o + 4, o + 8), d = buf.subarray(o + 8, o + 8 + n);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); prof = d[8]; tipo = d[9]; if (d[12]) throw new Error('PNG entrelaçado não suportado'); }
    if (t === 'IDAT') idat.push(d);
    o += 12 + n;
  }
  if (prof !== 8 || (tipo !== 6 && tipo !== 2)) throw new Error('Use PNG RGBA/RGB de 8 bits');
  const bpp = tipo === 6 ? 4 : 3, linha = w * bpp, raw = inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(w * h * 4);
  let ant = Buffer.alloc(linha);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (linha + 1)], cur = Buffer.from(raw.subarray(y * (linha + 1) + 1, (y + 1) * (linha + 1)));
    for (let i = 0; i < linha; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = ant[i], c = i >= bpp ? ant[i - bpp] : 0;
      let v = cur[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = v & 255;
    }
    for (let x = 0; x < w; x++) { const s = x * bpp, d = (y * w + x) * 4; px[d] = cur[s]; px[d + 1] = cur[s + 1]; px[d + 2] = cur[s + 2]; px[d + 3] = bpp === 4 ? cur[s + 3] : 255; }
    ant = cur;
  }
  return { w, h, px };
}

function gravarPng(caminho, { w, h, px }) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'ascii'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td) >>> 0); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  writeFileSync(caminho, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}

// Recorta margens transparentes (com folga) e reduz por média com alfa pré-multiplicado.
function recortar(img, folga) {
  let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (img.px[(y * img.w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  x0 = Math.max(0, x0 - folga); y0 = Math.max(0, y0 - folga); x1 = Math.min(img.w - 1, x1 + folga); y1 = Math.min(img.h - 1, y1 + folga);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) img.px.copy(px, y * w * 4, ((y + y0) * img.w + x0) * 4, ((y + y0) * img.w + x1 + 1) * 4);
  return { w, h, px };
}
function reduzir(img, k) {
  if (k <= 1) return img;
  const w = Math.floor(img.w / k), h = Math.floor(img.h / k), px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const s = ((y * k + j) * img.w + x * k + i) * 4, al = img.px[s + 3]; r += img.px[s] * al; g += img.px[s + 1] * al; b += img.px[s + 2] * al; a += al; }
    const d = (y * w + x) * 4;
    if (a) { px[d] = Math.round(r / a); px[d + 1] = Math.round(g / a); px[d + 2] = Math.round(b / a); }
    px[d + 3] = Math.round(a / (k * k));
  }
  return { w, h, px };
}

const original = lerPng(readFileSync(origem));
let img = recortar(original, 20);
img = reduzir(img, Math.max(1, Math.ceil(img.w / Number(maxArg || 900))));
// Quantização leve (passos de 8 nas cores, 16 no alfa): tira o ruído de JPEG e deixa o PNG bem menor, sem diferença visível
for (let i = 0; i < img.px.length; i += 4) {
  for (let c = 0; c < 3; c++) img.px[i + c] = Math.min(255, Math.round(img.px[i + c] / 8) * 8);
  const a = img.px[i + 3]; img.px[i + 3] = a < 8 ? 0 : a > 247 ? 255 : Math.round(a / 16) * 16;
}
gravarPng(join(RAIZ, 'public', 'img', 'lima-logo-escuro.png'), img);

// Fundo claro: pixels brancos/cinza-claros (sem saturação) viram grafite, mantendo o alfa
const claro = { ...img, px: Buffer.from(img.px) };
for (let i = 0; i < claro.px.length; i += 4) {
  const r = claro.px[i], g = claro.px[i + 1], b = claro.px[i + 2];
  if (Math.min(r, g, b) > 170 && Math.max(r, g, b) - Math.min(r, g, b) < 40) { claro.px[i] = 0x1d; claro.px[i + 1] = 0x1d; claro.px[i + 2] = 0x1f; }
}
gravarPng(join(RAIZ, 'public', 'img', 'lima-logo-claro.png'), claro);
console.log(`Logos geradas: ${img.w}×${img.h} px → public/img/lima-logo-claro.png e lima-logo-escuro.png`);
