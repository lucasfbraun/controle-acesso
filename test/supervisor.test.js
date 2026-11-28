// Supervisor (usado pelo iniciar-servidor.bat e pelo serviço): impede duas cópias e reinicia o servidor se ele cair.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir, platform } from 'node:os';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = mkdtempSync(join(tmpdir(), 'retirada-sup-'));
const DADOS = join(TMP, 'dados');
const PORTA = 39990 + Math.floor(Math.random() * 9);
const env = { ...process.env, DIR_DADOS: DADOS, CONFIG: join(TMP, 'config.json'), PORTA: String(PORTA) };
writeFileSync(join(TMP, 'config.json'), JSON.stringify({ cripto: { chave: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=' } }));
let sup;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function pidServidor() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORTA}/api/identidade`); if (r.ok) return true; } catch {}
    await espera(250);
  }
  return false;
}
const encerrarArvore = (pid) => { try { platform() === 'win32' ? execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }) : process.kill(pid, 'SIGKILL'); } catch {} };
after(() => { if (sup) encerrarArvore(sup.pid); try { rmSync(TMP, { recursive: true, force: true }); } catch {} });

test('[F39] supervisor: uma cópia por instalação e reinício automático', async () => {
  sup = spawn(process.execPath, [join(RAIZ, 'tools', 'supervisor.js')], { env, stdio: 'ignore' });
  assert.ok(await pidServidor(), 'servidor subiu pelo supervisor');
  assert.equal(Number(readFileSync(join(DADOS, 'supervisor.pid'), 'utf8')), sup.pid, 'trava gravada');

  const segundo = execFileSync(process.execPath, [join(RAIZ, 'tools', 'supervisor.js')], { env, encoding: 'utf8', timeout: 15000 });
  assert.match(segundo, /já está em execução/, 'segunda cópia não sobe');

  // derruba o servidor (filho do supervisor) e espera ele voltar
  const log = () => (existsSync(join(DADOS, 'logs', 'servidor.log')) ? readFileSync(join(DADOS, 'logs', 'servidor.log'), 'utf8') : '');
  const filhos = platform() === 'win32'
    ? execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ParentProcessId=${sup.pid}").ProcessId`], { encoding: 'utf8' }).trim().split(/\s+/).filter(Boolean)
    : [];
  if (filhos.length) {
    for (const p of filhos) encerrarArvore(Number(p));
    await espera(1500);
    assert.ok(await pidServidor(), 'servidor voltou sozinho');
    assert.match(log(), /servidor encerrou/, 'reinício registrado no log');
  }
});
