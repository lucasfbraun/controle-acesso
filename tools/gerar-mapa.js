// Gera docs/FUNCIONALIDADES.md a partir de src/funcionalidades.js e dos títulos dos testes.
// Uso: npm run mapa:gerar
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FUNCIONALIDADES } from '../src/funcionalidades.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const textoTestes = readdirSync(join(RAIZ, 'test')).filter((f) => f.endsWith('.test.js'))
  .map((f) => readFileSync(join(RAIZ, 'test', f), 'utf8')).join('\n');
const titulos = [...textoTestes.matchAll(/test\('([^']+)'/g)].map((m) => m[1]);

let md = `# Mapa de funcionalidades

Gerado por \`npm run mapa:gerar\` a partir de \`src/funcionalidades.js\`. Cada funcionalidade tem um código (Fxx)
usado no título dos testes automatizados. Para executar os testes: **Admin → Diagnóstico → Executar testes** ou \`npm test\`.

Total: **${FUNCIONALIDADES.length} funcionalidades**, ${titulos.length} testes.
`;
for (const modulo of [...new Set(FUNCIONALIDADES.map((f) => f.modulo))]) {
  md += `\n## ${modulo}\n\n| Código | Funcionalidade | Onde | Permissão | Testes |\n|---|---|---|---|---|\n`;
  for (const f of FUNCIONALIDADES.filter((x) => x.modulo === modulo)) {
    const ts = titulos.filter((t) => t.includes(`[${f.id}]`)).map((t) => t.replace(/\[F\d+\]\s*/g, '')).join('<br>') || '—';
    md += `| ${f.id} | **${f.nome}** — ${f.descricao} | ${f.onde} | \`${f.permissao}\` | ${ts} |\n`;
  }
}
writeFileSync(join(RAIZ, 'docs', 'FUNCIONALIDADES.md'), md);
console.log(`docs/FUNCIONALIDADES.md gerado (${FUNCIONALIDADES.length} funcionalidades, ${titulos.length} testes).`);
