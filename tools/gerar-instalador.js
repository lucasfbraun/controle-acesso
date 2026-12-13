// Gera o instalador de arquivo único: dist/RetiradaEscolar-Instalador-<versão>.exe
//
// Uso:  npm run instalador:gerar
//
// O .exe (feito com o IExpress, que já vem no Windows) contém:
//   - app.zip: o sistema (sem data/, config.json, testes e documentação PDF)
//   - instalar-retirada.ps1: pede administrador, instala o Node se faltar, copia e configura
//   - o instalador oficial do Node.js 22 (x64), para funcionar em máquina sem internet
//   - embutido.json (opcional): licenciador e chaves de backup de config.json → instalador
//     (definidos com npm run instalador:configurar). O .exe passa a conter a chave de
//     licenciamento: não o distribua publicamente.
// O Node.js é baixado de nodejs.org na primeira geração (verificado pelo SHA-256 oficial)
// e guardado em instalador/cache/ para as próximas.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, cpSync, existsSync, readdirSync, writeFileSync, readFileSync, statSync, copyFileSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { platform } from 'node:os';
import { montarEmbutido } from './embutido.js';

if (platform() !== 'win32') { console.error('O instalador é gerado com o IExpress do Windows.'); process.exit(1); }
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const versao = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;
// Toda entrega precisa de versão nova com novidades registradas (src/novidades.js)
{ const { NOVIDADES } = await import('../src/novidades.js');
  if (NOVIDADES[0]?.versao !== versao) { console.error(`Versão ${versao} (package.json) sem novidades em src/novidades.js. Suba a versão e registre as novidades antes de gerar o pacote.`); process.exit(1); } }
const DIST = join(RAIZ, 'dist');
const STAGE = join(DIST, 'instalador-tmp');
const CACHE = join(RAIZ, 'instalador', 'cache');
const SAIDA = join(DIST, `RetiradaEscolar-Instalador-${versao}.exe`);
// Desinstalador avulso (remove tudo; serve também para instalações feitas por versões anteriores)
const STAGE_DES = join(DIST, 'desinstalador-tmp');
const SAIDA_DES = join(DIST, `RetiradaEscolar-Desinstalador-${versao}.exe`);
const sha256 = (arq) => createHash('sha256').update(readFileSync(arq)).digest('hex');
const mb = (b) => (b / 1024 / 1024).toFixed(1) + ' MB';

// ---------- 1. Node.js embutido ----------
async function obterNode() {
  mkdirSync(CACHE, { recursive: true });
  const local = readdirSync(CACHE).filter((f) => /^node-v22\.\d+\.\d+-x64\.msi$/.test(f)).sort().pop();
  if (local) { console.log(`Node.js embutido: ${local} (cache)`); return join(CACHE, local); }
  const base = 'https://nodejs.org/dist/latest-v22.x/';
  console.log('Baixando a lista oficial de versões do Node.js 22...');
  const somas = await (await fetch(base + 'SHASUMS256.txt')).text();
  const linha = somas.split('\n').find((l) => /node-v22\.\d+\.\d+-x64\.msi$/.test(l.trim()));
  if (!linha) throw new Error('Instalador .msi do Node 22 não encontrado na lista oficial');
  const [hashOficial, nome] = linha.trim().split(/\s+/);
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

// ---------- 2. Pacote do sistema ----------
function montarApp() {
  rmSync(STAGE, { recursive: true, force: true });
  const app = join(STAGE, 'app');
  mkdirSync(join(app, 'docs'), { recursive: true });
  for (const pasta of ['src', 'public', 'tools']) cpSync(join(RAIZ, pasta), join(app, pasta), { recursive: true });
  for (const arq of ['package.json', 'config.example.json', 'README.md', 'iniciar-servidor.bat', 'parar-servidor.bat', 'instalar-atalhos.bat', 'instalar.bat']) {
    copyFileSync(join(RAIZ, arq), join(app, arq));
  }
  // Desinstalador completo dentro da instalação (Configurações → Aplicativos → SIPRE → Desinstalar)
  copyFileSync(join(RAIZ, 'instalador', 'desinstalar-sipre.ps1'), join(app, 'desinstalar.ps1'));
  copyFileSync(join(RAIZ, 'instalador', 'funcoes-atualizacao.ps1'), join(app, 'funcoes-atualizacao.ps1'));
  writeFileSync(join(app, 'desinstalar.bat'), '@echo off\r\nrem Remove o SIPRE deste computador por completo (pede confirmacao)\r\npowershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0desinstalar.ps1"\r\n');
  for (const doc of readdirSync(join(RAIZ, 'docs')).filter((f) => f.endsWith('.md') && !['BLINDAGEM.md', 'GUIA-INSTALACAO.md'].includes(f))) copyFileSync(join(RAIZ, 'docs', doc), join(app, 'docs', doc));
  // Identificação da versão: o instalador confere no final se o servidor no ar é esta (e o admin mostra o build)
  writeFileSync(join(app, 'BUILD'), JSON.stringify({ versao, build: new Date().toISOString().replace(/\.\d+Z$/, 'Z') }));
  const zip = join(STAGE, 'app.zip');
  execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${join(app, '*')}' -DestinationPath '${zip}' -CompressionLevel Optimal -Force`], { stdio: 'inherit' });
  rmSync(app, { recursive: true, force: true });
  return zip;
}

// ---------- 3. IExpress ----------
function gerarExe(arquivos, { stage = STAGE, saida = SAIDA, pergunta = `Instalar a Retirada Escolar ${versao} neste computador?`,
  nome = `Retirada Escolar ${versao}`, script = 'instalar-retirada.ps1' } = {}) {
  const sed = join(stage, 'instalador.sed');
  const linhas = [
    '[Version]', 'Class=IEXPRESS', 'SEDVersion=3',
    '[Options]', 'PackagePurpose=InstallApp', 'ShowInstallProgramWindow=1', 'HideExtractAnimation=0', 'UseLongFileName=1',
    'InsideCompressed=0', 'CAB_FixedSize=0', 'CAB_ResvCodeSigning=0', 'RebootMode=N',
    'InstallPrompt=%InstallPrompt%', 'DisplayLicense=%DisplayLicense%', 'FinishMessage=%FinishMessage%', 'TargetName=%TargetName%',
    'FriendlyName=%FriendlyName%', 'AppLaunched=%AppLaunched%', 'PostInstallCmd=%PostInstallCmd%',
    'AdminQuietInstCmd=%AdminQuietInstCmd%', 'UserQuietInstCmd=%UserQuietInstCmd%', 'SourceFiles=SourceFiles',
    '[Strings]',
    `InstallPrompt=${pergunta}`,
    'DisplayLicense=', 'FinishMessage=',
    `TargetName=${saida}`,
    `FriendlyName=${nome}`,
    `AppLaunched=powershell.exe -NoProfile -ExecutionPolicy Bypass -File ${script}`,
    'PostInstallCmd=<None>', 'AdminQuietInstCmd=', 'UserQuietInstCmd=',
    ...arquivos.map((a, i) => `FILE${i}="${basename(a)}"`),
    '[SourceFiles]', `SourceFiles0=${stage}\\`,
    '[SourceFiles0]', ...arquivos.map((_, i) => `%FILE${i}%=`),
  ];
  writeFileSync(sed, linhas.join('\r\n') + '\r\n');
  rmSync(saida, { force: true });
  execFileSync(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'iexpress.exe'), ['/N', '/Q', sed], { stdio: 'inherit' });
  if (!existsSync(saida)) throw new Error('O IExpress não gerou o ' + basename(saida));
}

function gerarDesinstalador() {
  rmSync(STAGE_DES, { recursive: true, force: true });
  mkdirSync(STAGE_DES, { recursive: true });
  copyFileSync(join(RAIZ, 'instalador', 'desinstalar-sipre.ps1'), join(STAGE_DES, 'desinstalar.ps1'));
  copyFileSync(join(RAIZ, 'instalador', 'funcoes-atualizacao.ps1'), join(STAGE_DES, 'funcoes-atualizacao.ps1'));
  gerarExe([join(STAGE_DES, 'desinstalar.ps1'), join(STAGE_DES, 'funcoes-atualizacao.ps1')], {
    stage: STAGE_DES, saida: SAIDA_DES, pergunta: 'Remover o SIPRE deste computador por completo (programa, dados e backups)?',
    nome: `SIPRE - desinstalador ${versao}`, script: 'desinstalar.ps1',
  });
  rmSync(STAGE_DES, { recursive: true, force: true });
}

try {
  mkdirSync(DIST, { recursive: true });
  const node = await obterNode();
  const zip = montarApp();
  copyFileSync(join(RAIZ, 'instalador', 'instalar-retirada.ps1'), join(STAGE, 'instalar-retirada.ps1'));
  copyFileSync(join(RAIZ, 'instalador', 'funcoes-atualizacao.ps1'), join(STAGE, 'funcoes-atualizacao.ps1'));
  copyFileSync(node, join(STAGE, basename(node)));
  const arquivos = [zip, join(STAGE, 'instalar-retirada.ps1'), join(STAGE, 'funcoes-atualizacao.ps1'), join(STAGE, basename(node))];
  // Licenciador e chaves de backup embutidos (npm run instalador:configurar), vindos do config.json
  const cfgLocal = existsSync(join(RAIZ, 'config.json')) ? JSON.parse(readFileSync(join(RAIZ, 'config.json'), 'utf8')) : {};
  const emb = montarEmbutido(cfgLocal);
  if (emb) {
    writeFileSync(join(STAGE, 'embutido.json'), JSON.stringify(emb));
    arquivos.push(join(STAGE, 'embutido.json'));
    console.log(`Embutido: ${cfgLocal.instalador.licenca ? 'licenciador "' + cfgLocal.instalador.licenca.licenciadorLogin + '"' : ''}${cfgLocal.instalador.backup ? ' + chaves de backup' : ''}${cfgLocal.instalador.email?.manterAtivaPara ? ' + e-mail semanal SMTP (' + cfgLocal.instalador.email.manterAtivaPara + ')' : ''}`);
  } else {
    console.log('Sem licenciador embutido (as perguntas serão feitas na instalação). Para embutir: npm run instalador:configurar');
  }
  gerarExe(arquivos);
  rmSync(STAGE, { recursive: true, force: true });
  console.log(`\nInstalador gerado: ${SAIDA}`);
  console.log(`  Tamanho: ${mb(statSync(SAIDA).size)} · SHA-256: ${sha256(SAIDA)}`);
  gerarDesinstalador();
  console.log(`Desinstalador gerado: ${SAIDA_DES} (${mb(statSync(SAIDA_DES).size)})`);
  console.log('  Leve este único arquivo para a máquina nova e dê dois cliques.');
} catch (e) {
  console.error('Falha ao gerar o instalador:', e.message);
  process.exit(1);
}
