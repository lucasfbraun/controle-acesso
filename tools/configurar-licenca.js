// Configura o licenciamento no config.json desta instalação (arquivo fora do git).
//
// Uso (máquina do fornecedor, primeira vez — gera chave nova):
//   npm run licenca:configurar -- <login> <senha>
// Uso (instalação de escola — reutiliza a chave do fornecedor para os tokens valerem):
//   npm run licenca:configurar -- <login> <senha> <segredo>
//
// O segredo assina os tokens. Guarde-o com segurança e nunca o publique no repositório.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scryptSync, randomBytes } from 'node:crypto';

// Também aceita LIC_LOGIN / LIC_SENHA / LIC_SEGREDO no ambiente (usado pelo instalar.bat).
const [login = process.env.LIC_LOGIN, senha = process.env.LIC_SENHA, segredoInformado = process.env.LIC_SEGREDO || undefined] = process.argv.slice(2);
if (!login || !senha) {
  console.error('Uso: npm run licenca:configurar -- <login> <senha> [segredo existente]');
  process.exit(1);
}
if (senha.length < 8) { console.error('Use uma senha com pelo menos 8 caracteres.'); process.exit(1); }

const caminho = process.env.CONFIG || join(dirname(fileURLToPath(import.meta.url)), '..', 'config.json');
const cfg = existsSync(caminho) ? JSON.parse(readFileSync(caminho, 'utf8')) : {};
const sal = randomBytes(16);
const segredo = segredoInformado || cfg.licenca?.segredo || randomBytes(32).toString('base64url');
cfg.licenca = {
  segredo,
  licenciadorLogin: login,
  licenciadorSenhaHash: `scrypt:${sal.toString('hex')}:${scryptSync(senha, sal, 64).toString('hex')}`,
};
writeFileSync(caminho, JSON.stringify(cfg, null, 2) + '\n');
console.log(`Licenciamento configurado em ${caminho}`);
console.log(`  Licenciador: ${login}`);
console.log('  Chave de assinatura em licenca.segredo (copie a mesma chave para as instalações das escolas).');
console.log('Reinicie o servidor para aplicar.');
