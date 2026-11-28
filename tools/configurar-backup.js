// Gera o par de chaves de backup desta instalação e grava em config.json → backup (arquivo fora do git).
//
// Uso:  npm run backup:configurar -- <senha>
//
// A chave privada fica protegida pela senha (PKCS#8 + AES-256) e vai dentro de cada backup.
// O servidor guarda apenas a chave pública e a privada protegida — nunca a senha.
// Para importar um backup, em qualquer instalação, basta informar a mesma senha.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateKeyPairSync } from 'node:crypto';

// Também aceita BK_SENHA no ambiente (usado pelo instalar.bat).
const [senha = process.env.BK_SENHA] = process.argv.slice(2);
if (!senha || senha.length < 8) {
  console.error('Uso: npm run backup:configurar -- <senha>   (mínimo 8 caracteres)');
  process.exit(1);
}
const caminho = process.env.CONFIG || join(dirname(fileURLToPath(import.meta.url)), '..', 'config.json');
const cfg = existsSync(caminho) ? JSON.parse(readFileSync(caminho, 'utf8')) : {};
const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 3072,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: senha },
});
cfg.backup = { chavePublica: publicKey, chavePrivada: privateKey };
writeFileSync(caminho, JSON.stringify(cfg, null, 2) + '\n');
console.log(`Chaves de backup geradas em ${caminho}.`);
console.log('Guarde a senha: sem ela nenhum backup pode ser importado. Reinicie o servidor para aplicar.');
