// Gera o pacote de instalação para Ubuntu: dist/SIPRE-Linux-<versão>.tar.gz
//
// Uso:  npm run instalador:linux
//
// O .tar.gz (funciona sem internet na máquina de destino) contém, na pasta SIPRE-<versão>/:
//   - instalar.sh: instalador (sudo bash instalar.sh) — serviço systemd, atalhos, painel automático
//   - app/: o sistema (sem data/, config.json, testes e PDFs) + app/linux/ (scripts da tela)
//   - node-v22.x-linux-x64.tar.xz: Node.js oficial, baixado de nodejs.org na 1ª vez (SHA-256 conferido)
//     e guardado em instalador/cache/
//   - embutido.json (opcional): licenciador e chaves de backup de config.json → instalador.
//     O pacote passa a conter a chave de licenciamento: não o distribua publicamente.
// Os scripts .sh são gravados com fim de linha LF (CRLF quebraria o bash).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, cpSync, existsSync, readdirSync, writeFileSync, readFileSync, statSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { montarEmbutido } from './embutido.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const versao = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;
// Toda entrega precisa de versão nova com novidades registradas (src/novidades.js)
{ const { NOVIDADES } = await import('../src/novidades.js');
  if (NOVIDADES[0]?.versao !== versao) { console.error(`Versão ${versao} (package.json) sem novidades em src/novidades.js. Suba a versão e registre as novidades antes de gerar o pacote.`); process.exit(1); } }
const DIST = join(RAIZ, 'dist');
const NOME = `SIPRE-${versao}`;
const STAGE = join(DIST, 'linux-tmp');
const PASTA = join(STAGE, NOME);
const CACHE = join(RAIZ, 'instalador', 'cache');
const LINUX = join(RAIZ, 'instalador', 'linux');
const SAIDA = join(DIST, `SIPRE-Linux-${versao}.tar.gz`);
const sha256 = (arq) => createHash('sha256').update(readFileSync(arq)).digest('hex');
const mb = (b) => (b / 1024 / 1024).toFixed(1) + ' MB';
const RE_NODE = /^node-v22\.\d+\.\d+-linux-x64\.tar\.xz$/;

async function obterNode() {
  mkdirSync(CACHE, { recursive: true });
  const local = readdirSync(CACHE).filter((f) => RE_NODE.test(f)).sort().pop();
  if (local) { console.log(`Node.js para Linux: ${local} (cache)`); return join(CACHE, local); }
  const base = 'https://nodejs.org/dist/latest-v22.x/';
  console.log('Baixando a lista oficial de versões do Node.js 22...');
  const somas = await (await fetch(base + 'SHASUMS256.txt')).text();
  const linha = somas.split('\n').map((l) => l.trim()).find((l) => RE_NODE.test(l.split(/\s+/)[1] || ''));
  if (!linha) throw new Error('Node 22 linux-x64 (.tar.xz) não encontrado na lista oficial');
  const [hashOficial, nome] = linha.split(/\s+/);
  console.log(`Baixando ${nome}...`);
  const r = await fetch(base + nome);
  if (!r.ok) throw new Error(`Falha ao baixar ${nome}: HTTP ${r.status}`);
  const destino = join(CACHE, nome);
  writeFileSync(destino, Buffer.from(await r.arrayBuffer()));
  const hash = sha256(destino);
  if (hash !== hashOficial) { rmSync(destino); throw new Error(`SHA-256 não confere para ${nome} (download corrompido ou adulterado)`); }
  console.log(`  verificado (SHA-256 ${hash.slice(0, 16)}…)`);
  return destino;
}

/** Copia um script de texto forçando LF. */
const copiarLF = (de, para) => writeFileSync(para, readFileSync(de, 'utf8').replace(/\r\n/g, '\n'));

function montar(node) {
  rmSync(STAGE, { recursive: true, force: true });
  const app = join(PASTA, 'app');
  mkdirSync(join(app, 'docs'), { recursive: true });
  for (const pasta of ['src', 'public', 'tools']) cpSync(join(RAIZ, pasta), join(app, pasta), { recursive: true });
  for (const arq of ['package.json', 'config.example.json', 'README.md']) copyFileSync(join(RAIZ, arq), join(app, arq));
  for (const doc of readdirSync(join(RAIZ, 'docs')).filter((f) => f.endsWith('.md') && !['BLINDAGEM.md', 'GUIA-INSTALACAO.md'].includes(f))) copyFileSync(join(RAIZ, 'docs', doc), join(app, 'docs', doc));
  mkdirSync(join(app, 'linux'));
  for (const s of readdirSync(LINUX).filter((x) => x.endsWith('.sh'))) copiarLF(join(LINUX, s), join(app, 'linux', s));
  // Versão instalada: atualizações só são aceitas se forem mais novas que este build
  writeFileSync(join(app, 'BUILD'), JSON.stringify({ versao, build: new Date().toISOString().replace(/\.\d+Z$/, 'Z') }));
  copyFileSync(join(RAIZ, 'public', 'img', 'sipre-logo-claro.png'), join(app, 'linux', 'sipre.png'));
  copiarLF(join(LINUX, 'instalar.sh'), join(PASTA, 'instalar.sh'));
  copiarLF(join(LINUX, 'desinstalar.sh'), join(PASTA, 'desinstalar.sh'));
  copiarLF(join(RAIZ, 'docs', 'INSTALACAO-LINUX.md'), join(PASTA, 'LEIA-ME.md'));
  copyFileSync(node, join(PASTA, node.split(/[\\/]/).pop()));
  const cfg = existsSync(join(RAIZ, 'config.json')) ? JSON.parse(readFileSync(join(RAIZ, 'config.json'), 'utf8')) : {};
  const emb = montarEmbutido(cfg);
  if (emb) {
    writeFileSync(join(PASTA, 'embutido.json'), JSON.stringify(emb));
    console.log(`Embutido: ${cfg.instalador.licenca ? 'licenciador "' + cfg.instalador.licenca.licenciadorLogin + '"' : ''}${cfg.instalador.backup ? ' + chaves de backup' : ''}`);
  } else {
    console.log('Sem licenciador embutido (as perguntas serão feitas na instalação). Para embutir: npm run instalador:configurar');
  }
}

try {
  mkdirSync(DIST, { recursive: true });
  montar(await obterNode());
  rmSync(SAIDA, { force: true });
  // tar.exe (bsdtar) acompanha o Windows 10/11; no Linux/macOS usa o tar do sistema.
  const tar = process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  execFileSync(tar, ['-czf', SAIDA, '-C', STAGE, NOME], { stdio: 'inherit' });
  rmSync(STAGE, { recursive: true, force: true });
  console.log(`\nPacote Linux gerado: ${SAIDA}`);
  console.log(`  Tamanho: ${mb(statSync(SAIDA).size)} · SHA-256: ${sha256(SAIDA)}`);
  console.log(`  Na máquina Ubuntu: tar -xzf SIPRE-Linux-${versao}.tar.gz && sudo bash ${NOME}/instalar.sh`);
} catch (e) {
  console.error('Falha ao gerar o pacote Linux:', e.message);
  process.exit(1);
}
