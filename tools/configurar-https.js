// Gera um certificado HTTPS autoassinado para a rede local (Windows) e configura o servidor.
//
// Uso:  npm run https:configurar            (porta HTTPS padrão 3443)
//       npm run https:configurar -- 8443    (outra porta)
//
// Por que: navegadores só liberam a câmera (cadastro de foto pela webcam) em https:// ou em localhost.
// O certificado vale para o nome deste computador e para os IPs atuais da rede.
// Para os navegadores dos outros computadores não mostrarem aviso, instale neles o arquivo
// data/https/servidor.cer em "Autoridades de Certificação Raiz Confiáveis" (ver docs/INSTALACAO.md).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostname, networkInterfaces, platform } from 'node:os';
import { randomBytes } from 'node:crypto';

if (platform() !== 'win32') { console.error('Este script usa o PowerShell do Windows (New-SelfSignedCertificate).'); process.exit(1); }

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const porta = Number(process.argv[2]) || 3443;
const dir = join(RAIZ, 'data', 'https');
mkdirSync(dir, { recursive: true });
const pfx = join(dir, 'servidor.pfx');
const cer = join(dir, 'servidor.cer');
const senha = randomBytes(18).toString('base64url');

const nome = hostname();
const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4').map((i) => i.address);
const san = [`DNS=${nome}`, 'DNS=localhost', ...ips.map((ip) => `IPAddress=${ip}`)].join('&');

const ps = `
$ErrorActionPreference = 'Stop'
$cert = New-SelfSignedCertificate -Subject 'CN=Retirada Escolar (${nome})' -FriendlyName 'Retirada Escolar - rede local' \`
  -CertStoreLocation 'Cert:\\CurrentUser\\My' -KeyExportPolicy Exportable -KeyAlgorithm RSA -KeyLength 2048 \`
  -NotAfter (Get-Date).AddYears(5) -TextExtension @('2.5.29.17={text}${san}', '2.5.29.37={text}1.3.6.1.5.5.7.3.1')
$senha = ConvertTo-SecureString -String $env:SENHA_PFX -Force -AsPlainText
Export-PfxCertificate -Cert $cert -FilePath '${pfx}' -Password $senha | Out-Null
Export-Certificate -Cert $cert -FilePath '${cer}' | Out-Null
Remove-Item -Path ("Cert:\\CurrentUser\\My\\" + $cert.Thumbprint)
Write-Output $cert.Thumbprint
`;
let digital;
try {
  digital = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { env: { ...process.env, SENHA_PFX: senha }, encoding: 'utf8' }).trim();
} catch (e) {
  console.error('Falha ao gerar o certificado:', e.stderr?.toString() || e.message);
  process.exit(1);
}

const caminhoCfg = process.env.CONFIG || join(RAIZ, 'config.json');
const cfg = existsSync(caminhoCfg) ? JSON.parse(readFileSync(caminhoCfg, 'utf8')) : {};
cfg.https = { porta, pfx: 'data/https/servidor.pfx', senha };
writeFileSync(caminhoCfg, JSON.stringify(cfg, null, 2) + '\n');

console.log(`Certificado gerado (${digital}) para: ${nome}, localhost, ${ips.join(', ')}`);
console.log(`  ${pfx}`);
console.log(`  ${cer}  <- instale nos outros computadores para evitar o aviso do navegador`);
console.log(`HTTPS configurado na porta ${porta}. Reinicie o servidor e acesse https://<ip>:${porta}/admin`);
console.log('Se o IP do computador mudar, gere o certificado de novo.');
