// Gera tokens de licença na máquina do FORNECEDOR, sem servidor rodando (usa licenca.chavePrivada do config.json).
//
//   npm run licenca:token -- --vencimento 2027-12-31 [--cliente "Colégio X"] [--instalacao 1A2B-3C4D-5E6F-7A8B]
//                            [--serie OBZ0009400521] [--quantidade 1]
//
// --instalacao: código mostrado na escola em Admin → Dispositivos → Inserir token (o token só vale naquela máquina)
// --serie:      número de série do leitor (o token só libera aquele leitor)
// Os tokens gerados aqui não aparecem no histórico do /licenciador (anote-os).
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { criarToken, normalizarInstalacao, normalizarSerie } from '../src/licenca-cripto.js';

const caminho = process.env.CONFIG || join(dirname(fileURLToPath(import.meta.url)), '..', 'config.json');
const cfg = existsSync(caminho) ? JSON.parse(readFileSync(caminho, 'utf8')) : {};
const priv = cfg.licenca?.chavePrivada;
if (!priv) { console.error('Sem chave privada em config.json → licenca.chavePrivada. Rode: npm run licenca:configurar -- --chaves'); process.exit(1); }

const args = {}; const a = process.argv.slice(2);
for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) args[a[i].slice(2)] = a[i + 1] ?? '';
const hoje = new Date().toLocaleDateString('sv-SE');
try {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(args.vencimento || '')) throw new Error('Informe --vencimento AAAA-MM-DD');
  if (args.vencimento < hoje) throw new Error('O vencimento não pode ser no passado');
  const qtd = Number(args.quantidade || 1);
  if (!Number.isInteger(qtd) || qtd < 1 || qtd > 100) throw new Error('--quantidade entre 1 e 100');
  const m = args.instalacao ? normalizarInstalacao(args.instalacao) : null;
  const s = args.serie ? normalizarSerie(args.serie) : null;
  if (s && qtd > 1) throw new Error('Com --serie, gere 1 token por vez');
  const c = String(args.cliente || '').trim().slice(0, 60);
  for (let n = 0; n < qtd; n++) {
    const payload = { i: randomBytes(6).toString('hex'), v: args.vencimento, e: hoje, ...(c ? { c } : {}), ...(m ? { m } : {}), ...(s ? { s } : {}) };
    console.log(criarToken(payload, priv));
  }
  console.error(`\n${qtd} token(s) até ${args.vencimento}${c ? ' · ' + c : ''}${m ? ' · instalação ' + m : ''}${s ? ' · leitor ' + s : ''}`);
} catch (e) { console.error(e.message); process.exit(1); }
