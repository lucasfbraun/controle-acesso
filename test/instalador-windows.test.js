// Instalador Windows (.exe) atualizando uma instalação existente: precisa parar QUALQUER servidor da pasta
// (inclusive um Node órfão, com supervisor.pid velho) e conferir no final que o servidor no ar é a versão nova.
// Só encerra processos criados por este teste, numa pasta temporária e porta própria.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync, existsSync, realpathSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir, platform } from 'node:os';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const FUNCOES = join(RAIZ, 'instalador', 'funcoes-atualizacao.ps1');
const windows = platform() === 'win32';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const PORTA = 39970 + Math.floor(Math.random() * 9);
const D = windows ? mkdtempSync(join(realpathSync.native(tmpdir()), 'sipre-inst-')) : null;
const env = { ...process.env }; delete env.PORTA; delete env.DIR_DADOS; delete env.CONFIG;
const iniciados = [];

const ps = (comando) => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `. '${FUNCOES}'; ${comando}`],
  { encoding: 'utf8', timeout: 120_000 }).trim().split(/\r?\n/).pop();
async function responde() { try { return (await fetch(`http://127.0.0.1:${PORTA}/api/identidade`)).headers.get('x-build'); } catch { return null; } }
async function esperarResposta(ok = true) { for (let i = 0; i < 60; i++) { if (Boolean(await responde()) === ok) return true; await espera(250); } return false; }
// Como o iniciar-servidor.bat: caminho relativo, a partir da pasta da instalação
function iniciarSupervisor() { const p = spawn(process.execPath, ['tools\\supervisor.js'], { cwd: D, env, stdio: 'ignore', windowsHide: true }); iniciados.push(p.pid); return p; }

after(() => {
  if (!windows) return;
  for (const pid of iniciados) { try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} }
  try { ps(`Stop-InstalacaoAnterior '${D}' | Out-Null; 'ok'`); } catch {}
  try { rmSync(D, { recursive: true, force: true, maxRetries: 5 }); } catch {}
});

test('[F57] instalador Windows: para servidor órfão da pasta e confere a versão em execução', { skip: !windows && 'só no Windows' }, async () => {
  for (const p of ['src', 'public', 'tools']) cpSync(join(RAIZ, p), join(D, p), { recursive: true });
  for (const a of ['package.json', 'config.example.json']) cpSync(join(RAIZ, a), join(D, a));
  writeFileSync(join(D, 'config.json'), JSON.stringify({ servidor: { porta: PORTA }, cripto: { chave: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=' } }));
  writeFileSync(join(D, 'BUILD'), JSON.stringify({ versao: '1.0.0', build: '2026-12-01T00:00:00Z' }));

  // supervisor.pid velho (PID de um processo já encerrado) e versão "antiga" no ar por fora do supervisor
  const morto = spawn(process.execPath, ['-e', '0']); iniciados.push(morto.pid);
  await new Promise((r) => morto.on('exit', r));
  mkdirSync(join(D, 'data'), { recursive: true });
  writeFileSync(join(D, 'data', 'supervisor.pid'), String(morto.pid));
  const solto = spawn(process.execPath, ['--no-warnings=ExperimentalWarning', join(D, 'src', 'server.js')], { cwd: D, env, stdio: 'ignore', windowsHide: true });
  iniciados.push(solto.pid);
  assert.ok(await esperarResposta(), 'servidor subiu');
  assert.equal(await responde(), '1.0.0|2026-12-01T00:00:00Z', 'X-Build identifica a versão em execução');

  const parados = Number(ps(`Stop-InstalacaoAnterior '${D}'`));
  assert.ok(parados >= 1, `encerrou o servidor órfão (${parados})`);
  assert.ok(await esperarResposta(false), 'nada mais responde na porta da instalação');
  assert.ok(!existsSync(join(D, 'data', 'supervisor.pid')), 'supervisor.pid velho removido');

  // Arquivos "novos" copiados e servidor iniciado: a conferência aprova
  writeFileSync(join(D, 'BUILD'), JSON.stringify({ versao: '1.0.0', build: '2026-12-10T20:00:00Z' }));
  iniciarSupervisor();
  const ok = JSON.parse(ps(`Test-VersaoEmExecucao '${D}' 40 | ConvertTo-Json -Compress`));
  assert.equal(ok.ok, true, JSON.stringify(ok)); assert.equal(ok.rodando, '1.0.0|2026-12-10T20:00:00Z'); assert.equal(ok.porta, PORTA);

  // Arquivos trocados mas servidor antigo ainda no ar: a conferência acusa
  writeFileSync(join(D, 'BUILD'), JSON.stringify({ versao: '1.0.0', build: '2026-12-11T00:00:00Z' }));
  const falha = JSON.parse(ps(`Test-VersaoEmExecucao '${D}' 4 | ConvertTo-Json -Compress`));
  assert.equal(falha.ok, false); assert.equal(falha.rodando, '1.0.0|2026-12-10T20:00:00Z'); assert.equal(falha.esperado, '1.0.0|2026-12-11T00:00:00Z');

  assert.ok(Number(ps(`Stop-InstalacaoAnterior '${D}'`)) >= 1, 'para também o supervisor iniciado por caminho relativo');
  assert.ok(await esperarResposta(false));
});

// ---------- Desinstalador completo ----------
const TMP2 = windows ? mkdtempSync(join(realpathSync.native(tmpdir()), 'sipre-des-')) : null;
const CHAVE = `HKCU:\\Software\\SIPRE-teste-${process.pid}`;
after(() => {
  if (!windows) return;
  try { execFileSync('powershell.exe', ['-NoProfile', '-Command', `Remove-Item '${CHAVE}' -Recurse -Force -ErrorAction SilentlyContinue`], { stdio: 'ignore' }); } catch {}
  try { rmSync(TMP2, { recursive: true, force: true, maxRetries: 5 }); } catch {}
});
function desinstalar(script, args, extraEnv = {}) {
  return spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args], {
    encoding: 'utf8', timeout: 180_000,
    env: { ...env, SIPRE_DESINSTALAR_TESTE: '1', SIPRE_PERFIS: join(TMP2, 'perfis'), SIPRE_REG_CHAVE: CHAVE, SIPRE_OUTRA_INSTALACAO: '0', ...extraEnv },
  });
}
const psCmd = (c) => execFileSync('powershell.exe', ['-NoProfile', '-Command', c], { encoding: 'utf8' }).trim();
function atalho(arq, alvo) { psCmd(`$l = (New-Object -ComObject WScript.Shell).CreateShortcut('${arq}'); $l.TargetPath = '${alvo}'; $l.Save()`); }
function montarInstalacao(pasta, { sipre = true } = {}) {
  for (const p of ['src', 'public', 'tools']) cpSync(join(RAIZ, p), join(pasta, p), { recursive: true });
  for (const a of ['package.json', 'config.example.json']) cpSync(join(RAIZ, a), join(pasta, a));
  if (!sipre) { rmSync(join(pasta, 'src', 'licenca-cripto.js')); rmSync(join(pasta, 'public', 'img'), { recursive: true }); }
  cpSync(join(RAIZ, 'instalador', 'desinstalar-sipre.ps1'), join(pasta, 'desinstalar.ps1'));
  cpSync(FUNCOES, join(pasta, 'funcoes-atualizacao.ps1'));
  writeFileSync(join(pasta, 'iniciar-servidor.bat'), '@echo off');
  writeFileSync(join(pasta, 'config.json'), JSON.stringify({ servidor: { porta: PORTA + 10 }, cripto: { chave: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=' } }));
}

test('[F57] desinstalador Windows: remove tudo da instalação SIPRE e recusa outras pastas', { skip: !windows && 'só no Windows' }, async () => {
  const inst = join(TMP2, 'SIPRE'), backups = join(TMP2, 'backups-externos'), mesa = join(TMP2, 'perfis', 'Fulano', 'Desktop');
  const inicio = join(TMP2, 'perfis', 'Fulano', 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
  montarInstalacao(inst);
  mkdirSync(join(inst, 'data', 'fotos'), { recursive: true }); writeFileSync(join(inst, 'data', 'fotos', 'a.jpg'), 'x');
  mkdirSync(backups); writeFileSync(join(backups, 'backup_2026-12-10_0200.cabk'), 'b');
  writeFileSync(join(inst, 'data', 'backup.json'), JSON.stringify({ pasta: backups }));
  mkdirSync(mesa, { recursive: true }); mkdirSync(inicio, { recursive: true });
  atalho(join(mesa, 'Retirada Escolar - Iniciar servidor.lnk'), join(inst, 'iniciar-servidor.bat'));
  atalho(join(inicio, 'Retirada Escolar - Servidor.lnk'), join(inst, 'iniciar-servidor.bat'));
  atalho(join(mesa, 'Retirada Escolar - Outro.lnk'), 'C:\\Windows\\notepad.exe'); // aponta para fora: fica
  writeFileSync(join(mesa, 'Retirada Escolar - Painel.url'), '[InternetShortcut]\r\nURL=http://localhost:3000/painel.html');
  writeFileSync(join(mesa, 'Meu arquivo.txt'), 'do usuário');
  psCmd(`New-Item '${CHAVE}' -Force | Out-Null; New-ItemProperty '${CHAVE}' -Name InstallLocation -Value '${inst}' -Force | Out-Null`);
  const srv = spawn(process.execPath, ['tools\\supervisor.js'], { cwd: inst, env, stdio: 'ignore', windowsHide: true }); iniciados.push(srv.pid);
  let no = false; for (let i = 0; i < 60 && !no; i++) { try { no = (await fetch(`http://127.0.0.1:${PORTA + 10}/api/identidade`)).ok; } catch {} if (!no) await espera(250); }
  assert.ok(no, 'servidor da instalação no ar');

  // Confirmação errada: nada muda (e a cópia temporária do desinstalador também some)
  const antes = new Set(readdirSync(realpathSync.native(tmpdir())).filter((f) => f.startsWith('sipre-desinstalar-')));
  const cancel = desinstalar(join(inst, 'desinstalar.ps1'), ['-Confirmar', 'nao']);
  assert.equal(cancel.status, 1, cancel.stdout + cancel.stderr);
  assert.ok(existsSync(join(inst, 'src', 'server.js')), 'nada apagado sem REMOVER');

  // Pasta de outro sistema (sem as marcas do SIPRE): recusada
  const outra = join(TMP2, 'OutroSistema'); montarInstalacao(outra, { sipre: false });
  const recusa = desinstalar(join(RAIZ, 'instalador', 'desinstalar-sipre.ps1'), ['-Destino', outra, '-Confirmar', 'REMOVER']);
  assert.equal(recusa.status, 1); assert.match(recusa.stdout, /nao e uma instalacao do SIPRE/);
  assert.ok(existsSync(join(outra, 'src', 'server.js')), 'instalação de outro sistema intacta');

  // Rodando o desinstalador de dentro da própria instalação (como em Aplicativos do Windows), pasta vinda do registro
  const r = desinstalar(join(inst, 'desinstalar.ps1'), ['-Confirmar', 'REMOVER']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /SIPRE removido por completo/);
  assert.ok(!existsSync(inst), 'pasta da instalação (programa e dados) apagada');
  assert.ok(!existsSync(backups), 'backups externos apagados');
  assert.ok(!existsSync(join(mesa, 'Retirada Escolar - Iniciar servidor.lnk')) && !existsSync(join(inicio, 'Retirada Escolar - Servidor.lnk')), 'atalhos da instalação apagados');
  assert.ok(!existsSync(join(mesa, 'Retirada Escolar - Painel.url')), 'atalho do painel apagado');
  assert.ok(existsSync(join(mesa, 'Retirada Escolar - Outro.lnk')) && existsSync(join(mesa, 'Meu arquivo.txt')), 'o que não é da instalação fica');
  assert.equal(psCmd(`Test-Path '${CHAVE}'`), 'False', 'registro em Aplicativos removido');
  let fora = true; try { fora = !(await fetch(`http://127.0.0.1:${PORTA + 10}/api/identidade`)).ok; } catch {}
  assert.ok(fora, 'servidor parado');
  await espera(6000);
  const sobra = readdirSync(realpathSync.native(tmpdir())).filter((f) => f.startsWith('sipre-desinstalar-') && !antes.has(f));
  assert.deepEqual(sobra, [], 'cópia temporária do desinstalador se apagou');
});
