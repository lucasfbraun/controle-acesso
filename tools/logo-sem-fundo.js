// Remove o fundo preto de uma logo (JPEG/PNG) num canvas do Edge headless e grava PNG transparente; informa o verde dominante.
// Uso: node tools/logo-sem-fundo.js <logo-fundo-preto.jpeg> <saida.png>   (depois: npm run logo:gerar -- <saida.png>)
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const [origem, destino] = process.argv.slice(2);
const TMP = mkdtempSync(join(tmpdir(), 'logo-'));
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const nav = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--disable-gpu', '--remote-debugging-port=9341', `--user-data-dir=${join(TMP, 'e')}`, 'about:blank'], { stdio: 'ignore' });
let alvo; for (let i = 0; i < 50 && !alvo; i++) { try { alvo = (await (await fetch('http://127.0.0.1:9341/json')).json()).find((t) => t.type === 'page'); } catch { await esperar(200); } }
const ws = new WebSocket(alvo.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
let seq = 0; const pend = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); } });
const cdp = (method, params = {}) => new Promise((r) => { const id = ++seq; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const dataUrl = 'data:image/jpeg;base64,' + readFileSync(origem).toString('base64');
const r = await cdp('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => {
  const img = new Image(); img.src = ${JSON.stringify(dataUrl)}; await img.decode();
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  const verdes = {};
  for (let i = 0; i < p.length; i += 4) {
    const m = Math.max(p[i], p[i + 1], p[i + 2]);
    const a = Math.min(1, Math.max(0, (m - 16) / 60));
    if (a > 0 && a < 1) { p[i] = Math.min(255, p[i] / a); p[i + 1] = Math.min(255, p[i + 1] / a); p[i + 2] = Math.min(255, p[i + 2] / a); }
    p[i + 3] = Math.round(a * 255);
    if (a === 1 && p[i + 1] > 150 && p[i + 1] - p[i] > 80 && p[i + 1] - p[i + 2] > 80) { const k = [p[i], p[i+1], p[i+2]].map((v) => Math.round(v / 8) * 8).join(','); verdes[k] = (verdes[k] || 0) + 1; }
  }
  x.putImageData(d, 0, 0);
  const top = Object.entries(verdes).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return { png: c.toDataURL('image/png'), top, w: c.width, h: c.height };
})()` });
const v = r.result.value;
writeFileSync(destino, Buffer.from(v.png.split(',')[1], 'base64'));
console.log('PNG', v.w, 'x', v.h, '· verdes mais frequentes (r,g,b ≈):', JSON.stringify(v.top));
ws.close(); nav.kill(); await esperar(500); try { rmSync(TMP, { recursive: true, force: true }); } catch {}
