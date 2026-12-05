// Configura o licenciamento no config.json desta instalação (arquivo fora do git).
//
// Fornecedor (sua máquina) — cria o par de chaves Ed25519 se ainda não existir e mostra a chave pública:
//   npm run licenca:configurar -- --chaves
//   npm run licenca:configurar -- <login> <senha>              (também define o acesso de licenciador)
// Escola — só a chave PÚBLICA do fornecedor (confere tokens, não gera):
//   npm run licenca:configurar -- <login> <senha> <chavePublica ed25519:...>
// Legado — instalação antiga com segredo HMAC (tokens CA1):
//   npm run licenca:configurar -- <login> <senha> <segredo>
//
// A chave PRIVADA nunca sai da máquina do fornecedor: quem a tiver emite tokens e atualizações.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scryptSync, randomBytes } from 'node:crypto';
import { gerarParDeChaves, ehChavePublica, publicaDaPrivada } from '../src/licenca-cripto.js';

const caminho = process.env.CONFIG || join(dirname(fileURLToPath(import.meta.url)), '..', 'config.json');
const cfg = existsSync(caminho) ? JSON.parse(readFileSync(caminho, 'utf8')) : {};
const salvar = () => writeFileSync(caminho, JSON.stringify(cfg, null, 2) + '\n');
cfg.licenca = cfg.licenca || {};

function garantirChaves() {
  if (cfg.licenca.chavePrivada) {
    cfg.licenca.chavePublica = publicaDaPrivada(cfg.licenca.chavePrivada);
    return false;
  }
  Object.assign(cfg.licenca, gerarParDeChaves());
  return true;
}

if (process.argv[2] === '--chaves') {
  const nova = garantirChaves();
  salvar();
  console.log(nova ? 'Par de chaves Ed25519 criado em config.json → licenca.' : 'Par de chaves Ed25519 já existia (mantido).');
  console.log(`\n  Chave PÚBLICA (vai para as escolas e instaladores):\n  ${cfg.licenca.chavePublica}\n`);
  console.log('  A chave PRIVADA (licenca.chavePrivada) assina tokens e atualizações: faça cópia segura do config.json');
  console.log('  e nunca a copie para a máquina de uma escola. Reinicie o servidor para aplicar.');
  process.exit(0);
}

// Também aceita LIC_LOGIN / LIC_SENHA / LIC_CHAVE (ou LIC_SEGREDO) no ambiente (usado pelos instaladores).
const [login = process.env.LIC_LOGIN, senha = process.env.LIC_SENHA, chave = process.env.LIC_CHAVE || process.env.LIC_SEGREDO || undefined] = process.argv.slice(2);
if (!login || !senha) {
  console.error('Uso: npm run licenca:configurar -- --chaves | <login> <senha> [chavePublica ed25519:... | segredo legado]');
  process.exit(1);
}
if (senha.length < 8) { console.error('Use uma senha com pelo menos 8 caracteres.'); process.exit(1); }

const sal = randomBytes(16);
cfg.licenca.licenciadorLogin = login;
cfg.licenca.licenciadorSenhaHash = `scrypt:${sal.toString('hex')}:${scryptSync(senha, sal, 64).toString('hex')}`;
let modo;
if (!chave) { garantirChaves(); modo = 'fornecedor (gera tokens)'; }
else if (ehChavePublica(chave)) {
  if (cfg.licenca.chavePrivada && publicaDaPrivada(cfg.licenca.chavePrivada) !== chave.trim()) { console.error('Esta instalação já tem outra chave privada; não misture chaves.'); process.exit(1); }
  cfg.licenca.chavePublica = chave.trim(); modo = 'escola (só confere tokens)';
} else { cfg.licenca.segredo = chave; modo = 'legado (HMAC/CA1)'; }
salvar();
console.log(`Licenciamento configurado em ${caminho}`);
console.log(`  Licenciador: ${login} · modo: ${modo}`);
if (cfg.licenca.chavePublica) console.log(`  Chave pública: ${cfg.licenca.chavePublica}`);
console.log('Reinicie o servidor para aplicar.');
