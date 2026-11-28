// Supervisor do servidor: inicia src/server.js, reinicia se ele cair e grava logs com rotação.
// Usado pelo serviço do Windows (npm run servico:instalar), mas pode rodar sozinho: npm run supervisor
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, statSync, renameSync, existsSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR_LOGS = join(process.env.DIR_DADOS || join(RAIZ, 'data'), 'logs');
const ARQ_LOG = join(DIR_LOGS, 'servidor.log');
const TAM_MAX = 5 * 1024 * 1024; // 5 MB por arquivo
const MANTER = 5;                 // servidor.log.1 ... .5
mkdirSync(DIR_LOGS, { recursive: true });

let log = createWriteStream(ARQ_LOG, { flags: 'a' });
function escrever(texto) {
  try {
    if (existsSync(ARQ_LOG) && statSync(ARQ_LOG).size > TAM_MAX) {
      log.end();
      for (let i = MANTER; i >= 1; i--) {
        const de = i === 1 ? ARQ_LOG : `${ARQ_LOG}.${i - 1}`;
        const para = `${ARQ_LOG}.${i}`;
        if (existsSync(para) && i === MANTER) unlinkSync(para);
        if (existsSync(de)) renameSync(de, para);
      }
      log = createWriteStream(ARQ_LOG, { flags: 'a' });
    }
  } catch {}
  log.write(texto);
  if (process.stdout.isTTY) process.stdout.write(texto);
}
const carimbo = () => new Date().toLocaleString('sv-SE');

let filho = null, espera = 2000, parando = false, inicio = 0;

function iniciar() {
  inicio = Date.now();
  escrever(`\n[${carimbo()}] [supervisor] iniciando servidor\n`);
  filho = spawn(process.execPath, ['--no-warnings=ExperimentalWarning', join(RAIZ, 'src', 'server.js')], { cwd: RAIZ, env: process.env, windowsHide: true });
  filho.stdout.on('data', (d) => escrever(d.toString()));
  filho.stderr.on('data', (d) => escrever(d.toString()));
  filho.on('exit', (codigo, sinal) => {
    filho = null;
    if (parando) return;
    // Rodou bem por mais de 1 minuto: volta a esperar pouco antes de reiniciar.
    if (Date.now() - inicio > 60_000) espera = 2000;
    escrever(`[${carimbo()}] [supervisor] servidor encerrou (código ${codigo ?? sinal}); reiniciando em ${espera / 1000}s\n`);
    setTimeout(iniciar, espera);
    espera = Math.min(espera * 2, 60_000);
  });
}

function parar() {
  parando = true;
  escrever(`[${carimbo()}] [supervisor] parando\n`);
  if (filho) filho.kill();
  setTimeout(() => process.exit(0), 1500);
}
process.on('SIGINT', parar);
process.on('SIGTERM', parar);
iniciar();
