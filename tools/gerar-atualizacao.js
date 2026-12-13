// Gera o pacote de atualização assinado: dist/SIPRE-Atualizacao-<versão>-<data>.sipre
//
// Uso (máquina do fornecedor, com licenca.chavePrivada no config.json):  npm run atualizacao:gerar
//
// Leve o arquivo à escola (pendrive, e-mail, acesso remoto) e envie em Admin → Diagnóstico → Atualizar sistema.
// O sistema da escola só aceita pacotes assinados por esta chave e mais novos que o instalado.
// Para mudanças que exigem root (ex.: unidade systemd nova), inclua instalador/linux/pos-atualizacao.sh:
// ele vai no pacote como linux/pos-atualizacao.sh e roda como root depois da troca.
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { montarPacote } from '../src/atualizacao-formato.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = existsSync(join(RAIZ, 'config.json')) ? JSON.parse(readFileSync(join(RAIZ, 'config.json'), 'utf8')) : {};
if (!cfg.licenca?.chavePrivada) { console.error('Sem chave privada (config.json → licenca.chavePrivada). Rode: npm run licenca:configurar -- --chaves'); process.exit(1); }
const versao = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;
const build = new Date().toISOString().replace(/\.\d+Z$/, 'Z');

/** Arquivos do programa (mesma seleção dos instaladores). */
export function arquivosDoPrograma(raiz = RAIZ, { buildInfo } = {}) {
  const m = new Map();
  const add = (abs, rel) => m.set(rel.split('\\').join('/'), readFileSync(abs));
  const pasta = (p) => { for (const f of readdirSync(join(raiz, p))) { const abs = join(raiz, p, f); if (statSync(abs).isDirectory()) pasta(join(p, f)); else add(abs, join(p, f)); } };
  for (const p of ['src', 'public', 'tools']) pasta(p);
  for (const f of ['package.json', 'config.example.json', 'README.md']) add(join(raiz, f), f);
  for (const f of readdirSync(join(raiz, 'docs')).filter((x) => x.endsWith('.md') && !['BLINDAGEM.md', 'GUIA-INSTALACAO.md'].includes(x))) add(join(raiz, 'docs', f), `docs/${f}`);
  const lf = (abs) => Buffer.from(readFileSync(abs, 'utf8').replace(/\r\n/g, '\n'));
  for (const s of readdirSync(join(raiz, 'instalador', 'linux')).filter((x) => x.endsWith('.sh'))) m.set(`linux/${s}`, lf(join(raiz, 'instalador', 'linux', s)));
  m.set('linux/sipre.png', readFileSync(join(raiz, 'public', 'img', 'sipre-logo-claro.png')));
  if (buildInfo) m.set('BUILD', Buffer.from(JSON.stringify(buildInfo)));
  return m;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // Toda entrega precisa de versão nova com novidades registradas (src/novidades.js)
  { const { NOVIDADES } = await import('../src/novidades.js');
    if (NOVIDADES[0]?.versao !== versao) { console.error(`Versão ${versao} (package.json) sem novidades em src/novidades.js. Suba a versão e registre as novidades antes de gerar o pacote.`); process.exit(1); } }
  
  const arquivos = arquivosDoPrograma(RAIZ, { buildInfo: { versao, build } });
  const pacote = montarPacote({ versao, build, arquivos }, cfg.licenca.chavePrivada);
  mkdirSync(join(RAIZ, 'dist'), { recursive: true });
  const saida = join(RAIZ, 'dist', `SIPRE-Atualizacao-${versao}-${build.slice(0, 16).replace(/[-:T]/g, '')}.sipre`);
  writeFileSync(saida, pacote);
  console.log(`Pacote de atualização: ${relative(RAIZ, saida)}`);
  console.log(`  versão ${versao} · build ${build} · ${arquivos.size} arquivos · ${(pacote.length / 1024 / 1024).toFixed(1)} MB`);
  console.log('  Envie em Admin → Diagnóstico → Atualizar sistema (a escola só aceita pacotes assinados por você).');
}
