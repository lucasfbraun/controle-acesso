// Licenciador entre reinícios e importações: troca de login, backup de outra instalação e conflito de login com a escola.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { scryptSync, randomBytes, generateKeyPairSync } from 'node:crypto';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = mkdtempSync(join(tmpdir(), 'retirada-lic-'));
const DADOS = join(TMP, 'dados');
const PORTA = 39900 + Math.floor(Math.random() * 90);
const B = `http://127.0.0.1:${PORTA}`;
const SENHA_BACKUP = 'backup-teste-123';
const hash = (s) => { const sal = randomBytes(16); return `scrypt:${sal.toString('hex')}:${scryptSync(s, sal, 64).toString('hex')}`; };
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: SENHA_BACKUP } });
const segredo = randomBytes(32).toString('base64url');
let srv;

async function subir(login, senha) {
  if (srv) { srv.kill(); await new Promise((r) => srv.once('exit', r)); }
  writeFileSync(join(TMP, 'config.json'), JSON.stringify({
    admin: { senha: 'inicial-123' }, licenca: { segredo, licenciadorLogin: login, licenciadorSenhaHash: hash(senha) },
    backup: { chavePublica: publicKey, chavePrivada: privateKey }, cripto: { chave: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=' },
  }));
  srv = spawn(process.execPath, ['--no-warnings=ExperimentalWarning', join(RAIZ, 'src', 'server.js')],
    { env: { ...process.env, DIR_DADOS: DADOS, CONFIG: join(TMP, 'config.json'), PORTA: String(PORTA) }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await fetch(B + '/api/identidade'); return; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  throw new Error('servidor não subiu');
}
function cliente() {
  let ck = '';
  return async (m, u, b, cab = {}) => {
    const bin = Buffer.isBuffer(b);
    const r = await fetch(B + u, { method: m, headers: { ...(bin ? {} : { 'Content-Type': 'application/json' }), Cookie: ck, ...cab }, body: b === undefined ? undefined : bin ? b : JSON.stringify(b) });
    const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0];
    return { status: r.status, corpo: await r.json().catch(() => ({})) };
  };
}
after(async () => { srv?.kill(); try { rmSync(TMP, { recursive: true, force: true }); } catch {} });

test('[F06] [F26] licenciador: troca de login revoga o antigo, backup não ressuscita e não sequestra usuário da escola', async () => {
  await subir('licA', 'senha-licA-1');
  const adm = cliente(), licA = cliente();
  await adm('POST', '/api/login', { login: 'admin', senha: 'inicial-123' });
  await adm('POST', '/api/eu/senha', { atual: 'inicial-123', nova: 'admin-nova-1' });
  assert.equal((await licA('POST', '/api/login', { login: 'licA', senha: 'senha-licA-1' })).status, 200);
  await licA('POST', '/api/licenciador/tokens', { quantidade: 2, vencimento: '2099-01-01' });
  const perfil = (await adm('GET', '/api/perfis')).corpo.find((p) => p.nome === 'Portaria').id;
  await adm('POST', '/api/usuarios', { nome: 'Suporte da escola', login: 'suporte', senha: 'escola-123', perfil_id: perfil });
  await adm('PUT', '/api/backup', { pasta: join(TMP, 'bk') });
  const bk = (await adm('POST', '/api/backup/agora')).corpo;

  // 1. troca do login do licenciador na configuração
  await subir('licB', 'senha-licB-1');
  assert.equal((await cliente()('POST', '/api/login', { login: 'licA', senha: 'senha-licA-1' })).status, 401, 'login antigo revogado');
  const licB = cliente();
  assert.equal((await licB('POST', '/api/login', { login: 'licB', senha: 'senha-licB-1' })).status, 200);
  assert.equal((await licB('GET', '/api/licenciador/tokens')).corpo.length, 2, 'histórico de tokens preservado');

  // 2. importar backup (que contém o licA) não traz o licA de volta nem apaga o histórico de tokens
  await licB('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01' });
  const arq = readFileSync(join(TMP, 'bk', bk.arquivo));
  assert.equal((await licB('POST', '/api/licenciador/importar', arq, { 'X-Senha-Backup': Buffer.from(SENHA_BACKUP).toString('base64') })).status, 200);
  assert.equal((await cliente()('POST', '/api/login', { login: 'licA', senha: 'senha-licA-1' })).status, 401, 'backup não ressuscita o licA');
  const licB2 = cliente();
  assert.equal((await licB2('POST', '/api/login', { login: 'licB', senha: 'senha-licB-1' })).status, 200, 'licenciador atual continua');
  assert.equal((await licB2('GET', '/api/licenciador/tokens')).corpo.length, 3, 'tokens gerados aqui não são sobrescritos');

  // 3. login configurado igual ao de um usuário da escola: o usuário da escola não é tomado
  await subir('suporte', 'senha-lic-xyz');
  const esc = cliente();
  assert.equal((await esc('POST', '/api/login', { login: 'suporte', senha: 'escola-123' })).status, 200, 'usuário da escola continua com a senha dele');
  assert.equal((await cliente()('POST', '/api/login', { login: 'suporte', senha: 'senha-lic-xyz' })).status, 401, 'licenciador não foi criado sobre ele');
  const adm2 = cliente();
  await adm2('POST', '/api/login', { login: 'admin', senha: 'admin-nova-1' });
  assert.ok((await adm2('GET', '/api/usuarios')).corpo.some((u) => u.login === 'suporte'), 'continua visível para a escola');
});
