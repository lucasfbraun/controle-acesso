// Testes de integração: sobem um servidor isolado (banco, configuração e pastas temporários, sem leitor real)
// e exercitam a API como o admin, a portaria e o licenciador fariam.
// O código entre colchetes no título liga o teste à funcionalidade em src/funcionalidades.js.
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
const FOTO_GRANDE = 'data:image/jpeg;base64,' + Buffer.alloc(110 * 1024, 1).toString('base64');
let servidor;

const hash = (s) => { const sal = randomBytes(16); return `scrypt:${sal.toString('hex')}:${scryptSync(s, sal, 64).toString('hex')}`; };
const b64 = (s) => Buffer.from(s).toString('base64');

function cliente() {
  let ck = '';
  const fn = async (metodo, url, corpo, cab = {}) => {
    const bin = Buffer.isBuffer(corpo);
    const r = await fetch(B + url, { method: metodo, headers: { ...(bin ? {} : { 'Content-Type': 'application/json' }), Cookie: ck, ...cab },
      body: corpo === undefined ? undefined : bin ? corpo : JSON.stringify(corpo) });
    const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, corpo: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
  fn.cookie = () => ck;
  return fn;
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
  for (let i = 0; i < 60; i++) {
    try { await fetch(B + '/api/identidade'); return; } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  throw new Error('servidor de teste não subiu');
});

after(() => {
  servidor?.kill();
  try { rmSync(TMP, { recursive: true, force: true }); } catch {}
});

const adm = cliente(), port = cliente(), lic = cliente(), anon = cliente();
const ids = {};

test('[F01] login e logout', async () => {
  assert.equal((await anon('GET', '/api/fila')).status, 401, 'sem login');
  assert.equal((await adm('POST', '/api/login', { login: 'admin', senha: 'errada' })).status, 401);
  assert.equal((await adm('POST', '/api/login', { login: 'ADMIN', senha: SENHA_ADMIN })).status, 200, 'login sem diferenciar maiúsculas');
  const outro = cliente();
  await outro('POST', '/api/login', { login: 'admin', senha: SENHA_ADMIN });
  await outro('POST', '/api/logout');
  assert.equal((await outro('GET', '/api/eu')).status, 401, 'logout encerra a sessão');
});

test('[F02] troca obrigatória da senha inicial', async () => {
  assert.equal((await adm('GET', '/api/eu')).corpo.trocarSenha, true);
  const r = await adm('GET', '/api/turmas');
  assert.equal(r.status, 403);
  assert.equal(r.corpo.codigo, 'trocar_senha');
  assert.equal((await adm('POST', '/api/eu/senha', { atual: SENHA_ADMIN, nova: SENHA_ADMIN })).status, 400, 'não repete a senha');
  assert.equal((await adm('POST', '/api/eu/senha', { atual: SENHA_ADMIN, nova: 'nova-senha-admin' })).status, 200);
  assert.equal((await adm('GET', '/api/turmas')).status, 200);
});

test('[F03] minha conta: troca da própria senha', async () => {
  assert.equal((await adm('POST', '/api/eu/senha', { atual: 'errada', nova: 'outra-senha-1' })).status, 400);
  assert.equal((await adm('POST', '/api/eu/senha', { atual: 'nova-senha-admin', nova: 'abc' })).status, 400, 'mínimo de 6 caracteres');
  assert.equal((await adm('POST', '/api/eu/senha', { atual: 'nova-senha-admin', nova: 'senha-admin-2' })).status, 200);
});

test('[F04] [F05] usuários, perfis e permissões', async () => {
  const perfis = (await adm('GET', '/api/perfis')).corpo;
  ids.portaria = perfis.find((p) => p.nome === 'Portaria').id;
  ids.perfilAdmin = perfis.find((p) => p.nome === 'Administrador').id;
  for (const p of ['backup', 'diagnostico', 'dispositivos']) assert.ok(perfis.find((x) => x.id === ids.perfilAdmin).permissoes.includes(p), `admin tem ${p}`);
  const u = (await adm('POST', '/api/usuarios', { nome: 'Porteiro', login: 'porteiro', senha: 'porteiro1', perfil_id: ids.portaria })).corpo;
  ids.porteiro = u.id;
  assert.equal((await adm('POST', '/api/usuarios', { nome: 'X', login: 'PORTEIRO', senha: 'abcdef', perfil_id: ids.portaria })).status, 400, 'login duplicado');
  await port('POST', '/api/login', { login: 'porteiro', senha: 'porteiro1' });
  assert.equal((await port('GET', '/api/fila')).corpo.codigo, 'trocar_senha', 'senha definida pelo admin exige troca');
  await port('POST', '/api/eu/senha', { atual: 'porteiro1', nova: 'porteiro2' });
  assert.equal((await port('GET', '/api/fila')).status, 200);
  for (const rota of ['/api/alunos', '/api/retiradas', '/api/usuarios', '/api/backup', '/api/diagnostico', '/api/licencas']) {
    assert.equal((await port('GET', rota)).status, 403, `portaria bloqueada em ${rota}`);
  }
  const eu = (await adm('GET', '/api/eu')).corpo;
  assert.equal((await adm('DELETE', `/api/usuarios/${eu.id}`)).status, 400, 'não exclui a si mesmo');
  assert.equal((await adm('PUT', `/api/usuarios/${eu.id}`, { nome: 'Administrador', login: 'admin', perfil_id: ids.portaria })).status, 400, 'não rebaixa o último administrador');
  const novo = (await adm('POST', '/api/perfis', { nome: 'Somente TV', permissoes: ['painel.ver', 'inexistente'] })).corpo;
  assert.deepEqual((await adm('GET', '/api/perfis')).corpo.find((p) => p.id === novo.id).permissoes, ['painel.ver'], 'ignora permissão inválida');
  const temp = (await adm('POST', '/api/usuarios', { nome: 'Temp', login: 'temp', senha: 'temp123', perfil_id: novo.id })).corpo;
  assert.equal((await adm('DELETE', `/api/perfis/${novo.id}`)).status, 400, 'não exclui perfil em uso');
  const ct = cliente(); await ct('POST', '/api/login', { login: 'temp', senha: 'temp123' });
  await adm('PUT', `/api/usuarios/${temp.id}`, { nome: 'Temp', login: 'temp', perfil_id: novo.id, ativo: false });
  assert.equal((await ct('GET', '/api/eu')).status, 401, 'desativar derruba a sessão');
});

test('[F06] licenciador alcança todas as rotas e todos os dados', async () => {
  assert.equal((await lic('POST', '/api/login', { login: 'licenciador', senha: SENHA_LIC })).status, 200);
  const eu = (await lic('GET', '/api/eu')).corpo;
  assert.equal(eu.trocarSenha, false);
  const rotas = (await lic('GET', '/api/diagnostico/rotas')).corpo;
  assert.ok(rotas.length > 40, 'tabela de rotas disponível');
  const pode = (perm) => !perm || String(perm).split('|').some((p) => eu.permissoes.includes(p));
  const semAcesso = rotas.filter((r) => !r.publica && !pode(r.permissao));
  assert.deepEqual(semAcesso, [], 'nenhuma rota fora do alcance do licenciador');
  for (const r of rotas.filter((x) => x.metodo === 'GET' && !x.rota.includes(':') && x.rota !== '/api/painel/stream')) {
    const s = (await lic('GET', r.rota)).status;
    assert.notEqual(s, 403, `GET ${r.rota}`);
    assert.notEqual(s, 401, `GET ${r.rota}`);
  }
  assert.ok(!(await adm('GET', '/api/usuarios')).corpo.some((u) => u.login === 'licenciador'), 'oculto para a escola');
});

test('[F07] turmas', async () => {
  ids.turma = (await adm('POST', '/api/turmas', { nome: '2º Ano B', periodo: 'Tarde' })).corpo.id;
  assert.equal((await adm('POST', '/api/turmas', { nome: '' })).status, 400);
  await adm('PUT', `/api/turmas/${ids.turma}`, { nome: '2º Ano B', periodo: 'Manhã' });
  assert.equal((await adm('GET', '/api/turmas')).corpo[0].periodo, 'Manhã');
});

test('[F08] [F13] alunos com foto e limite de 100 KB', async () => {
  ids.aluno = (await adm('POST', '/api/alunos', { nome: 'Ana', turma_id: ids.turma, foto: FOTO })).corpo.id;
  const r = await adm('POST', '/api/alunos', { nome: 'Grande', foto: FOTO_GRANDE });
  assert.equal(r.status, 400);
  assert.match(r.corpo.erro, /100 KB/);
  assert.equal((await adm('PUT', '/api/identidade', { logo: FOTO_GRANDE })).status, 400, 'logo acima de 100 KB');
});

test('[F09] [F28] responsáveis com vínculo e termo de consentimento', async () => {
  ids.resp = (await adm('POST', '/api/responsaveis', { nome: 'Maria', parentesco: 'Mãe', foto: FOTO, alunos: [ids.aluno], consentimento: true })).corpo.id;
  ids.resp2 = (await adm('POST', '/api/responsaveis', { nome: 'João', foto: FOTO, alunos: [ids.aluno] })).corpo.id;
  assert.equal((await adm('POST', '/api/responsaveis', { nome: 'Sem foto' })).status, 400, 'foto obrigatória');
  const lista = (await adm('GET', '/api/responsaveis')).corpo;
  const maria = lista.find((r) => r.id === ids.resp);
  assert.deepEqual(maria.alunos, [ids.aluno]);
  assert.ok(maria.consentimento_em, 'termo registrado');
  assert.equal(lista.find((r) => r.id === ids.resp2).consentimento_em, null);
});

test('[F10] funcionários não entram na fila', async () => {
  ids.func = (await adm('POST', '/api/funcionarios', { nome: 'Professora', cargo: 'Professor(a)', foto: FOTO })).corpo.id;
  assert.equal((await adm('POST', `/api/simular/${ids.func}`)).status, 404);
  assert.ok(!(await adm('GET', '/api/responsaveis')).corpo.some((r) => r.id === ids.func));
  assert.equal((await adm('GET', '/api/funcionarios')).corpo[0].cargo, 'Professor(a)');
});

test('[F11] [F12] inativar e acesso por dispositivo', async () => {
  await adm('POST', `/api/funcionarios/${ids.func}/ativo`, { ativo: false });
  assert.equal((await adm('GET', '/api/funcionarios')).corpo[0].ativo, 0);
  await adm('POST', `/api/funcionarios/${ids.func}/ativo`, { ativo: true });
  assert.equal((await adm('PUT', `/api/funcionarios/${ids.func}`, { nome: 'Professora', ativo: true, dispositivos: [] })).status, 400, 'seleção vazia recusada');
  await adm('PUT', `/api/funcionarios/${ids.func}`, { nome: 'Professora', ativo: true, dispositivos: [999] });
  assert.deepEqual((await adm('GET', '/api/funcionarios')).corpo[0].dispositivos, [999]);
  await adm('PUT', `/api/funcionarios/${ids.func}`, { nome: 'Professora', ativo: true, dispositivos: null });
  assert.equal((await adm('GET', '/api/funcionarios')).corpo[0].dispositivos, null, '"todos" = null');
});

test('[F18] [F19] fila de retirada, entrega, observação e desfazer', async () => {
  await adm('POST', `/api/simular/${ids.resp}`);
  const fila = (await port('GET', '/api/fila')).corpo;
  assert.equal(fila.aguardando.length, 1);
  assert.equal(fila.aguardando[0].criancas[0].turma, '2º Ano B');
  const item = fila.aguardando[0].id;
  await port('POST', `/api/fila/${item}/observacao`, { observacao: 'esperando na secretaria' });
  assert.equal((await port('POST', `/api/fila/${item}/entregar`, {})).status, 200);
  const depois = (await port('GET', '/api/fila')).corpo;
  assert.equal(depois.entregues[0].entregue_por_nome, 'Porteiro');
  assert.equal(depois.entregues[0].observacao, 'esperando na secretaria');
  await port('POST', `/api/fila/${item}/desfazer`);
  assert.equal((await port('GET', '/api/fila')).corpo.aguardando.length, 1, 'desfazer volta para a fila');
  await port('POST', `/api/fila/${item}/entregar`, {});
});

test('[F20] atualização em tempo real (SSE)', async () => {
  const ctrl = new AbortController();
  const r = await fetch(B + '/api/painel/stream', { headers: { Cookie: port.cookie() }, signal: ctrl.signal });
  assert.equal(r.status, 200);
  const leitor = r.body.getReader();
  let texto = '';
  while (!texto.includes('event: fila')) texto += new TextDecoder().decode((await leitor.read()).value);
  ctrl.abort();
  assert.match(texto, /event: leitor/);
});

test('[F17] receptor push de eventos (/notification)', async () => {
  const utc = Math.floor(Date.now() / 1000);
  const corpo = { Events: [{ Code: 'AccessControl', Data: { UTC: utc, UserID: String(ids.resp2), Status: 1, Method: 15, ErrorCode: 0 } }] };
  const r = await fetch(B + '/notification', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  assert.equal(r.status, 200);
  const fila = (await port('GET', '/api/fila')).corpo;
  assert.ok(fila.aguardando.some((f) => f.responsavel.id === ids.resp2), 'reconhecimento entrou na fila');
});

test('[F21] [F22] histórico com filtros e exportação', async () => {
  const hoje = new Date().toLocaleDateString('sv-SE');
  assert.equal((await adm('GET', '/api/retiradas?inicio=xx')).status, 400);
  const ret = (await adm('GET', `/api/retiradas?inicio=${hoje}&fim=${hoje}&status=entregue`)).corpo;
  assert.equal(ret.length, 1);
  assert.equal(ret[0].entregue_por_nome, 'Porteiro');
  const acessos = (await adm('GET', `/api/eventos?tipo=responsavel&inicio=${hoje}`)).corpo;
  assert.ok(acessos.length >= 1 && acessos.every((a) => a.tipo_pessoa === 'responsavel'));
  assert.equal((await adm('GET', `/api/eventos?tipo=funcionario&inicio=${hoje}`)).corpo.length, 0);
  for (const tipo of ['retiradas', 'acessos']) {
    const x = await adm('GET', `/api/relatorio/${tipo}.xlsx?inicio=${hoje}`);
    assert.equal(x.status, 200);
    assert.equal(x.corpo.subarray(0, 2).toString(), 'PK', `${tipo}.xlsx é um zip válido`);
  }
});

test('[F32] busca avançada no histórico', async () => {
  const hoje = new Date().toLocaleDateString('sv-SE');
  const ret = async (q) => (await adm('GET', `/api/retiradas?inicio=${hoje}&fim=${hoje}&${q}`)).corpo;
  const nomes = (l) => l.map((r) => r.responsavel).sort();
  assert.deepEqual(nomes(await ret('busca=joao')), ['João'], 'sem acento');
  assert.deepEqual(nomes(await ret('busca=MARIA')), ['Maria'], 'sem diferenciar maiúsculas');
  assert.deepEqual(nomes(await ret(`busca=${encodeURIComponent('ana 2º maria')}`)), ['Maria'], 'várias palavras em campos diferentes (aluno, turma, responsável)');
  assert.equal((await ret(`busca=${encodeURIComponent('"esperando na secretaria"')}`)).length, 1, 'frase exata');
  assert.equal((await ret(`busca=${encodeURIComponent('"secretaria esperando"')}`)).length, 0, 'frase exata em outra ordem não casa');
  assert.deepEqual(nomes(await ret('busca=porteiro')), ['Maria'], 'por quem entregou (busca livre)');
  assert.deepEqual(nomes(await ret('entreguePor=Porteiro')), ['Maria'], 'filtro entregue por');
  assert.deepEqual(nomes(await ret('entreguePor=__ninguem__')), ['João'], 'sem entrega confirmada');
  assert.deepEqual(nomes(await ret(`turma=${ids.turma}`)), ['João', 'Maria'], 'por turma do aluno');
  assert.equal((await ret('turma=999')).length, 0);
  assert.equal((await ret('horaInicio=00:00&horaFim=23:59')).length, 2, 'faixa de horário');
  assert.equal((await ret('esperaMin=600')).length, 0, 'espera mínima');
  assert.equal((await ret('busca=mae')).length, 1, 'por parentesco sem acento');
  const ac = (await adm('GET', `/api/eventos?inicio=${hoje}&busca=${encodeURIComponent('2º ano')}`)).corpo;
  assert.ok(ac.length >= 1 && ac.every((a) => ['Maria', 'João'].includes(a.responsavel)), 'acessos pela turma dos alunos');
  assert.equal((await adm('GET', `/api/eventos?inicio=${hoje}&turma=999`)).corpo.length, 0);
  const op = (await adm('GET', '/api/historico/opcoes')).corpo;
  assert.deepEqual(op.entregadores, ['Porteiro']);
  assert.equal(op.turmas[0].nome, '2º Ano B');
  const x = await adm('GET', `/api/relatorio/retiradas.xlsx?inicio=${hoje}&entreguePor=Porteiro&turma=${ids.turma}`);
  assert.equal(x.status, 200, 'exportação com filtros novos');
});

test('[F23] [F24] identidade visual e tela de login', async () => {
  assert.equal((await adm('PUT', '/api/identidade', { corPrimaria: 'azul' })).status, 400);
  await adm('PUT', '/api/identidade', { nomeEscola: 'Escola Teste', corPrimaria: '#ffd60a', loginTitulo: 'Portal', loginMensagem: 'Bem-vindo', loginCorFundo: '#dbe7f5' });
  const i = (await anon('GET', '/api/identidade')).corpo;
  assert.equal(i.nomeEscola, 'Escola Teste');
  assert.equal(i.loginTitulo, 'Portal');
  const css = await (await fetch(B + '/identidade.css')).text();
  assert.match(css, /--primaria-texto: #111111/, 'contraste automático sobre cor clara');
  assert.match(css, /--login-fundo: #dbe7f5/);
});

test('[F14] [F15] [F31] licenças, tokens e dispositivos', async () => {
  assert.equal((await adm('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01' })).status, 403, 'escola não gera tokens');
  assert.equal((await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2020-01-01' })).status, 400, 'vencimento no passado');
  const tokens = (await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01', cliente: 'Teste' })).corpo;
  assert.equal((await lic('GET', '/api/licenciador/tokens')).corpo.length, 1, 'histórico de tokens');
  const disp = { nome: 'Leitor teste', modelo: 'SS 3531 MF Lite', ip: '192.0.2.10', porta: 80, usuario: 'admin', senha: 'x' };
  assert.equal((await adm('POST', '/api/dispositivos', disp)).status, 400, 'sem licença');
  assert.equal((await adm('POST', '/api/licencas', { token: tokens[0].token.slice(0, -2) + 'xx' })).status, 400, 'token adulterado');
  assert.equal((await adm('POST', '/api/licencas', { token: tokens[0].token })).status, 200);
  assert.equal((await adm('POST', '/api/licencas', { token: tokens[0].token })).status, 400, 'uso único');
  assert.equal((await adm('POST', '/api/dispositivos', { ...disp, modelo: 'SS 7530 FACE' })).status, 400, 'modelo não homologado');
  assert.equal((await adm('GET', '/api/modelos')).corpo.length, 10);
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

test('[F16] sincronização: sem leitor ativo, pessoas ficam pendentes', async () => {
  const lista = (await adm('GET', '/api/responsaveis')).corpo;
  assert.ok(lista.every((r) => ['pendente', 'erro'].includes(r.sync_status)));
  assert.equal((await adm('POST', `/api/responsaveis/${ids.resp}/sincronizar`)).status, 400, 'sem leitor conectado');
});

test('[F29] fotos só para usuários logados', async () => {
  const foto = (await adm('GET', '/api/responsaveis')).corpo[0].foto;
  assert.equal((await anon('GET', `/fotos/${foto}`)).status, 401);
  assert.equal((await adm('GET', `/fotos/${foto}`)).status, 200);
});

test('[F27] retenção de dados (LGPD) e aviso nos relatórios', async () => {
  const db = new DatabaseSync(join(DADOS, 'escola.db'));
  db.prepare("INSERT INTO eventos (utc, user_id, liberado, origem) VALUES (?, '1', 1, 'teste')").run(Math.floor(Date.now() / 1000) - 400 * 86400);
  db.prepare("INSERT INTO fila_retirada (responsavel_id, chegada) VALUES (?, '2020-01-01 10:00:00')").run(ids.resp);
  db.close();
  const r = (await adm('PUT', '/api/retencao', { mesesHistorico: 12, diasFotosEventos: 30 })).corpo;
  assert.ok(r.ultimoResultado.eventos >= 1 && r.ultimoResultado.retiradas >= 1, 'antigos eliminados');
  assert.match(r.texto, /12 meses/);
  assert.equal((await adm('PUT', '/api/retencao', { mesesHistorico: 0 })).status, 400);
  assert.equal((await port('GET', '/api/retencao')).status, 403, 'portaria não vê a configuração');
});

test('[F25] [F26] backup criptografado e importação pelo licenciador', async () => {
  await adm('PUT', '/api/backup', { pasta: PASTA_BACKUP, manter: 5 });
  const b = (await adm('POST', '/api/backup/agora')).corpo;
  const arquivo = readFileSync(join(PASTA_BACKUP, b.arquivo));
  assert.ok(!arquivo.includes(Buffer.from('Maria')), 'conteúdo ilegível');
  await adm('POST', '/api/turmas', { nome: 'Criada depois do backup' });
  assert.equal((await adm('POST', '/api/licenciador/importar', arquivo, { 'X-Senha-Backup': b64(SENHA_BACKUP) })).status, 403, 'admin não importa');
  assert.equal((await lic('POST', '/api/licenciador/importar', arquivo, { 'X-Senha-Backup': b64('errada') })).status, 401);
  const imp = await lic('POST', '/api/licenciador/importar', arquivo, { 'X-Senha-Backup': b64(SENHA_BACKUP) });
  assert.equal(imp.status, 200);
  assert.ok(existsSync(join(PASTA_BACKUP, imp.corpo.backupSeguranca)), 'backup de segurança antes de importar');
  await adm('POST', '/api/login', { login: 'admin', senha: 'senha-admin-2' });
  assert.equal((await adm('GET', '/api/turmas')).corpo.length, 1, 'dados restaurados');
  assert.ok(readdirSync(PASTA_BACKUP).length >= 2);
  await lic('POST', '/api/login', { login: 'licenciador', senha: SENHA_LIC });
});

test('[F30] diagnóstico: mapa de funcionalidades e verificação do sistema', async () => {
  const d = (await adm('GET', '/api/diagnostico')).corpo;
  assert.ok(d.funcionalidades.length >= 30);
  const v = (await adm('POST', '/api/diagnostico/verificar')).corpo;
  assert.ok(v.itens.some((i) => i.nome === 'Integridade do banco de dados' && i.status === 'ok'));
  assert.ok(v.itens.some((i) => i.nome === 'Termos de consentimento' && i.status === 'alerta'), 'aponta pessoa sem termo');
});
