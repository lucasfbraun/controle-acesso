// Define o que o instalador (.exe) leva embutido: licenciador e chaves de backup.
// Grava em config.json → instalador (arquivo fora do git). A senha do licenciador
// vai apenas como hash; a senha de backup não é guardada (só protege a chave privada).
//
// Uso:  npm run instalador:configurar -- <login> <senha> <segredo> [senhaBackup]
//       (ou LIC_LOGIN / LIC_SENHA / LIC_SEGREDO / BK_SENHA no ambiente)
// Depois: npm run instalador:gerar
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

const [login = process.env.LIC_LOGIN, senha = process.env.LIC_SENHA, segredo = process.env.LIC_SEGREDO, senhaBackup = process.env.BK_SENHA] = process.argv.slice(2);
if (!login || !senha || !segredo) {
  console.error('Uso: npm run instalador:configurar -- <login> <senha> <segredo> [senhaBackup]');
  process.exit(1);
}
if (senha.length < 8) { console.error('Use uma senha de licenciador com pelo menos 8 caracteres.'); process.exit(1); }
if (senhaBackup && senhaBackup.length < 8) { console.error('Use uma senha de backup com pelo menos 8 caracteres.'); process.exit(1); }

const sal = randomBytes(16);
const embutido = {
  licenca: {
    segredo,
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
}
// E-mail semanal que mantém a chave SMTP ativa: mantém o já embutido ou usa o desta instalação (config.json → email)
const manter = cfg.instalador?.email?.manterAtivaPara || cfg.email?.manterAtivaPara;
if (manter) embutido.email = { manterAtivaPara: manter };
cfg.instalador = embutido;
writeFileSync(caminho, JSON.stringify(cfg, null, 2) + '\n');
console.log(`Embutido no instalador (config.json → instalador): licenciador "${login}"${senhaBackup ? ' e chaves de backup' : ''}.`);
console.log('Gere o .exe com: npm run instalador:gerar   (o .exe passa a conter a chave de licenciamento: não o distribua publicamente)');
