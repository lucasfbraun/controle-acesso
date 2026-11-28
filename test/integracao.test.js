// Testes de integração: sobem um servidor isolado (banco, configuração e pastas temporários, sem leitor real)
// e exercitam a API como o admin, a portaria e o licenciador fariam.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { scryptSync, randomBytes, generateKeyPairSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = mkdtempSync(join(tmpdir(), 'retirada-teste-'));
const DADOS = join(TMP, 'dados');
const PASTA_BACKUP = join(TMP, 'backups');
const PORTA = 39000 + Math.floor(Math.random() * 900);
const B = `http://127.0.0.1:${PORTA}`;
const SENHA_ADMIN = 'senha-inicial-teste';
const SENHA_LIC = 'licenciador-teste-123';
const SENHA_BACKUP = 'backup-teste-123';
const FOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==';
let servidor;

const hash = (s) => { const sal = randomBytes(16); return `scrypt:${sal.toString('hex')}:${scryptSync(s, sal, 64).toString('hex')}`; };

function cliente() {
  let ck = '';
  return async (metodo, url, corpo, cab = {}) => {
    const bin = Buffer.isBuffer(corpo);
    const r = await fetch(B + url, { method: metodo, headers: { ...(bin ? {} : { 'Content-Type': 'application/json' }), Cookie: ck, ...cab },
      body: corpo === undefined ? undefined : bin ? corpo : JSON.stringify(corpo) });
    const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, corpo: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
}

before(async () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: SENHA_BACKUP } });
  writeFileSync(join(TMP, 'config.json'), JSON.stringify({
    admin: { senha: SENHA_ADMIN },
    licenca: { segredo: randomBytes(32).toString('base64url'), licenciadorLogin: 'licenciador', licenciadorSenhaHash: hash(SENHA_LIC) },
    backup: { chavePublica: publicKey, chavePrivada: privateKey },
    cripto: { chave: randomBytes(32).toString('base64') },
  }));
  servidor = spawn(process.execPath, ['--no-warnings=ExperimentalWarning', join(RAIZ, 'src', 'server.js')],
    { env: { ...process.env, DIR_DADOS: DADOS, CONFIG: join(TMP, 'config.json'), PORTA: String(PORTA) }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { await fetch(B + '/api/identidade'); return; } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  throw new Error('servidor de teste não subiu');
});

after(() => {
  servidor?.kill();
  try { rmSync(TMP, { recursive: true, force: true }); } catch {}
});

const adm = cliente(), port = cliente(), lic = cliente();
let idPortaria;

test('login, troca obrigatória da senha inicial e permissões', async () => {
  assert.equal((await adm('GET', '/api/fila')).status, 401, 'sem login');
  assert.equal((await adm('POST', '/api/login', { login: 'admin', senha: 'errada' })).status, 401);
  assert.equal((await adm('POST', '/api/login', { login: 'admin', senha: SENHA_ADMIN })).status, 200);
  const eu = (await adm('GET', '/api/eu')).corpo;
  assert.equal(eu.trocarSenha, true, 'senha inicial exige troca');
  const bloqueado = await adm('GET', '/api/turmas');
  assert.equal(bloqueado.status, 403);
  assert.equal(bloqueado.corpo.codigo, 'trocar_senha');
  assert.equal((await adm('POST', '/api/eu/senha', { atual: SENHA_ADMIN, nova: SENHA_ADMIN })).status, 400, 'não pode repetir a senha');
  assert.equal((await adm('POST', '/api/eu/senha', { atual: SENHA_ADMIN, nova: 'nova-senha-admin' })).status, 200);
  assert.equal((await adm('GET', '/api/eu')).corpo.trocarSenha, false);
  assert.equal((await adm('GET', '/api/turmas')).status, 200);

  const perfis = (await adm('GET', '/api/perfis')).corpo;
  idPortaria = perfis.find((p) => p.nome === 'Portaria').id;
  assert.ok(perfis.find((p) => p.nome === 'Administrador').permissoes.includes('backup'));
  assert.equal((await adm('POST', '/api/usuarios', { nome: 'Porteiro', login: 'porteiro', senha: 'porteiro1', perfil_id: idPortaria })).status, 200);
  await port('POST', '/api/login', { login: 'porteiro', senha: 'porteiro1' });
  assert.equal((await port('GET', '/api/fila')).corpo.codigo, 'trocar_senha', 'senha definida pelo admin exige troca');
  await port('POST', '/api/eu/senha', { atual: 'porteiro1', nova: 'porteiro2' });
  assert.equal((await port('GET', '/api/fila')).status, 200);
  assert.equal((await port('GET', '/api/alunos')).status, 403, 'portaria sem cadastros');
  assert.equal((await port('GET', '/api/backup')).status, 403, 'portaria sem backup');
});

test('cadastros, fila de retirada e quem confirmou a entrega', async () => {
  await adm('POST', '/api/turmas', { nome: '2º Ano B' });
  await adm('POST', '/api/alunos', { nome: 'Ana', turma_id: 1 });
  const resp = (await adm('POST', '/api/responsaveis', { nome: 'Maria', foto: FOTO, alunos: [1], consentimento: true })).corpo;
  const lista = (await adm('GET', '/api/responsaveis')).corpo;
  assert.ok(lista[0].consentimento_em, 'consentimento LGPD registrado');
  await adm('POST', `/api/simular/${resp.id}`);
  const fila = (await port('GET', '/api/fila')).corpo;
  assert.equal(fila.aguardando.length, 1);
  assert.equal((await port('POST', `/api/fila/${fila.aguardando[0].id}/entregar`, { observacao: 'ok' })).status, 200);
  assert.equal((await port('GET', '/api/fila')).corpo.entregues[0].entregue_por_nome, 'Porteiro');

  const func = (await adm('POST', '/api/funcionarios', { nome: 'Professora', cargo: 'Professor(a)', foto: FOTO })).corpo;
  assert.equal((await adm('POST', `/api/simular/${func.id}`)).status, 404, 'funcionário não entra na fila');
  assert.equal((await adm('GET', '/api/responsaveis')).corpo.length, 1, 'funcionário fora da lista de responsáveis');
  assert.equal((await adm('POST', `/api/funcionarios/${func.id}/ativo`, { ativo: false })).status, 200);
  assert.equal((await adm('GET', '/api/funcionarios')).corpo[0].ativo, 0);
});

test('licenças e dispositivos', async () => {
  await lic('POST', '/api/login', { login: 'licenciador', senha: SENHA_LIC });
  assert.equal((await adm('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01' })).status, 403);
  const tokens = (await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01', cliente: 'Teste' })).corpo;
  assert.equal(tokens.length, 1);
  const disp = { nome: 'Leitor teste', modelo: 'SS 3531 MF Lite', ip: '192.0.2.10', porta: 80, usuario: 'admin', senha: 'x' };
  assert.equal((await adm('POST', '/api/dispositivos', disp)).status, 400, 'sem licença');
  assert.equal((await adm('POST', '/api/licencas', { token: tokens[0].token.slice(0, -2) + 'xx' })).status, 400, 'token adulterado');
  assert.equal((await adm('POST', '/api/licencas', { token: tokens[0].token })).status, 200);
  assert.equal((await adm('POST', '/api/licencas', { token: tokens[0].token })).status, 400, 'uso único');
  assert.equal((await adm('POST', '/api/dispositivos', { ...disp, modelo: 'SS 7530 FACE' })).status, 400, 'modelo não homologado');
  const d = (await adm('POST', '/api/dispositivos', disp)).corpo;
  const lista = (await adm('GET', '/api/dispositivos')).corpo;
  assert.equal(lista.licencas.emUso, 1);
  assert.ok(!('senha' in lista.dispositivos[0]), 'senha não exposta');
  const db = new DatabaseSync(join(DADOS, 'escola.db'));
  assert.match(db.prepare('SELECT senha FROM dispositivos').get().senha, /^enc1:/, 'senha do leitor cifrada no banco');
  db.close();
  await adm('DELETE', `/api/dispositivos/${d.id}`);
  assert.equal((await adm('GET', '/api/licencas')).corpo.resumo.disponiveis, 1, 'excluir devolve a licença');
});

test('retenção de dados (LGPD) e aviso nos relatórios', async () => {
  const db = new DatabaseSync(join(DADOS, 'escola.db'));
  db.prepare("INSERT INTO eventos (utc, user_id, liberado, origem) VALUES (?, '1', 1, 'teste')").run(Math.floor(Date.now() / 1000) - 400 * 86400);
  db.prepare("INSERT INTO fila_retirada (responsavel_id, chegada) VALUES (1, '2020-01-01 10:00:00')").run();
  db.close();
  const r = (await adm('PUT', '/api/retencao', { mesesHistorico: 12, diasFotosEventos: 30 })).corpo;
  assert.ok(r.ultimoResultado.eventos >= 1 && r.ultimoResultado.retiradas >= 1, 'registros antigos eliminados');
  assert.match(r.texto, /12 meses/);
  assert.equal((await adm('PUT', '/api/retencao', { mesesHistorico: 0 })).status, 400);
  const x = await adm('GET', '/api/relatorio/acessos.xlsx?inicio=2020-01-01&fim=2099-01-01');
  assert.equal(x.status, 200);
  assert.ok(x.corpo.length > 1000, 'planilha gerada');
});

test('backup criptografado e importação pelo licenciador', async () => {
  await adm('PUT', '/api/backup', { pasta: PASTA_BACKUP, manter: 5 });
  const b = (await adm('POST', '/api/backup/agora')).corpo;
  const arquivo = readFileSync(join(PASTA_BACKUP, b.arquivo));
  assert.ok(!arquivo.includes(Buffer.from('Maria')), 'conteúdo ilegível');
  await adm('POST', '/api/turmas', { nome: 'Turma criada depois do backup' });
  assert.equal((await adm('POST', '/api/licenciador/importar', arquivo, { 'X-Senha-Backup': Buffer.from(SENHA_BACKUP).toString('base64') })).status, 403, 'admin não importa');
  assert.equal((await lic('POST', '/api/licenciador/importar', arquivo, { 'X-Senha-Backup': Buffer.from('errada').toString('base64') })).status, 401);
  const imp = await lic('POST', '/api/licenciador/importar', arquivo, { 'X-Senha-Backup': Buffer.from(SENHA_BACKUP).toString('base64') });
  assert.equal(imp.status, 200);
  assert.ok(existsSync(join(PASTA_BACKUP, imp.corpo.backupSeguranca)), 'backup de segurança antes de importar');
  await adm('POST', '/api/login', { login: 'admin', senha: 'nova-senha-admin' });
  assert.equal((await adm('GET', '/api/turmas')).corpo.length, 1, 'dados restaurados');
  assert.ok(readdirSync(PASTA_BACKUP).length >= 2);
});
