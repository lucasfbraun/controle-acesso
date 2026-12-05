// Define o que os instaladores (.exe e pacote Linux) levam embutido: licenciador e chaves de backup.
// Grava em config.json → instalador (arquivo fora do git). A senha do licenciador vai apenas como hash;
// a senha de backup não é guardada (só protege a chave privada de backup). Do licenciamento, os
// instaladores levam só a CHAVE PÚBLICA desta instalação (config.json → licenca.chavePublica).
//
// Uso:  npm run instalador:configurar -- <login> <senha> [senhaBackup]
//       (ou LIC_LOGIN / LIC_SENHA / BK_SENHA no ambiente)
// Antes, se ainda não tiver as chaves: npm run licenca:configurar -- --chaves
// Depois: npm run instalador:gerar  /  npm run instalador:linux
// Para remover o embutido: npm run instalador:configurar -- --remover
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scryptSync, randomBytes, generateKeyPairSync } from 'node:crypto';

const caminho = process.env.CONFIG || join(dirname(fileURLToPath(import.meta.url)), '..', 'config.json');
const cfg = existsSync(caminho) ? JSON.parse(readFileSync(caminho, 'utf8')) : {};

if (process.argv[2] === '--remover') {
  delete cfg.instalador;
  writeFileSync(caminho, JSON.stringify(cfg, null, 2) + '\n');
  console.log('Nada mais será embutido no instalador.');
  process.exit(0);
}

let args = process.argv.slice(2);
if (args.length === 4) { console.log('Aviso: o segredo (3º parâmetro) não é mais usado; os instaladores levam só a chave pública.'); args = [args[0], args[1], args[3]]; }
const [login = process.env.LIC_LOGIN, senha = process.env.LIC_SENHA, senhaBackup = process.env.BK_SENHA] = args;
if (!login || !senha) {
  console.error('Uso: npm run instalador:configurar -- <login> <senha> [senhaBackup]');
  process.exit(1);
}
if (!cfg.licenca?.chavePublica) { console.error('Sem chave pública Ed25519. Rode antes: npm run licenca:configurar -- --chaves'); process.exit(1); }
if (senha.length < 8) { console.error('Use uma senha de licenciador com pelo menos 8 caracteres.'); process.exit(1); }
if (senhaBackup && senhaBackup.length < 8) { console.error('Use uma senha de backup com pelo menos 8 caracteres.'); process.exit(1); }

const sal = randomBytes(16);
const embutido = {
  licenca: {
    chavePublica: cfg.licenca.chavePublica,
    licenciadorLogin: login,
    licenciadorSenhaHash: `scrypt:${sal.toString('hex')}:${scryptSync(senha, sal, 64).toString('hex')}`,
  },
};
if (senhaBackup) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: senhaBackup },
  });
  embutido.backup = { chavePublica: publicKey, chavePrivada: privateKey };
} else if (cfg.instalador?.backup) {
  embutido.backup = cfg.instalador.backup; // mantém as chaves de backup já embutidas
}
// E-mail semanal que mantém a chave SMTP ativa: mantém o já embutido ou usa o desta instalação (config.json → email)
const manter = cfg.instalador?.email?.manterAtivaPara || cfg.email?.manterAtivaPara;
if (manter) embutido.email = { manterAtivaPara: manter };
cfg.instalador = embutido;
writeFileSync(caminho, JSON.stringify(cfg, null, 2) + '\n');
console.log(`Embutido nos instaladores (config.json → instalador): licenciador "${login}", chave pública${embutido.backup ? ' e chaves de backup' : ''}.`);
console.log('Gere com: npm run instalador:gerar  /  npm run instalador:linux');
