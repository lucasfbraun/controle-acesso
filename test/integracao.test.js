// Testes de integração: sobem um servidor isolado (banco, configuração e pastas temporários, sem leitor real)
// e exercitam a API como o admin, a portaria e o licenciador fariam.
// O código entre colchetes no título liga o teste à funcionalidade em src/funcionalidades.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import http from 'node:http';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { scryptSync, randomBytes, generateKeyPairSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { lerZip } from './util-zip.js';
import { gerarParDeChaves, criarToken } from '../src/licenca-cripto.js';
import { montarPacote } from '../src/atualizacao-formato.js';
const CHAVES = gerarParDeChaves(); // instalação de teste = fornecedor (gera tokens CA2)
import { utimesSync, mkdirSync } from 'node:fs';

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
const FOTO_GRANDE = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(110 * 1024, 1)]).toString('base64');
let servidor;

const hash = (s) => { const sal = randomBytes(16); return `scrypt:${sal.toString('hex')}:${scryptSync(s, sal, 64).toString('hex')}`; };
const b64 = (s) => Buffer.from(s).toString('base64');

const hojeTxt = () => new Date().toLocaleDateString('sv-SE');
/** CPF válido e único a cada chamada (dígitos verificadores calculados). */
let seqCpf = 100000000;
function novoCpf() {
  const d = String(seqCpf++).split('').map(Number);
  for (const n of [9, 10]) { let soma = 0; for (let i = 0; i < n; i++) soma += d[i] * (n + 1 - i); const r = (soma * 10) % 11; d.push(r === 10 ? 0 : r); }
  return d.join('');
}
/** Corpos marcados como "crus" vão sem os campos obrigatórios preenchidos automaticamente (testes de validação). */
const crus = new WeakSet();
const cru = (o) => (crus.add(o), o);
/**
 * Cadastros pela API exigem CPF, telefone, parentesco/cargo, turma e horários. Nos testes que não tratam disso,
 * completa o que faltar: turma = a primeira; saída do aluno = a da turma (como o formulário sugere) e entrada igual
 * à saída. Alunos com entrada 00:00 (o padrão daqui ou informada pelo teste) seguem a regra antiga dos testes: toda
 * passagem é retirada — o cliente de teste troca para retirada o card que a regra do dia ("1º registro = entrega")
 * classificou como entrega quando ele tem algum aluno assim (ver ALUNOS_LEGADO). A regra nova tem teste próprio.
 */
const ALUNOS_LEGADO = new Set();
async function completar(fn, url, corpo) {
  const tipo = url.match(/^\/api\/(alunos|responsaveis|funcionarios)$/)?.[1];
  if (!tipo || !corpo || typeof corpo !== 'object' || crus.has(corpo)) return corpo;
  const c = { telefone: '(11) 98888-0000', ...corpo };
  if (tipo === 'responsaveis') { c.parentesco ??= 'Responsável legal'; c.documento ??= novoCpf(); }
  if (tipo === 'funcionarios') { c.vinculo ??= 'interno'; c.cargo ??= 'Portaria'; c.documento ??= 'RG 12.345'; c.horario_entrada ??= '08:00'; c.horario_saida ??= '17:00'; }
  if (tipo === 'alunos') {
    delete c.telefone;
    c.cpf ??= novoCpf();
    const turmas = (await fn('GET', '/api/turmas')).corpo;
    if (Array.isArray(turmas) && turmas.length) c.turma_id ??= turmas[0].id;
    c.horario_entrada ??= '00:00';
    c.horario_saida ??= '00:01';
    if (c.horario_entrada === '00:00') c.legado = true;
  }
  return c;
}

function cliente() {
  let ck = '';
  const fn = async (metodo, url, corpo, cab = {}) => {
    if (metodo === 'POST') corpo = await completar(fn, url, corpo);
    const legado = corpo?.legado; if (legado) delete corpo.legado;
    const bin = Buffer.isBuffer(corpo);
    const r = await fetch(B + url, { method: metodo, headers: { ...(bin ? {} : { 'Content-Type': 'application/json' }), Cookie: ck, ...cab },
      body: corpo === undefined ? undefined : bin ? corpo : JSON.stringify(corpo) });
    const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    const res = { status: r.status, corpo: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
    if (legado && r.ok && res.corpo?.id) ALUNOS_LEGADO.add(res.corpo.id);
    const sim = metodo === 'POST' && url.match(/^\/api\/simular\/(\d+)$/);
    if (sim && r.ok) {
      const f = (await fn('GET', '/api/fila')).corpo?.aguardando?.filter((x) => x.responsavel?.id === Number(sim[1])).pop();
      if (f?.movimento === 'entrega' && !f.movimento_corrigido_por && f.criancas.length && f.criancas.some((c) => ALUNOS_LEGADO.has(c.id))) {
        await fn('POST', `/api/fila/${f.id}/movimento`, { movimento: 'retirada' });
      }
    }
    return res;
  };
  fn.cookie = () => ck;
  return fn;
}

before(async () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: SENHA_BACKUP } });
  writeFileSync(join(TMP, 'config.json'), JSON.stringify({
    admin: { senha: SENHA_ADMIN },
    licenca: { ...CHAVES, licenciadorLogin: 'licenciador', licenciadorSenhaHash: hash(SENHA_LIC) },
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
  // a escola não edita nem exclui o licenciador
  assert.equal((await adm('PUT', `/api/usuarios/${eu.id}`, { nome: 'x', login: 'licenciador', perfil_id: ids.portaria })).status, 404);
  assert.equal((await adm('DELETE', `/api/usuarios/${eu.id}`)).status, 404);
  assert.equal((await adm('PUT', `/api/perfis/${eu.perfilId}`, { nome: 'Licenciador', permissoes: [] })).status, 404);
  // a escola não fica sem gestor de usuários por causa do licenciador oculto
  assert.equal((await adm('PUT', `/api/perfis/${ids.perfilAdmin}`, { nome: 'Administrador', permissoes: ['painel.ver'] })).status, 400);
  ids.licenciador = eu.id;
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

test('[F08] [F09] [F10] campos obrigatórios e CPF', async () => {
  const foto = FOTO;
  const aluno = { nome: 'Caio Obrigatório', cpf: '529.982.247-25', turma_id: ids.turma, horario_entrada: '07:30', horario_saida: '12:00' };
  for (const [campo, msg] of [['nome', /Nome/], ['turma_id', /Turma/], ['horario_entrada', /entrada/], ['horario_saida', /saída/]]) {
    const r = await adm('POST', '/api/alunos', cru({ ...aluno, [campo]: '' }));
    assert.equal(r.status, 400, `aluno sem ${campo}`); assert.match(r.corpo.erro, msg);
  }
  assert.match((await adm('POST', '/api/alunos', cru({ ...aluno, cpf: '529.982.247-24' }))).corpo.erro, /CPF do aluno inválido/, 'dígito verificador');
  assert.match((await adm('POST', '/api/alunos', cru({ ...aluno, cpf: '111.111.111-11' }))).corpo.erro, /inválido/, 'dígitos repetidos');
  const id = (await adm('POST', '/api/alunos', cru({ ...aluno, cpf: '52998224725' }))).corpo.id;
  const salvo = (await adm('GET', '/api/alunos')).corpo.find((a) => a.id === id);
  assert.equal(salvo.cpf, '529.982.247-25', 'CPF gravado com máscara');
  assert.match((await adm('POST', '/api/alunos', cru({ ...aluno, nome: 'Outro' }))).corpo.erro, /já cadastrado/, 'CPF único');
  // CPF do aluno é opcional: sem CPF (vários alunos) e apagar na edição são permitidos
  const semCpf1 = await adm('POST', '/api/alunos', cru({ ...aluno, nome: 'Sem CPF 1', cpf: '' }));
  const semCpf2 = await adm('POST', '/api/alunos', cru({ ...aluno, nome: 'Sem CPF 2', cpf: undefined }));
  assert.equal(semCpf1.status, 200, 'aluno sem CPF'); assert.equal(semCpf2.status, 200, 'outro aluno sem CPF');
  assert.equal((await adm('GET', '/api/alunos')).corpo.find((a) => a.id === semCpf1.corpo.id).cpf, null, 'sem CPF grava vazio');
  assert.equal((await adm('PUT', `/api/alunos/${id}`, { nome: 'Caio Obrigatório', cpf: '' })).status, 200, 'edição pode apagar o CPF');
  assert.equal((await adm('GET', '/api/alunos')).corpo.find((a) => a.id === id).cpf, null, 'CPF apagado');
  assert.equal((await adm('PUT', `/api/alunos/${id}`, { nome: 'Caio Obrigatório', cpf: '529.982.247-25' })).status, 200, 'CPF de volta');
  assert.equal((await adm('PUT', `/api/alunos/${id}`, { nome: 'Caio Editado' })).status, 200, 'edição parcial mantém os demais campos');
  await adm('DELETE', `/api/alunos/${id}`);

  const resp = { nome: 'Resp Obrigatório', parentesco: 'Pai', documento: '390.533.447-05', telefone: '(11) 97777-0000', foto, alunos: [] };
  for (const [campo, msg] of [['nome', /Nome/], ['parentesco', /Parentesco/], ['documento', /CPF/], ['telefone', /Telefone/]]) {
    const r = await adm('POST', '/api/responsaveis', cru({ ...resp, [campo]: '' }));
    assert.equal(r.status, 400, `responsável sem ${campo}`); assert.match(r.corpo.erro, msg);
  }
  assert.match((await adm('POST', '/api/responsaveis', cru({ ...resp, documento: 'RG 1234' }))).corpo.erro, /CPF do responsável inválido/);
  const rid = (await adm('POST', '/api/responsaveis', cru(resp))).corpo.id;
  assert.match((await adm('POST', '/api/responsaveis', cru({ ...resp, nome: 'Outro' }))).corpo.erro, /já cadastrado/, 'CPF único');
  assert.equal((await adm('PUT', `/api/responsaveis/${rid}`, { nome: 'Resp Obrigatório', telefone: '' })).status, 400, 'edição não apaga o telefone');
  await adm('DELETE', `/api/responsaveis/${rid}`);

  const func = { nome: 'Func Obrigatório', vinculo: 'interno', cargo: 'Portaria', documento: 'RG 9.876', telefone: '(11) 96666-0000', horario_entrada: '08:00', horario_saida: '17:00', foto };
  for (const [campo, msg] of [['nome', /Nome/], ['vinculo', /Tipo do funcionário/], ['cargo', /Cargo/], ['documento', /Documento/], ['telefone', /Telefone/], ['horario_entrada', /entrada/], ['horario_saida', /saída/]]) {
    const r = await adm('POST', '/api/funcionarios', cru({ ...func, [campo]: '' }));
    assert.equal(r.status, 400, `funcionário sem ${campo}`); assert.match(r.corpo.erro, msg);
  }
  const fid = (await adm('POST', '/api/funcionarios', cru(func))).corpo.id;
  assert.ok(fid, 'documento do funcionário aceita RG');
  await adm('DELETE', `/api/funcionarios/${fid}`);
});

test('[F09] [F28] responsáveis com vínculo e termo de consentimento', async () => {
  ids.resp = (await adm('POST', '/api/responsaveis', { nome: 'Maria', parentesco: 'Mãe', foto: FOTO, alunos: [ids.aluno], consentimento: true })).corpo.id;
  ids.resp2 = (await adm('POST', '/api/responsaveis', { nome: 'João', foto: FOTO, alunos: [ids.aluno] })).corpo.id;
  // Foto opcional: cadastra agora e adiciona a foto depois (até lá vai ao leitor sem face)
  const semFoto = await adm('POST', '/api/responsaveis', { nome: 'Sem foto', alunos: [ids.aluno] });
  assert.equal(semFoto.status, 200, 'cadastro sem foto aceito');
  const semFotoLista = (await adm('GET', '/api/responsaveis')).corpo.find((r) => r.id === semFoto.corpo.id);
  assert.equal(semFotoLista.foto, null);
  assert.equal(semFotoLista.sync_status, 'sem_foto', 'sem foto não vai ao leitor');
  const reenvio = await adm('POST', `/api/responsaveis/${semFoto.corpo.id}/sincronizar`);
  assert.equal(reenvio.status, 400); assert.match(reenvio.corpo.erro, /Sem foto/);
  assert.equal((await adm('PUT', `/api/responsaveis/${semFoto.corpo.id}`, { nome: 'Sem foto', foto: FOTO })).status, 200, 'foto adicionada depois');
  const comFoto = (await adm('GET', '/api/responsaveis')).corpo.find((r) => r.id === semFoto.corpo.id);
  assert.ok(comFoto.foto, 'foto gravada na edição');
  assert.notEqual(comFoto.sync_status, 'sem_foto', 'com foto entra na fila de envio ao leitor');
  assert.equal((await adm('DELETE', `/api/responsaveis/${semFoto.corpo.id}`)).status, 200);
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
  assert.equal((await adm('PUT', `/api/funcionarios/${ids.func}`, { nome: 'Professora', ativo: true, dispositivos: [999] })).status, 400, 'dispositivo inexistente recusado');
  await adm('PUT', `/api/funcionarios/${ids.func}`, { nome: 'Professora', ativo: true, dispositivos: null });
  assert.equal((await adm('GET', '/api/funcionarios')).corpo[0].dispositivos, null, '"todos" = null');
});

test('[F18] [F19] [F34] fila de retirada, entrega, observação e desfazer', async () => {
  await adm('POST', `/api/simular/${ids.resp}`);
  await new Promise((r) => setTimeout(r, 1100));
  await adm('POST', `/api/simular/${ids.resp}`); // passou de novo: não duplica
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
  const ler = async (cond) => { while (!cond(texto)) texto += new TextDecoder().decode((await leitor.read()).value); };
  await ler((t) => t.includes('event: fila'));
  assert.match(texto, /event: leitor/);
  const antes = texto.length;
  await adm('POST', `/api/simular/${ids.resp2}`); // muda a fila: o painel recebe na hora
  await ler((t) => t.slice(antes).includes('event: fila'));
  ctrl.abort();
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
  const utc = Math.floor(Date.now() / 1000) - 5;
  await fetch(B + '/notification', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ Events: [{ Code: 'AccessControl', Data: { UTC: utc, UserID: '', Status: 0, Method: 15, ErrorCode: 16 } }] }) });
  const negados = (await adm('GET', `/api/eventos?inicio=${hoje}&resultado=negado`)).corpo;
  assert.ok(negados.length >= 1 && negados.every((a) => a.liberado === 0), 'filtro resultado negado');
  assert.equal((await adm('GET', `/api/eventos?inicio=${hoje}&tipo=nao_identificado`)).corpo.length, negados.length, 'não identificados');
  assert.equal((await adm('GET', `/api/eventos?inicio=${hoje}&dispositivo=999`)).corpo.length, 0, 'filtro por leitor');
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

test('[F49] paleta e logo SIPRE no painel, admin e licenciador', async () => {
  const i = (await anon('GET', '/api/identidade')).corpo;
  assert.equal(i.corPrimaria, '#38c808', 'botões no verde da logo');
  assert.equal(i.corDestaque, '#38c808', 'destaque = verde da logo');
  const css = await (await fetch(B + '/identidade.css')).text();
  assert.match(css, /--primaria: #38c808/);
  assert.match(css, /--primaria-texto: #1d1d1f/, 'texto escuro legível no verde da logo');
  assert.match(await (await fetch(B + '/css/tema.css')).text(), /\.btn-secundario \{[^}]*var\(--primaria\)/, 'botões secundários também verdes');
  const tema = await (await fetch(B + '/css/tema.css')).text();
  assert.match(tema, /--canvas: #0b0b0b/, 'escuro com o preto da logo');
  assert.ok(!/#0066cc|#0071e3|#0a84ff/i.test(tema), 'sem o azul antigo');
  for (const v of ['claro', 'escuro']) {
    const r = await fetch(B + `/img/sipre-logo-${v}.png`);
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /image\/png/);
    const buf = Buffer.from(await r.arrayBuffer());
    assert.equal(buf.toString('ascii', 1, 4), 'PNG'); assert.ok(buf.length < 60_000, 'logo leve');
  }
  const js = await (await fetch(B + '/js/icones.js')).text();
  assert.match(js, /sipre-logo-claro\.png/); assert.match(js, /\.login-cartao/, 'logo nos cartões de login');
  for (const pag of ['/admin', '/painel.html', '/licenciador']) assert.match(await (await fetch(B + pag)).text(), /data-logo-sipre/, `${pag}: logo no cabeçalho`);
  // Instalação antiga que nunca personalizou as cores (azul padrão) passa para a paleta nova; cor personalizada é mantida
  const arq = join(DADOS, 'identidade.json');
  writeFileSync(arq, JSON.stringify({ nomeEscola: 'Antiga', corPrimaria: '#0066cc', corDestaque: '#0071e3', loginCorFundo: '#f5f5f7' }));
  assert.equal((await anon('GET', '/api/identidade')).corpo.corPrimaria, '#38c808', 'azul padrão antigo migra');
  writeFileSync(arq, JSON.stringify({ nomeEscola: 'Antiga', corPrimaria: '#38c808', corDestaque: '#38c808', loginCorFundo: '#f5f5f7' }));
  let a = (await anon('GET', '/api/identidade')).corpo;
  assert.equal(a.corPrimaria, '#38c808'); assert.equal(a.corDestaque, '#38c808'); assert.equal(a.loginCorFundo, '#f4f6f3'); assert.equal(a.nomeEscola, 'Antiga');
  writeFileSync(arq, JSON.stringify({ corPrimaria: '#aa3300' }));
  a = (await anon('GET', '/api/identidade')).corpo;
  assert.equal(a.corPrimaria, '#aa3300', 'cor personalizada mantida');
  rmSync(arq, { force: true });
});

test('[F23] [F24] identidade visual e tela de login', async () => {
  assert.equal((await adm('PUT', '/api/identidade', { corPrimaria: 'azul' })).status, 400);
  await adm('PUT', '/api/identidade', { nomeEscola: 'Escola Teste', corPrimaria: '#ffd60a', loginTitulo: 'Portal', loginMensagem: 'Bem-vindo', loginCorFundo: '#dbe7f5' });
  const i = (await anon('GET', '/api/identidade')).corpo;
  assert.equal(i.nomeEscola, 'Escola Teste');
  assert.equal(i.loginTitulo, 'Portal');
  const css = await (await fetch(B + '/identidade.css')).text();
  assert.match(css, /--primaria-texto: #1d1d1f/, 'contraste automático sobre cor clara');
  assert.match(css, /--login-fundo: #dbe7f5/);
  // Cores do menu do admin: padrão = variáveis do tema; cada modo com a sua cor; vazio volta ao padrão
  assert.match(css, /--menu-texto: var\(--ink-muted\)/, 'sem cor escolhida usa o tema');
  assert.equal((await adm('PUT', '/api/identidade', { menuCorClaro: 'vermelho' })).status, 400);
  await adm('PUT', '/api/identidade', { menuCorClaro: '#123456', menuHoverClaro: '#ABCDEF', menuCorEscuro: '#eeeeee' });
  const cssMenu = await (await fetch(B + '/identidade.css')).text();
  const [claro, escuro] = cssMenu.split(':root[data-tema="escuro"]');
  assert.match(claro, /--menu-texto: #123456/); assert.match(claro, /--menu-hover: #abcdef/);
  assert.match(escuro, /--menu-texto: #eeeeee/); assert.match(escuro, /--menu-hover: var\(--ink\)/, 'escuro sem hover próprio não herda o do claro');
  await adm('PUT', '/api/identidade', { menuCorClaro: '', menuHoverClaro: null, menuCorEscuro: '' });
  const ident = (await anon('GET', '/api/identidade')).corpo;
  assert.equal(ident.menuCorClaro, null); assert.equal(ident.menuHoverClaro, null); assert.equal(ident.menuCorEscuro, null);
  const adminCss = await (await fetch(B + '/css/admin.css')).text();
  assert.match(adminCss, /nav button:hover \{ color: var\(--mi-cor-h, var\(--mi-cor, var\(--menu-hover/, 'menu usa as variáveis (mouse do item, fonte do item, geral)');
  // Cores por item do menu: fonte/fundo normal e ao passar o mouse, separadas por modo
  assert.equal((await adm('PUT', '/api/identidade', { menuItens: { 'a"b': { claro: { cor: '#111111' } } } })).status, 400, 'item inválido');
  assert.equal((await adm('PUT', '/api/identidade', { menuItens: { alunos: { claro: { cor: 'azul' } } } })).status, 400, 'cor inválida');
  await adm('PUT', '/api/identidade', { menuItens: { alunos: { claro: { cor: '#111111', fundo: '#FFEEAA', corHover: '' }, escuro: { fundoHover: '#222222' } }, turmas: { claro: {} } } });
  const salvoItens = (await anon('GET', '/api/identidade')).corpo.menuItens;
  assert.deepEqual(salvoItens, { alunos: { claro: { cor: '#111111', fundo: '#ffeeaa' }, escuro: { fundoHover: '#222222' } } }, 'só guarda o que tem cor');
  const cssItens = await (await fetch(B + '/identidade.css')).text();
  assert.match(cssItens, /nav button\[data-aba="alunos"\] \{ --mi-cor: #111111; --mi-fundo: #ffeeaa; --mi-cor-h: initial; --mi-fundo-h: initial; \}/);
  assert.match(cssItens, /:root\[data-tema="escuro"\] nav button\[data-aba="alunos"\] \{ --mi-cor: initial; --mi-fundo: initial; --mi-cor-h: initial; --mi-fundo-h: #222222; \}/, 'escuro não herda o claro');
  assert.doesNotMatch(cssItens, /data-aba="turmas"/);
  await adm('PUT', '/api/identidade', { menuItens: {} });
  assert.doesNotMatch(await (await fetch(B + '/identidade.css')).text(), /data-aba=/, 'limpar remove as cores dos itens');
});

test('[F14] [F15] [F31] licenças, tokens e dispositivos', async () => {
  assert.equal((await adm('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01' })).status, 403, 'escola não gera tokens');
  assert.equal((await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2020-01-01' })).status, 400, 'vencimento no passado');
  assert.match((await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-02-30' })).corpo.erro, /inexistente/, 'data que não existe');
  const tokens = (await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01', cliente: 'Teste' })).corpo;
  assert.equal((await lic('GET', '/api/licenciador/tokens')).corpo.length, 1, 'histórico de tokens');
  const disp = { nome: 'Leitor teste', modelo: 'SS 3531 MF Lite', ip: '192.0.2.10', porta: 80, usuario: 'admin', senha: 'x' };
  for (const ip of ['999.1.1.1', '...', '-abc-', '1.2.3']) assert.match((await adm('POST', '/api/dispositivos', { ...disp, ip })).corpo.erro || '', /IP inválido/, `IP ${ip} recusado`);
  assert.match((await adm('POST', '/api/turmas', { nome: 'Turma Madrugada', periodo: 'Madrugada' })).corpo.erro || '', /Período inválido/, 'período inventado');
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

test('[F14] [F41] escola não vê vencimento; licenciador revoga e desfaz', async () => {
  const [t] = (await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-06-30' })).corpo;
  const ins = (await adm('POST', '/api/licencas', { token: t.token })).corpo;
  assert.ok(!('vencimento' in ins), 'inserir não devolve vencimento para a escola');
  const disp = { nome: 'Leitor revogável', modelo: 'SS 3531 MF Lite', ip: '192.0.2.11', porta: 80, usuario: 'admin', senha: 'x' };
  const d = (await adm('POST', '/api/dispositivos', disp)).corpo;
  const escola = (await adm('GET', '/api/licencas')).corpo;
  assert.ok(escola.licencas.every((l) => !('vencimento' in l) && !('inserido_em' in l) && !('token' in l)), 'escola sem datas');
  assert.ok(!('proximoVencimento' in escola.resumo));
  const dEscola = (await adm('GET', '/api/dispositivos')).corpo.dispositivos.find((x) => x.id === d.id);
  assert.ok(!('vencimento' in (dEscola.licenca || {})), 'dispositivo sem vencimento para a escola');
  const dLic = (await lic('GET', '/api/dispositivos')).corpo.dispositivos.find((x) => x.id === d.id);
  assert.equal(dLic.licenca.vencimento, '2099-06-30', 'licenciador vê o vencimento');

  assert.equal((await adm('POST', '/api/licenciador/revogar', { id: t.id })).status, 403, 'escola não revoga');
  assert.equal((await lic('POST', '/api/licenciador/revogar', { id: 'xyz' })).status, 400, 'id inválido');
  const r = (await lic('POST', '/api/licenciador/revogar', { token: t.token, motivo: 'teste' })).corpo;
  assert.equal(r.id, t.id); assert.equal(r.dispositivo, 'Leitor revogável');
  assert.equal((await lic('POST', '/api/licenciador/revogar', { id: t.id })).status, 400, 'já revogado');
  const l2 = (await lic('GET', '/api/licenciador/licencas')).corpo;
  assert.equal(l2.licencas.find((l) => l.id === t.id).situacao, 'revogada');
  assert.equal(l2.revogadas[0].motivo, 'teste');
  assert.equal((await adm('GET', '/api/licencas')).corpo.licencas.find((l) => l.id === t.id).situacao, 'inativa', 'escola vê só "inativa"');
  assert.equal((await adm('GET', '/api/dispositivos')).corpo.dispositivos.find((x) => x.id === d.id).situacao, 'licenca_vencida', 'dispositivo desligado');
  assert.ok((await lic('GET', '/api/licenciador/tokens')).corpo.find((x) => x.id === t.id).revogado);

  assert.equal((await lic('DELETE', `/api/licenciador/revogar/${t.id}`)).status, 200, 'desfazer');
  assert.equal((await lic('DELETE', `/api/licenciador/revogar/${t.id}`)).status, 404);
  assert.notEqual((await adm('GET', '/api/dispositivos')).corpo.dispositivos.find((x) => x.id === d.id).situacao, 'licenca_vencida', 'dispositivo volta');

  await lic('POST', '/api/licenciador/revogar', { id: t.id });
  await adm('DELETE', `/api/dispositivos/${d.id}`);
  await adm('DELETE', `/api/licencas/${t.id}`);
  const novo = await adm('POST', '/api/licencas', { token: t.token });
  assert.equal(novo.status, 400, 'token revogado não pode ser reinserido');
  assert.match(novo.corpo.erro, /revogado/);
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

// ---------------- Testes adicionados após a validação independente ----------------
const reentrar = async () => {
  await adm('POST', '/api/login', { login: 'admin', senha: 'senha-admin-2' });
  await lic('POST', '/api/login', { login: 'licenciador', senha: SENHA_LIC });
  await port('POST', '/api/login', { login: 'porteiro', senha: 'porteiro2' });
};

test('[F32] busca: curingas, aspas soltas, limites e validação de filtros', async () => {
  await reentrar();
  const hoje = new Date().toLocaleDateString('sv-SE');
  await adm('POST', '/api/turmas', { nome: '5ª Série' });
  const t5 = (await adm('GET', '/api/turmas')).corpo.find((t) => t.nome === '5ª Série').id;
  await adm('POST', '/api/alunos', { nome: 'Bia 50% Silva', turma_id: t5 });
  const bia = (await adm('GET', '/api/alunos')).corpo.find((a) => a.nome.startsWith('Bia')).id;
  const r = (await adm('POST', '/api/responsaveis', { nome: "Ana d'Ávila", foto: FOTO, alunos: [bia] })).corpo;
  await adm('POST', `/api/simular/${r.id}`);
  const ret = async (q) => (await adm('GET', `/api/retiradas?inicio=${hoje}&${q}`));
  const n = async (q) => (await ret(q)).corpo.length;
  const total = await n('');
  assert.ok(total >= 2);
  assert.equal(await n('busca=%25'), 1, '% é texto, não curinga: só encontra quem tem "%" (Bia 50% Silva)');
  assert.equal(await n('busca=_'), 0, '_ é texto, não curinga');
  assert.equal(await n(`busca=${encodeURIComponent('50%')}`), 1, '"50%" encontra o texto literal');
  assert.equal(await n(`busca=${encodeURIComponent('"bia')}`), 1, 'aspas não fechadas são ignoradas');
  assert.equal(await n(`busca=${encodeURIComponent('""')}`), total, 'aspas vazias não filtram');
  assert.equal(await n(`busca=${encodeURIComponent("d'avila")}`), 1, 'apóstrofo e acento');
  assert.equal(await n('busca=5a'), 1, '"5a" encontra "5ª"');
  assert.equal((await ret(`busca=${encodeURIComponent(Array(21).fill('a').join(' '))}`)).status, 400, 'mais de 20 termos');
  assert.equal((await ret('horaInicio=25:00')).status, 400, 'horário inválido');
  assert.equal(await n('horaInicio=0:00'), total, 'horário H:MM aceito');
  assert.equal((await adm('GET', '/api/retiradas?inicio=2026-02-30')).status, 400, 'data inexistente');
  assert.equal((await ret('limite=1.5')).status, 200, 'limite fracionário não quebra');
  assert.equal((await ret('limite=-1')).status, 400, 'limite negativo');
  assert.equal((await ret('status=xyz')).status, 400, 'situação inválida');
  assert.equal((await adm('GET', `/api/retiradas?fim=${hoje}`)).corpo.length, total, 'só "fim" = aquele dia');
  const agora = new Date(); const hh = (d) => d.toTimeString().slice(0, 5);
  const ini = hh(new Date(agora.getTime() + 60 * 60000)), fim = hh(new Date(agora.getTime() + 30 * 60000));
  if (ini > fim) assert.equal(await n(`horaInicio=${ini}&horaFim=${fim}`), total, 'faixa que atravessa a meia-noite inclui o horário atual');
  assert.equal(await n('entreguePor=porteiro'), 1, 'entregue por sem diferenciar maiúsculas');
});

test('[F33] operação dos leitores', async () => {
  assert.equal((await adm('POST', '/api/dispositivos/testar', {})).status, 400, 'testar sem dados');
  const t = await adm('POST', '/api/dispositivos/testar', { ip: '192.0.2.10', usuario: 'admin', senha: 'x' });
  assert.equal(t.status, 400, 'leitor inexistente retorna erro claro');
  const tokens = (await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01' })).corpo;
  await adm('POST', '/api/licencas', { token: tokens[0].token });
  const disp = { nome: 'Leitor 2', modelo: 'SS 3531 MF Lite', ip: '192.0.2.11', porta: 80, usuario: 'admin', senha: 'x' };
  const d = (await adm('POST', '/api/dispositivos', disp)).corpo;
  assert.equal((await adm('POST', `/api/dispositivos/${d.id}/renovar`)).status, 400, 'renovar com licença válida');
  await adm('PUT', `/api/dispositivos/${d.id}`, { ...disp, senha: undefined, ativo: false });
  assert.equal((await adm('GET', '/api/dispositivos')).corpo.dispositivos.find((x) => x.id === d.id).situacao, 'pausado');
  assert.equal((await adm('POST', `/api/leitor/${d.id}/hora`)).status, 400, 'ação em leitor pausado');
  ids.disp2 = d.id;
});

test('[F35] barra de status', async () => {
  const s = (await port('GET', '/api/status')).corpo;
  assert.ok('leitor' in s && 'paineis' in s && 'pendentes' in s);
  assert.equal(s.leitor.total, 1);
  assert.equal((await anon('GET', '/api/status')).status, 401);
});

test('[F25] [F36] backup: retenção, download, pastas e importação pela pasta', async () => {
  const pasta2 = join(TMP, 'backups2');
  await adm('PUT', '/api/backup', { pasta: pasta2, manter: 1 });
  await adm('POST', '/api/backup/agora');
  await new Promise((r) => setTimeout(r, 1100));
  const b2 = (await adm('POST', '/api/backup/agora')).corpo;
  assert.deepEqual(readdirSync(pasta2), [b2.arquivo], 'mantém só a cópia mais recente');
  const dl = await adm('GET', `/api/backup/baixar/${encodeURIComponent(b2.arquivo)}`);
  assert.equal(dl.status, 200);
  assert.equal(dl.corpo.subarray(0, 5).toString(), 'CABK1');
  assert.equal((await adm('GET', '/api/backup/baixar/..%2Fconfig.json')).status >= 400, true);
  assert.ok((await adm('GET', '/api/backup/pastas')).corpo.pastas.length > 0);
  assert.equal((await adm('POST', '/api/backup/verificar-pasta', { pasta: join(TMP, 'nova-pasta') })).status, 200);
  const lista = (await lic('GET', '/api/licenciador/backups')).corpo;
  assert.equal(lista.backups.length, 1);
  const imp = await lic('POST', `/api/licenciador/importar?arquivo=${encodeURIComponent(b2.arquivo)}`, undefined, { 'X-Senha-Backup': b64(SENHA_BACKUP) });
  assert.equal(imp.status, 200, 'importar backup da pasta configurada');
  await reentrar();
});

test('[F27] [F37] retenção nos relatórios e fotos de eventos', async () => {
  const dirEv = join(DADOS, 'eventos');
  mkdirSync(dirEv, { recursive: true });
  writeFileSync(join(dirEv, 'ev-antigo.jpg'), Buffer.from('x'));
  writeFileSync(join(dirEv, 'ev-novo.jpg'), Buffer.from('x'));
  const velho = (Date.now() - 60 * 86400000) / 1000;
  utimesSync(join(dirEv, 'ev-antigo.jpg'), velho, velho);
  assert.equal((await anon('GET', '/eventos-fotos/ev-novo.jpg')).status, 401, 'foto de evento exige login');
  assert.equal((await lic('GET', '/eventos-fotos/ev-novo.jpg')).status, 200);
  const r = (await adm('PUT', '/api/retencao', { mesesHistorico: 12, diasFotosEventos: 30 })).corpo;
  assert.ok(r.ultimoResultado.fotos >= 1);
  assert.ok(!existsSync(join(dirEv, 'ev-antigo.jpg')) && existsSync(join(dirEv, 'ev-novo.jpg')), 'só a foto antiga é eliminada');
  const hoje = new Date().toLocaleDateString('sv-SE');
  const x = await adm('GET', `/api/relatorio/acessos.xlsx?inicio=${hoje}`);
  const planilha = lerZip(x.corpo)['xl/worksheets/sheet1.xml'];
  assert.match(planilha, /Política de retenção \(LGPD\)/, 'política explícita no Excel');
});

test('[F06] licenciador acessa fotos, logos, SSE e downloads', async () => {
  const foto = (await lic('GET', '/api/responsaveis')).corpo.find((r) => r.foto)?.foto;
  if (foto) assert.equal((await lic('GET', `/fotos/${foto}`)).status, 200);
  await lic('PUT', '/api/identidade', { logo: FOTO });
  const logo = (await lic('GET', '/api/identidade')).corpo.logo;
  assert.equal((await lic('GET', `/marca/${logo}`)).status, 200);
  const ctrl = new AbortController();
  const s = await fetch(B + '/api/painel/stream', { headers: { Cookie: lic.cookie() }, signal: ctrl.signal });
  assert.equal(s.status, 200); ctrl.abort();
  for (const tipo of ['retiradas', 'acessos']) assert.equal((await lic('GET', `/api/relatorio/${tipo}.xlsx`)).status, 200);
});

// Servidor SMTP falso (sem TLS) para testar o envio sem internet: guarda as mensagens recebidas.
function smtpFalso() {
  const recebidos = [];
  const srv = net.createServer((s) => {
    let buf = '', dados = false, msg = '', de = '', para = '', auth = '';
    s.write('220 falso ESMTP\r\n');
    s.on('data', (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const l = buf.slice(0, i); buf = buf.slice(i + 2);
        if (dados) {
          if (l === '.') { dados = false; recebidos.push({ de, para, auth, msg }); s.write('250 OK\r\n'); } else msg += l + '\n';
          continue;
        }
        if (/^EHLO/i.test(l)) s.write('250-falso\r\n250 AUTH PLAIN LOGIN\r\n');
        else if (/^AUTH PLAIN/i.test(l)) { auth = Buffer.from(l.split(' ')[2], 'base64').toString(); s.write(auth.endsWith('\0chave-certa') ? '235 OK\r\n' : '535 Authentication failed\r\n'); }
        else if (/^MAIL FROM/i.test(l)) { de = l; s.write('250 OK\r\n'); }
        else if (/^RCPT TO/i.test(l)) { para = l; s.write('250 OK\r\n'); }
        else if (/^DATA/i.test(l)) { dados = true; msg = ''; s.write('354 go\r\n'); }
        else if (/^QUIT/i.test(l)) { s.write('221 bye\r\n'); s.end(); }
        else s.write('500 ?\r\n');
      }
    });
    s.on('error', () => {});
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, porta: srv.address().port, recebidos })));
}
// Corpo legível de uma mensagem MIME com partes em base64.
const textoMime = (msg) => msg.split(/\n--b_[0-9a-f]+/).map((parte) => {
  const [cab, ...corpo] = parte.split('\n\n');
  return /base64/i.test(cab) ? Buffer.from(corpo.join('').replace(/\s+/g, ''), 'base64').toString('utf8') : parte;
}).join('\n');

test('[F42] [F43] e-mail do usuário, SMTP do licenciador e "Esqueceu a senha?"', async () => {
  const { srv, porta, recebidos } = await smtpFalso();
  try {
    assert.equal((await anon('GET', '/api/senha/disponivel')).corpo.disponivel, false, 'sem SMTP: indisponível');
    assert.equal((await anon('POST', '/api/senha/esqueci', { identificador: 'admin' })).status, 503);
    assert.equal((await adm('GET', '/api/licenciador/smtp')).status, 403, 'escola não configura SMTP');
    const padrao = (await lic('GET', '/api/licenciador/smtp')).corpo;
    assert.equal(padrao.host, 'smtp-relay.brevo.com'); assert.equal(padrao.porta, 587); assert.equal(padrao.seguranca, 'starttls');
    assert.equal((await lic('PUT', '/api/licenciador/smtp', { usuario: 'smtp-relay.brevo.com' })).status, 400, 'login não é o servidor');
    const cfg = { host: '127.0.0.1', porta, seguranca: 'nenhuma', usuario: 'login@smtp-brevo.com', senha: 'chave-errada', remetenteEmail: 'nao-responda@escola.com.br', remetenteNome: 'Escola Teste', urlSistema: 'http://escola.local:3000' };
    const salvo = (await lic('PUT', '/api/licenciador/smtp', cfg)).corpo;
    assert.equal(salvo.temSenha, true); assert.ok(!('senha' in salvo), 'chave não volta para a tela');
    const db = new DatabaseSync(join(DADOS, 'escola.db'));
    assert.match(JSON.parse(db.prepare("SELECT valor FROM estado WHERE chave = 'smtp'").get().valor).senha, /^enc1:/, 'chave SMTP cifrada');
    db.close();
    const falha = await lic('POST', '/api/licenciador/smtp/testar', { para: 'eu@teste.com' });
    assert.equal(falha.status, 502); assert.match(falha.corpo.erro, /chave SMTP incorretos/);
    await lic('PUT', '/api/licenciador/smtp', { senha: 'chave-certa' });
    assert.equal((await lic('POST', '/api/licenciador/smtp/testar', { para: 'eu@teste.com' })).status, 200, 'teste enviado');
    assert.match(recebidos.at(-1).para, /eu@teste\.com/);
    assert.match(Buffer.from(/Subject: =\?UTF-8\?B\?([^?]+)\?=/.exec(recebidos.at(-1).msg)[1], 'base64').toString(), /^Teste de e-mail/, 'assunto em UTF-8');

    // E-mail no cadastro de usuário
    const perfis = (await adm('GET', '/api/perfis')).corpo;
    assert.equal((await adm('POST', '/api/usuarios', { nome: 'Maria', login: 'maria.esq', email: 'invalido', senha: 'senha123', perfil_id: perfis[0].id })).status, 400);
    const u = (await adm('POST', '/api/usuarios', { nome: 'Maria Esquecida', login: 'maria.esq', email: 'Maria@Escola.com.br', senha: 'senha123', perfil_id: perfis[0].id })).corpo;
    assert.equal((await adm('GET', '/api/usuarios')).corpo.find((x) => x.id === u.id).email, 'maria@escola.com.br');

    // Esqueceu a senha
    assert.equal((await anon('GET', '/api/senha/disponivel')).corpo.disponivel, true);
    const antes = recebidos.length;
    const r1 = await anon('POST', '/api/senha/esqueci', { identificador: 'ninguem@x.com' });
    assert.equal(r1.status, 200, 'mesma resposta para quem não existe');
    const r2 = await anon('POST', '/api/senha/esqueci', { identificador: 'MARIA@escola.com.br' });
    assert.equal(r2.corpo.mensagem, r1.corpo.mensagem, 'não revela se o e-mail existe');
    for (let i = 0; i < 40 && recebidos.length === antes; i++) await new Promise((ok) => setTimeout(ok, 50));
    assert.equal(recebidos.length, antes + 1, 'só um e-mail (para a Maria)');
    const corpo = textoMime(recebidos.at(-1).msg);
    const link = /http:\/\/escola\.local:3000\/redefinir-senha\?token=([A-Za-z0-9_%-]+)/.exec(corpo);
    assert.ok(link, 'link usa o endereço configurado');
    const token = decodeURIComponent(link[1]);
    const maria = cliente();
    await maria('POST', '/api/login', { login: 'maria.esq', senha: 'senha123' });
    assert.equal((await anon('POST', '/api/senha/conferir', { token: 'x' })).status, 400);
    assert.equal((await anon('POST', '/api/senha/conferir', { token })).corpo.login, 'maria.esq');
    assert.equal((await anon('POST', '/api/senha/redefinir', { token, nova: '123' })).status, 400, 'senha curta');
    assert.equal((await anon('POST', '/api/senha/redefinir', { token, nova: 'nova-senha-1' })).status, 200);
    assert.equal((await maria('GET', '/api/eu')).status, 401, 'sessões antigas encerradas');
    assert.equal((await anon('POST', '/api/senha/redefinir', { token, nova: 'outra-senha-2' })).status, 400, 'link de uso único');
    const nova = cliente();
    assert.equal((await nova('POST', '/api/login', { login: 'maria.esq', senha: 'nova-senha-1' })).status, 200);
    assert.equal((await nova('GET', '/api/eu')).corpo.trocarSenha, false, 'não exige trocar de novo');
    assert.equal((await anon('GET', '/redefinir-senha')).status, 200, 'página pública');
    for (let i = 0; i < 4; i++) await anon('POST', '/api/senha/esqueci', { identificador: 'x' });
    assert.equal((await anon('POST', '/api/senha/esqueci', { identificador: 'x' })).status, 429, 'limite por IP');
  } finally { srv.close(); }
});

test('[F48] e-mail semanal mantém a chave SMTP do Brevo ativa', async () => {
  const { srv, porta, recebidos } = await smtpFalso();
  try {
    await lic('PUT', '/api/licenciador/smtp', { host: '127.0.0.1', porta, seguranca: 'nenhuma', usuario: 'login@smtp-brevo.com', senha: 'chave-certa', remetenteEmail: 'nao-responda@escola.com.br', manterAtivaPara: '' });
    let c = (await lic('GET', '/api/licenciador/smtp')).corpo;
    assert.equal(c.manterAtiva.ativo, false, 'sem destino: desligado');
    assert.equal((await lic('POST', '/api/licenciador/smtp/manter-ativa')).status, 400, 'exige destino');
    assert.equal((await lic('PUT', '/api/licenciador/smtp', { manterAtivaPara: 'invalido' })).status, 400);
    c = (await lic('PUT', '/api/licenciador/smtp', { manterAtivaPara: 'Fornecedor@Teste.com' })).corpo;
    assert.equal(c.manterAtivaPara, 'fornecedor@teste.com');
    assert.equal(c.manterAtiva.ativo, true);
    assert.equal(c.manterAtiva.ultimoOk, null, 'nunca enviado');
    assert.ok(Date.parse(c.manterAtiva.proximo) <= Date.now() + 1000, 'nunca enviado: envio já devido');
    assert.equal((await adm('POST', '/api/licenciador/smtp/manter-ativa')).status, 403, 'só o licenciador');

    const antes = recebidos.length;
    const r = await lic('POST', '/api/licenciador/smtp/manter-ativa');
    assert.equal(r.status, 200);
    assert.equal(recebidos.length, antes + 1);
    assert.match(recebidos.at(-1).para, /fornecedor@teste.com/);
    assert.match(textoMime(recebidos.at(-1).msg), /manter a chave SMTP|chave SMTP do Brevo/);
    const m = r.corpo.manterAtiva;
    assert.ok(m.ultimoOk, 'registra o envio');
    const dias = (Date.parse(m.proximo) - Date.parse(m.ultimoOk)) / 86400_000;
    assert.ok(Math.abs(dias - 7) < 0.01, 'próximo envio em 7 dias');

    // Falha (chave errada): registra o erro e mantém o último sucesso
    await lic('PUT', '/api/licenciador/smtp', { senha: 'chave-errada' });
    assert.equal((await lic('POST', '/api/licenciador/smtp/manter-ativa')).status, 502);
    const f = (await lic('GET', '/api/licenciador/smtp')).corpo.manterAtiva;
    assert.match(f.ultimoErro, /chave SMTP/);
    assert.equal(f.ultimoOk, m.ultimoOk);
    await lic('PUT', '/api/licenciador/smtp', { senha: 'chave-certa', manterAtivaPara: '' });
  } finally { srv.close(); }
});

test('[F44] modo escuro: script de tema no <head> e paleta escura no CSS', async () => {
  const js = await (await fetch(B + '/js/tema.js')).text();
  assert.match(js, /data-alternar-tema/);
  const css = await (await fetch(B + '/css/tema.css')).text();
  assert.match(css, /:root\[data-tema="escuro"\]/);
  for (const pag of ['/admin', '/painel.html', '/licenciador', '/redefinir-senha']) {
    const html = await (await fetch(B + pag)).text();
    const head = html.split('</head>')[0];
    assert.ok(head.indexOf('/js/tema.js') > 0 && head.indexOf('/js/tema.js') < head.indexOf('/js/icones.js'), `${pag}: tema.js no <head>`);
  }
});

test('cadastros sem memória: o navegador não sugere dados digitados antes', async () => {
  const js = await (await fetch(B + '/js/sem-memoria.js')).text();
  assert.match(js, /'autocomplete', 'off'/); assert.match(js, /new-password/); assert.match(js, /MutationObserver/);
  for (const pag of ['/admin', '/painel.html', '/licenciador', '/redefinir-senha']) {
    const html = await (await fetch(B + pag)).text();
    assert.ok(html.includes('<script src="/js/sem-memoria.js"></script>'), `${pag}: carrega sem-memoria.js`);
  }
});

test('[F45] usuários de acesso total: administração completa da escola, sem gerar tokens', async () => {
  assert.equal((await adm('POST', '/api/licenciador/geradores', { nome: 'X', login: 'x.gen', senha: 'senha-gerador-1' })).status, 403, 'escola não cria');
  assert.equal((await lic('POST', '/api/licenciador/geradores', { nome: 'Suporte', login: 'licenciador', senha: 'senha-gerador-1' })).status, 400, 'login do licenciador');
  assert.equal((await lic('POST', '/api/licenciador/geradores', { nome: 'Suporte', login: 'sup.sul', senha: 'curta' })).status, 400, 'senha curta');
  const g = (await lic('POST', '/api/licenciador/geradores', { nome: 'Suporte Sul', login: 'sup.sul', senha: 'senha-gerador-1' })).corpo;
  assert.ok(g.id);
  assert.ok(!(await adm('GET', '/api/usuarios')).corpo.some((u) => u.login === 'sup.sul'), 'oculto para a escola');
  assert.equal((await adm('PUT', `/api/usuarios/${g.id}`, { nome: 'x', login: 'sup.sul', perfil_id: ids.portaria })).status, 404, 'escola não edita');

  const gen = cliente();
  assert.equal((await gen('POST', '/api/login', { login: 'sup.sul', senha: 'senha-gerador-1' })).status, 200);
  const eu = (await gen('GET', '/api/eu')).corpo;
  assert.equal(eu.trocarSenha, true, 'troca a senha no primeiro acesso');
  assert.ok(!eu.permissoes.includes('licencas.tokens') && !eu.permissoes.includes('licencas.gerar'), 'não gera tokens nem é licenciador');
  const daEscola = (await lic('GET', '/api/perfis')).corpo.find((p) => p.nome === 'Administrador').permissoes;
  for (const p of daEscola) assert.ok(eu.permissoes.includes(p), `tem a permissão da escola ${p}`);
  assert.equal((await gen('GET', '/api/usuarios')).status, 403, 'antes de trocar a senha');
  assert.equal((await gen('POST', '/api/eu/senha', { atual: 'senha-gerador-1', nova: 'senha-gerador-2' })).status, 200);

  // Administração da escola: tudo liberado (inclusive reset de fábrica)
  for (const url of ['/api/responsaveis', '/api/usuarios', '/api/perfis', '/api/licencas', '/api/fila', '/api/dispositivos', '/api/turmas', '/api/alunos', '/api/diagnostico/rotas']) {
    assert.equal((await gen('GET', url)).status, 200, `GET ${url} liberado`);
  }
  assert.ok(!(await gen('GET', '/api/usuarios')).corpo.some((u) => u.login === 'sup.sul' || u.login === 'licenciador'), 'acessos ocultos continuam ocultos');
  assert.equal((await gen('POST', '/api/dispositivos/999999/reset-fabrica', { modo: 'manter', senha: 'senha-gerador-2', confirmacao: 'x' })).status, 404, 'reset de fábrica liberado (inexistente → 404, não 403)');
  assert.equal((await adm('POST', '/api/dispositivos/999999/reset-fabrica', { modo: 'manter', senha: 'x', confirmacao: 'x' })).status, 403, 'admin da escola continua sem reset');

  // Licenciamento: nada (nem gerar tokens)
  const soLicenciador = [['POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01' }], ['GET', '/api/licenciador/tokens'],
    ['POST', '/api/licenciador/revogar', { id: 'x' }], ['GET', '/api/licenciador/licencas'], ['GET', '/api/licenciador/smtp'],
    ['GET', '/api/licenciador/geradores'], ['POST', '/api/licenciador/geradores', { nome: 'Y', login: 'y.gen', senha: 'senha-gerador-9' }],
    ['POST', '/api/licenciador/importar'], ['GET', '/api/licenciador/backups'], ['GET', '/api/licenciador/redefinir']];
  for (const [m, url, corpo] of soLicenciador) {
    const st = (await gen(m, url, corpo)).status;
    assert.ok(st === 403 || st === 404, `${m} ${url} só do licenciador (veio ${st})`);
  }
  const rotasTodas = (await lic('GET', '/api/diagnostico/rotas')).corpo;
  for (const r of rotasTodas.filter((x) => x.metodo === 'GET' && !x.publica && !x.rota.includes(':') && x.rota.startsWith('/api/licenciador'))) {
    assert.equal((await gen('GET', r.rota)).status, 403, `GET ${r.rota} fechado`);
  }

  // Licenciador gerencia: inativa (derruba a sessão), exclui
  assert.ok((await lic('GET', '/api/licenciador/geradores')).corpo.some((x) => x.id === g.id));
  await lic('PUT', `/api/licenciador/geradores/${g.id}`, { nome: 'Suporte Sul', login: 'sup.sul', ativo: false });
  assert.equal((await gen('GET', '/api/eu')).status, 401, 'inativo perde a sessão');
  assert.equal((await gen('POST', '/api/login', { login: 'sup.sul', senha: 'senha-gerador-2' })).status, 403, 'inativo não entra');
  assert.equal((await lic('DELETE', `/api/licenciador/geradores/${g.id}`)).status, 200);
  assert.equal((await lic('DELETE', `/api/licenciador/geradores/${ids.licenciador}`)).status, 404, 'não exclui o licenciador por aqui');
});

test('[F46] vínculo aluno × responsável pelos dois lados e painel atualizado na hora', async () => {
  const tur = (await adm('POST', '/api/turmas', { nome: 'Vínculo T1' })).corpo.id;
  const al = (await adm('POST', '/api/alunos', { nome: 'Igor Vínculo', turma_id: tur, foto: FOTO })).corpo.id;
  const rs = (await adm('POST', '/api/responsaveis', { nome: 'Resp Vínculo', foto: FOTO, alunos: [] })).corpo.id;
  await adm('POST', `/api/simular/${rs}`);
  const item = () => adm('GET', '/api/fila').then((r) => r.corpo.aguardando.find((x) => x.responsavel.id === rs));
  assert.deepEqual((await item()).criancas, [], 'começa sem aluno');

  // Painel aberto (stream SSE): editar o responsável avisa os painéis com a fila nova
  const ctrl = new AbortController();
  const stream = await fetch(B + '/api/painel/stream', { headers: { Cookie: adm.cookie() }, signal: ctrl.signal });
  const leitor = stream.body.getReader();
  let texto = '';
  const esperarFilaCom = async (nome) => {
    const fim = Date.now() + 4000;
    while (Date.now() < fim) {
      const { value } = await Promise.race([leitor.read(), new Promise((ok) => setTimeout(() => ok({}), 300))]);
      if (value) texto += Buffer.from(value).toString();
      const eventos = texto.split('\n\n').filter((e) => e.startsWith('event: fila'));
      if (eventos.some((e) => e.includes(nome))) return true;
    }
    return false;
  };
  await adm('PUT', `/api/responsaveis/${rs}`, { nome: 'Resp Vínculo', alunos: [al] });
  assert.ok(await esperarFilaCom('Igor Vínculo'), 'painel recebe a fila com o aluno vinculado');
  assert.equal((await item()).criancas[0].nome, 'Igor Vínculo');

  // Pelo lado do aluno
  assert.equal((await adm('PUT', `/api/alunos/${al}`, { nome: 'Igor Vínculo', turma_id: tur, responsaveis: [999999] })).status, 400, 'responsável inexistente');
  await adm('PUT', `/api/alunos/${al}`, { nome: 'Igor Vínculo', turma_id: tur, responsaveis: [] });
  assert.deepEqual((await item()).criancas, [], 'desvinculado pelo aluno');
  texto = '';
  await adm('PUT', `/api/alunos/${al}`, { nome: 'Igor Renomeado', turma_id: tur, responsaveis: [rs] });
  assert.ok(await esperarFilaCom('Igor Renomeado'), 'painel recebe a mudança feita no aluno');
  assert.deepEqual((await adm('GET', '/api/responsaveis')).corpo.find((r) => r.id === rs).alunos, [al], 'vínculo visível no responsável');
  assert.equal((await adm('PUT', `/api/alunos/${al}`, { nome: 'Igor Renomeado', turma_id: tur })).status, 200, 'sem a lista, vínculos ficam como estão');
  assert.deepEqual((await adm('GET', '/api/responsaveis')).corpo.find((r) => r.id === rs).alunos, [al]);
  ctrl.abort();
});

test('[F47] aluno com vários responsáveis: painel avisa que já foi retirado hoje', async () => {
  const tur = (await adm('POST', '/api/turmas', { nome: 'Retirado T1' })).corpo.id;
  const a1 = (await adm('POST', '/api/alunos', { nome: 'Bia Retirada', turma_id: tur, foto: FOTO })).corpo.id;
  const a2 = (await adm('POST', '/api/alunos', { nome: 'Caio Irmão', turma_id: tur, foto: FOTO })).corpo.id;
  const mae = (await adm('POST', '/api/responsaveis', { nome: 'Mãe Retirada', parentesco: 'Mãe', foto: FOTO, alunos: [a1] })).corpo.id;
  const pai = (await adm('POST', '/api/responsaveis', { nome: 'Pai Retirada', parentesco: 'Pai', foto: FOTO, alunos: [a1, a2] })).corpo.id;
  const avo = (await adm('POST', '/api/responsaveis', { nome: 'Avó Retirada', foto: FOTO, alunos: [a1] })).corpo.id;
  const item = async (rs) => (await adm('GET', '/api/fila')).corpo.aguardando.find((x) => x.responsavel.id === rs);

  await adm('POST', `/api/simular/${mae}`);
  await adm('POST', `/api/simular/${pai}`);
  assert.equal((await item(pai)).jaRetirados, 0, 'ninguém retirado ainda');
  assert.equal((await item(pai)).criancas.find((c) => c.id === a1).retirado, undefined);

  // A mãe retira a Bia: o card do pai (ainda aguardando) passa a marcar a Bia como já retirada
  assert.equal((await adm('POST', `/api/fila/${(await item(mae)).id}/entregar`, {})).status, 200);
  const p = await item(pai);
  assert.equal(p.jaRetirados, 1, 'parcial: 1 de 2');
  const bia = p.criancas.find((c) => c.id === a1);
  assert.equal(bia.retirado.por, 'Mãe Retirada');
  assert.equal(bia.retirado.parentesco, 'Mãe');
  assert.equal(bia.retirado.mesmo, false);
  assert.ok(bia.retirado.em, 'horário da retirada');
  assert.equal(p.criancas.find((c) => c.id === a2).retirado, undefined, 'irmão ainda não retirado');

  // A avó chega depois: o único aluno dela já foi retirado (card todo em alerta)
  await adm('POST', `/api/simular/${avo}`);
  const v = await item(avo);
  assert.equal(v.jaRetirados, v.criancas.length, 'todos retirados');

  // Desfazer a entrega da mãe tira o aviso dos outros cards
  const ent = (await adm('GET', '/api/fila')).corpo.entregues.find((x) => x.responsavel.id === mae);
  await adm('POST', `/api/fila/${ent.id}/desfazer`);
  assert.equal((await item(pai)).jaRetirados, 0, 'desfazer remove o aviso');
  await adm('POST', `/api/fila/${ent.id}/entregar`, {});

  // A mãe passa de novo no leitor (outro segundo): aparece como retirado por ela mesma
  await new Promise((ok) => setTimeout(ok, 1100));
  await adm('POST', `/api/simular/${mae}`);
  assert.equal((await item(mae)).criancas[0].retirado.mesmo, true);
  for (const x of (await adm('GET', '/api/fila')).corpo.aguardando.filter((x) => [mae, pai, avo].includes(x.responsavel.id))) await adm('POST', `/api/fila/${x.id}/entregar`, {});
});

test('[F47] retirado só vale para hoje', async () => {
  const a = (await adm('POST', '/api/alunos', { nome: 'Ontem Aluno', foto: FOTO })).corpo.id;
  const r1 = (await adm('POST', '/api/responsaveis', { nome: 'Ontem R1', foto: FOTO, alunos: [a] })).corpo.id;
  const r2 = (await adm('POST', '/api/responsaveis', { nome: 'Ontem R2', foto: FOTO, alunos: [a] })).corpo.id;
  await adm('POST', `/api/simular/${r1}`);
  const it1 = (await adm('GET', '/api/fila')).corpo.aguardando.find((x) => x.responsavel.id === r1);
  await adm('POST', `/api/fila/${it1.id}/entregar`, {});
  // joga a entrega para ontem direto no banco
  const banco = new DatabaseSync(join(DADOS, 'escola.db'));
  banco.prepare("UPDATE fila_retirada SET chegada = datetime('now','localtime','-1 day'), entregue_em = datetime('now','localtime','-1 day') WHERE id = ?").run(it1.id);
  banco.close();
  await adm('POST', `/api/simular/${r2}`);
  const it2 = (await adm('GET', '/api/fila')).corpo.aguardando.find((x) => x.responsavel.id === r2);
  assert.equal(it2.jaRetirados, 0, 'retirada de ontem não conta');
  await adm('POST', `/api/fila/${it2.id}/entregar`, {});
});

test('[F53] atraso do responsável em relação ao horário de saída do aluno (tolerância do aluno)', async () => {
  // Tolerâncias: aluno e funcionário (cada uma vale para entrada e saída); validação e permissão
  assert.equal((await adm('PUT', '/api/horarios', { toleranciaAlunoMin: 500 })).status, 400, 'tolerância do aluno fora do limite');
  assert.match((await adm('PUT', '/api/horarios', { toleranciaFuncionarioMin: -1 })).corpo.erro, /Tolerância do funcionário/);
  assert.equal((await adm('PUT', '/api/horarios', { toleranciaAlunoMin: '' })).status, 400, 'vazio não vira zero');
  assert.equal((await port('GET', '/api/horarios')).status, 403, 'portaria não vê as tolerâncias');
  const h = (await adm('PUT', '/api/horarios', { toleranciaAlunoMin: '10', toleranciaFuncionarioMin: 5 })).corpo;
  assert.deepEqual([h.toleranciaAlunoMin, h.toleranciaFuncionarioMin], [10, 5]);
  assert.ok(!('manha' in h) && !('toleranciaEntradaMin' in h), 'sem horários de período nem tolerâncias antigas');

  // Turma não tem mais horário (os horários ficam no cadastro do aluno)
  const turma = (await adm('POST', '/api/turmas', { nome: 'Turma Sem Horário', periodo: 'Manhã', horario_saida: '07:00' })).corpo.id;
  const t = (await adm('GET', '/api/turmas')).corpo.find((x) => x.id === turma);
  assert.ok(!t.horario_saida && !('saida' in t), 'horário da turma ignorado');
  assert.ok(!('saida_turma' in (await adm('GET', '/api/alunos')).corpo[0]), 'aluno sem saída da turma');

  const agora = new Date();
  const minDia = agora.getHours() * 60 + agora.getMinutes();
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const podeAtrasar = minDia >= 41 && minDia <= 23 * 60 + 50; // evita virada da meia-noite
  const saidaA = podeAtrasar ? hhmm(minDia - 40) : '00:01';
  // entrada = saída: toda passagem é retirada, comparada à saída do aluno
  const alunoA = (await adm('POST', '/api/alunos', { nome: 'Lia Atraso', turma_id: turma, horario_entrada: '00:00', horario_saida: saidaA })).corpo.id;
  const alunoB = (await adm('POST', '/api/alunos', { nome: 'Rui Folga', turma_id: turma, horario_entrada: '00:00', horario_saida: '23:59' })).corpo.id;
  const respA = (await adm('POST', '/api/responsaveis', { nome: 'Pai Atrasado', parentesco: 'Pai', foto: FOTO, alunos: [alunoA], consentimento: true })).corpo.id;
  const respB = (await adm('POST', '/api/responsaveis', { nome: 'Mãe Pontual', parentesco: 'Mãe', foto: FOTO, alunos: [alunoB], consentimento: true })).corpo.id;
  await adm('POST', `/api/simular/${respA}`);
  await adm('POST', `/api/simular/${respB}`);

  // Rui (00:00–23:59) de manhã seria entrega: a portaria marca como retirada ("Trocar para retirada")
  const itemB0 = (await port('GET', '/api/fila')).corpo.aguardando.find((f) => f.responsavel_id === respB);
  if (itemB0.movimento !== 'retirada') await port('POST', `/api/fila/${itemB0.id}/movimento`, { movimento: 'retirada' });
  // Painel: o atraso fica gravado na chegada
  const fila = (await port('GET', '/api/fila')).corpo.aguardando;
  const itemA = fila.find((f) => f.responsavel_id === respA), itemB = fila.find((f) => f.responsavel_id === respB);
  assert.equal(itemB.atraso_min, 0, 'chegou antes da saída: sem atraso');
  assert.equal(itemB.movimento, 'retirada'); assert.equal(itemB.situacao, 'adiantado', 'bem antes da saída (23:59): adiantado');
  assert.equal(itemB.saida_prevista, '23:59');
  if (podeAtrasar) {
    assert.ok(itemA.atraso_min >= 40 && itemA.atraso_min <= 42, `atraso de ~40 min (veio ${itemA.atraso_min})`);
    assert.equal(itemA.situacao, 'atrasado'); assert.equal(itemA.diferenca_min, itemA.atraso_min);
    assert.equal(itemA.saida_prevista, saidaA, 'saída do cadastro do aluno');
    const soAtr = (await adm('GET', '/api/retiradas?situacao=atrasado')).corpo;
    assert.ok(soAtr.some((f) => f.id === itemA.id) && soAtr.every((f) => f.situacao === 'atrasado'), 'filtro: atrasados');
    assert.ok((await adm('GET', '/api/retiradas?situacao=adiantado')).corpo.some((f) => f.id === itemB.id), 'filtro: adiantados');
    // Pontualidade por movimento: A = retirada atrasada, B = retirada adiantada
    const ids = async (s) => (await adm('GET', `/api/retiradas?situacao=${s}`)).corpo.map((f) => f.id);
    const rAtr = await ids('retirada_atrasada'), rAdi = await ids('retirada_adiantada'), eAdi = await ids('entrega_adiantada'), eAtr = await ids('entrega_atrasada'), fora = await ids('fora');
    assert.ok(rAtr.includes(itemA.id) && !rAtr.includes(itemB.id), 'retirada atrasada');
    assert.ok(rAdi.includes(itemB.id) && !rAdi.includes(itemA.id), 'retirada adiantada');
    assert.ok(!eAdi.includes(itemA.id) && !eAdi.includes(itemB.id) && !eAtr.includes(itemA.id) && !eAtr.includes(itemB.id), 'retiradas não aparecem nos filtros de entrega');
    assert.ok(fora.includes(itemA.id) && fora.includes(itemB.id), 'fora do horário: atrasados e adiantados');
    assert.ok((await ids('xyz')).includes(itemA.id), 'valor inválido é ignorado');
    assert.equal((await adm('GET', '/api/relatorio/retiradas.xlsx?situacao=retirada_atrasada')).status, 200, 'Excel com o filtro');
    const so = (await adm('GET', '/api/retiradas?atrasados=1')).corpo;
    assert.ok(so.length >= 1 && so.every((f) => f.atraso_min > 0), 'filtro só atrasados');
    assert.ok(!so.some((f) => f.id === itemB.id));
    const atr = (await adm('GET', '/api/atrasos')).corpo;
    assert.ok(atr.resumo.atrasadas >= 1 && atr.resumo.avaliadas >= 2);
    const linha = atr.responsaveis.find((x) => x.responsavel === 'Pai Atrasado');
    assert.equal(linha.vezes, 1); assert.ok(linha.alunos.includes('Lia Atraso'));
    assert.ok(atr.alunos.some((x) => x.aluno === 'Lia Atraso'));
    assert.ok(!atr.responsaveis.some((x) => x.responsavel === 'Mãe Pontual'), 'pontual fora do ranking');
    assert.equal((await port('GET', '/api/atrasos')).status, 403, 'portaria não vê o relatório');
    const xlsx = await adm('GET', '/api/relatorio/atrasos.xlsx');
    assert.equal(xlsx.status, 200); assert.ok(xlsx.corpo.length > 500);
  }

  // Tolerância do aluno: com 50 min, o mesmo atraso de ~40 min fica "no horário"
  if (podeAtrasar) {
    await port('POST', `/api/fila/${itemA.id}/entregar`, {});
    await adm('PUT', '/api/horarios', { toleranciaAlunoMin: 50 });
    await new Promise((r) => setTimeout(r, 1100));
    // O mesmo pai volta: a Lia já foi retirada, então não há atraso a registrar
    await adm('POST', `/api/simular/${respA}`);
    const itemA2 = (await port('GET', '/api/fila')).corpo.aguardando.find((f) => f.responsavel_id === respA);
    assert.equal(itemA2.situacao, null, 'aluno já retirado não gera atraso'); assert.equal(itemA2.atraso_min, null);
    await port('POST', `/api/fila/${itemA2.id}/entregar`, {});
    // Outro aluno com a mesma saída: ~40 min de atraso fica "no horário" com 50 min de tolerância
    const alunoC = (await adm('POST', '/api/alunos', { nome: 'Lia Tolerância', turma_id: turma, horario_entrada: '00:00', horario_saida: saidaA })).corpo.id;
    const respC = (await adm('POST', '/api/responsaveis', { nome: 'Pai Tolerância', parentesco: 'Pai', foto: FOTO, alunos: [alunoC], consentimento: true })).corpo.id;
    await adm('POST', `/api/simular/${respC}`);
    const itemC = (await port('GET', '/api/fila')).corpo.aguardando.find((f) => f.responsavel_id === respC);
    assert.equal(itemC.situacao, 'no_horario', 'dentro da tolerância do aluno'); assert.equal(itemC.atraso_min, 0);
    await port('POST', `/api/fila/${itemC.id}/entregar`, {});
    await adm('DELETE', `/api/responsaveis/${respC}`);
    await adm('PUT', '/api/horarios', { toleranciaAlunoMin: 10 });
  }

  // Mudar o horário do aluno depois não altera o que já foi gravado
  await adm('PUT', `/api/alunos/${alunoB}`, { nome: 'Rui Folga', turma_id: turma, horario_entrada: '00:00', horario_saida: '00:01' });
  assert.equal((await port('GET', '/api/fila')).corpo.aguardando.find((f) => f.id === itemB.id).atraso_min, 0, 'histórico preservado');

  // Limpa para não afetar os demais testes
  for (const f of [itemA, itemB]) await port('POST', `/api/fila/${f.id}/entregar`, {});
  for (const r of [respA, respB]) await adm('DELETE', `/api/responsaveis/${r}`);
});

test('[F61] tipo do funcionário (interno/prestador) e filtros de tipo e cargo no histórico', async () => {
  assert.equal((await adm('POST', '/api/funcionarios', { nome: 'Func Tipo Ruim', vinculo: 'terceiro', foto: FOTO })).status, 400, 'tipo inválido');
  const fi = (await adm('POST', '/api/funcionarios', { nome: 'Func Interna', vinculo: 'interno', cargo: 'Secretaria', foto: FOTO, horario_entrada: '07:00', horario_saida: '17:00' })).corpo.id;
  const fp = (await adm('POST', '/api/funcionarios', { nome: 'Func Prestadora', vinculo: 'prestador', cargo: 'Jardinagem', foto: FOTO, horario_entrada: '07:00', horario_saida: '17:00' })).corpo.id;
  const lista = (await adm('GET', '/api/funcionarios')).corpo;
  assert.equal(lista.find((f) => f.id === fp).vinculo, 'prestador');
  await adm('PUT', `/api/funcionarios/${fp}`, { nome: 'Func Prestadora' });
  assert.equal((await adm('GET', '/api/funcionarios')).corpo.find((f) => f.id === fp).vinculo, 'prestador', 'edição parcial mantém o tipo');
  assert.ok((await adm('GET', '/api/historico/opcoes')).corpo.cargos.includes('Jardinagem'), 'cargos para o filtro');
  const fj = (await adm('POST', '/api/funcionarios', { nome: 'Func Jardim 2', vinculo: 'prestador', cargo: 'jardinagem ', foto: FOTO })).corpo.id;
  assert.equal((await adm('GET', '/api/historico/opcoes')).corpo.cargos.filter((c) => c.toLowerCase() === 'jardinagem').length, 1, 'cargo não se repete por maiúsculas/espaços');
  await adm('DELETE', `/api/funcionarios/${fj}`);
  const agoraUtc = Math.floor(Date.now() / 1000) - 60;
  for (const id of [fi, fp]) await fetch(B + '/notification', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ Events: [{ Code: 'AccessControl', Data: { UTC: agoraUtc, UserID: String(id), Status: 1, Method: 15, ErrorCode: 0 } }] }) });
  const hoje = new Date().toLocaleDateString('sv-SE');
  const freq = async (q) => (await adm('GET', `/api/frequencia?inicio=${hoje}&fim=${hoje}&${q}`)).corpo.dias.map((d) => d.funcionario);
  const ev = async (q) => (await adm('GET', `/api/eventos?inicio=${hoje}&fim=${hoje}&tipo=funcionario&${q}`)).corpo.map((e) => e.responsavel);
  assert.ok((await freq('vinculo=prestador')).includes('Func Prestadora')); assert.ok(!(await freq('vinculo=prestador')).includes('Func Interna'));
  assert.ok((await freq('vinculo=interno')).includes('Func Interna')); assert.ok(!(await freq('vinculo=interno')).includes('Func Prestadora'));
  assert.deepEqual([...new Set(await freq('cargo=jardinagem'))], ['Func Prestadora'], 'cargo sem diferenciar maiúsculas');
  assert.deepEqual([...new Set(await ev('vinculo=prestador&cargo=Jardinagem'))], ['Func Prestadora']);
  const dia = (await adm('GET', `/api/frequencia?inicio=${hoje}&fim=${hoje}&vinculo=prestador`)).corpo.dias.find((d) => d.funcionario === 'Func Prestadora');
  assert.equal(dia.vinculo, 'prestador');
  const x = await adm('GET', `/api/relatorio/frequencia.xlsx?inicio=${hoje}&fim=${hoje}&vinculo=prestador`);
  assert.equal(x.status, 200, 'Excel da frequência com filtro de tipo');
  for (const id of [fi, fp]) await adm('DELETE', `/api/funcionarios/${id}`);
});

test('[F58] horários de entrada/saída (aluno e funcionário) e histórico de funcionários', async () => {
  await adm('PUT', '/api/horarios', { toleranciaFuncionarioMin: 10 });
  // Funcionário: jornada no cadastro (normaliza e valida)
  assert.equal((await adm('POST', '/api/funcionarios', { nome: 'Func Hora Ruim', foto: FOTO, horario_entrada: '25:00' })).status, 400, 'hora inválida');
  const fA = (await adm('POST', '/api/funcionarios', { nome: 'Func Jornada', cargo: 'Secretaria', foto: FOTO, horario_entrada: '7:00', horario_saida: '17:00' })).corpo.id;
  const fB = (await adm('POST', '/api/funcionarios', { nome: 'Func Uma Passagem', cargo: 'Portaria', foto: FOTO, horario_entrada: '07:00', horario_saida: '17:00' })).corpo.id;
  const lista = (await adm('GET', '/api/funcionarios')).corpo;
  assert.equal(lista.find((f) => f.id === fA).horario_entrada, '07:00');
  assert.equal(lista.find((f) => f.id === fA).horario_saida, '17:00');
  // Editar sem mandar os horários mantém os atuais
  await adm('PUT', `/api/funcionarios/${fA}`, { nome: 'Func Jornada', cargo: 'Secretaria' });
  assert.equal((await adm('GET', '/api/funcionarios')).corpo.find((f) => f.id === fA).horario_saida, '17:00', 'mantém a jornada');

  // Passagens de hoje: A entra 07:25 (atraso 25), passa 12:00, sai 16:30 (30 min antes); B só passa 06:55
  const hoje = new Date();
  const utc = (h, m) => Math.floor(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), h, m).getTime() / 1000);
  const passar = (id, h, m) => fetch(B + '/notification', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ Events: [{ Code: 'AccessControl', Data: { UTC: utc(h, m), UserID: String(id), Status: 1, Method: 15, ErrorCode: 0 } }] }) });
  // B: ontem, uma passagem só (dia encerrado = sem registro de saída)
  for (const [id, h, m] of [[fA, 7, 25], [fA, 12, 0], [fA, 16, 30]]) assert.equal((await passar(id, h, m)).status, 200);
  assert.equal((await fetch(B + '/notification', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ Events: [{ Code: 'AccessControl', Data: { UTC: utc(6, 55) - 86400, UserID: String(fB), Status: 1, Method: 15, ErrorCode: 0 } }] }) })).status, 200);

  const dia = hoje.toLocaleDateString('sv-SE');
  const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1).toLocaleDateString('sv-SE');
  const fr = (await adm('GET', `/api/frequencia?inicio=${ontem}&fim=${dia}`)).corpo;
  const a = fr.dias.find((d) => d.id === fA), b = fr.dias.find((d) => d.id === fB);
  assert.equal(a.entrada, '07:25'); assert.equal(a.saida, '16:30'); assert.equal(a.passagens, 3);
  assert.equal(a.atraso_entrada_min, 25, 'atraso na entrada'); assert.equal(a.saida_antecipada_min, 30, 'saída antecipada');
  assert.match(a.situacao, /Entrada atrasada 25 min/); assert.match(a.situacao, /Saída adiantada 30 min/);
  assert.deepEqual(a.intervalo, ['12:00'], 'batida do meio é intervalo');
  assert.equal(a.situacao_entrada, 'atrasado'); assert.equal(a.situacao_saida, 'adiantado');
  assert.equal(b.saida, null, 'uma passagem: sem saída'); assert.equal(b.atraso_entrada_min, 0, 'entrou antes do horário');
  assert.equal(b.situacao, 'Sem registro de saída');
  assert.equal(b.situacao_entrada, 'no_horario', '06:55 com 07:00 e 10 min: no horário');
  // Uma batida só à tarde vira saída (não entrada); entrada adiantada fora da tolerância
  const fC = (await adm('POST', '/api/funcionarios', { nome: 'Func Só Saída', foto: FOTO, horario_entrada: '08:00', horario_saida: '17:00' })).corpo.id;
  const fD = (await adm('POST', '/api/funcionarios', { nome: 'Func Madrugador', foto: FOTO, horario_entrada: '08:00', horario_saida: '17:00' })).corpo.id;
  const passarOntem = (id, h, m) => fetch(B + '/notification', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ Events: [{ Code: 'AccessControl', Data: { UTC: utc(h, m) - 86400, UserID: String(id), Status: 1, Method: 15, ErrorCode: 0 } }] }) });
  for (const [id, h, m] of [[fC, 17, 5], [fD, 7, 40], [fD, 17, 0]]) assert.equal((await passarOntem(id, h, m)).status, 200);
  const fr2 = (await adm('GET', `/api/frequencia?inicio=${ontem}&fim=${ontem}`)).corpo;
  const c = fr2.dias.find((d) => d.id === fC), dd = fr2.dias.find((d) => d.id === fD);
  assert.equal(c.entrada, null); assert.equal(c.saida, '17:05', 'batida das 17:05 é saída');
  assert.match(c.situacao, /Sem registro de entrada/); assert.equal(c.ocorrencia, true);
  assert.equal(dd.situacao_entrada, 'adiantado', '07:40 com 08:00 e 10 min: adiantado'); assert.match(dd.situacao, /Entrada adiantada 20 min/);
  assert.equal(dd.ocorrencia, false, 'chegar adiantado não é ocorrência');
  assert.ok(fr2.resumo.adiantados >= 1 && fr2.resumo.semEntrada >= 1);
  assert.ok(fr.resumo.atrasos >= 1 && fr.resumo.antecipadas >= 1 && fr.resumo.semSaida >= 1 && fr.resumo.funcionarios >= 2);
  const so = (await adm('GET', `/api/frequencia?inicio=${ontem}&fim=${dia}&atrasados=1`)).corpo;
  assert.ok(so.dias.every((d) => d.ocorrencia), 'só ocorrências');
  // Filtro Pontualidade (entrada/saída atrasada ou adiantada, fora do horário, no horário)
  const meus = [fA, fB, fC, fD]; // outros testes também criam funcionários hoje
  const pont = async (p) => (await adm('GET', `/api/frequencia?inicio=${ontem}&fim=${dia}&pontualidade=${p}`)).corpo.dias.map((d) => d.id).filter((id) => meus.includes(id));
  assert.deepEqual(await pont('entrada_atrasada'), [fA]);
  assert.deepEqual(await pont('entrada_adiantada'), [fD], 'entrada adiantada (não é "ocorrência", mas é filtrável)');
  assert.deepEqual(await pont('saida_adiantada'), [fA]);
  assert.deepEqual(await pont('saida_atrasada'), []);
  assert.deepEqual((await pont('fora')).sort((x, y) => x - y), [fA, fD].sort((x, y) => x - y), 'qualquer fora do horário');
  assert.ok(!(await pont('no_horario')).some((id) => [fA, fC, fD].includes(id)), 'no horário exclui quem tem ocorrência ou desvio');
  assert.equal((await adm('GET', `/api/frequencia?inicio=${ontem}&fim=${dia}&pontualidade=xyz`)).corpo.dias.length, (await adm('GET', `/api/frequencia?inicio=${ontem}&fim=${dia}`)).corpo.dias.length, 'valor inválido é ignorado');
  const xp = await adm('GET', `/api/relatorio/frequencia.xlsx?inicio=${ontem}&fim=${dia}&pontualidade=entrada_adiantada`);
  assert.equal(xp.status, 200); assert.equal(xp.corpo.subarray(0, 2).toString(), 'PK', 'Excel com o filtro');
  assert.equal((await adm('GET', `/api/frequencia?inicio=${dia}&busca=jornada`)).corpo.dias.length, 1, 'busca');
  assert.equal((await port('GET', '/api/frequencia')).status, 403, 'portaria não vê');
  const x = await adm('GET', `/api/relatorio/frequencia.xlsx?inicio=${dia}`);
  assert.equal(x.status, 200); assert.equal(x.corpo.subarray(0, 2).toString(), 'PK');

  // Histórico de alunos/responsáveis não mostra funcionários
  const acessos = (await adm('GET', `/api/eventos?inicio=${dia}&tipo=nao_funcionario`)).corpo;
  assert.ok(acessos.length >= 1 && !acessos.some((e) => e.tipo_pessoa === 'funcionario'), 'sem funcionários');
  assert.ok((await adm('GET', `/api/eventos?inicio=${dia}&tipo=funcionario`)).corpo.some((e) => e.responsavel === 'Func Jornada'));

  // Aluno: horário próprio de saída vale antes do da turma no atraso do responsável
  const turma = (await adm('POST', '/api/turmas', { nome: 'Turma Cedo', periodo: 'Manhã' })).corpo.id;
  assert.equal((await adm('POST', '/api/alunos', { nome: 'Aluno Hora Ruim', turma_id: turma, horario_saida: '7h' })).status, 400);
  const al = (await adm('POST', '/api/alunos', { nome: 'Aluno Saída Própria', turma_id: turma, horario_entrada: '7:10', horario_saida: '23:59' })).corpo.id;
  const alGet = (await adm('GET', '/api/alunos')).corpo.find((x) => x.id === al);
  assert.equal(alGet.horario_entrada, '07:10'); assert.equal(alGet.horario_saida, '23:59');
  await adm('PUT', `/api/alunos/${al}`, { nome: 'Aluno Saída Própria', turma_id: turma });
  assert.equal((await adm('GET', '/api/alunos')).corpo.find((x) => x.id === al).horario_saida, '23:59', 'editar sem horários mantém');
  assert.equal((await adm('PUT', `/api/alunos/${al}`, { nome: 'Aluno Saída Própria', turma_id: turma, horario_entrada: '', horario_saida: '23:59' })).status, 400, 'entrada obrigatória');
  assert.match((await adm('PUT', `/api/alunos/${al}`, { nome: 'Aluno Saída Própria', turma_id: turma, horario_entrada: '23:59', horario_saida: '23:59' })).corpo.erro, /entrada deve ser antes/, 'entrada igual à saída');
  assert.equal((await adm('POST', '/api/alunos', { nome: 'Aluno Invertido', turma_id: turma, horario_entrada: '13:00', horario_saida: '07:00' })).status, 400, 'entrada depois da saída');
  await adm('PUT', `/api/alunos/${al}`, { nome: 'Aluno Saída Própria', turma_id: turma, horario_entrada: '00:00', horario_saida: '23:59' });
  const resp = (await adm('POST', '/api/responsaveis', { nome: 'Resp Saída Própria', parentesco: 'Tia', foto: FOTO, alunos: [al], consentimento: true })).corpo.id;
  await adm('POST', `/api/simular/${resp}`);
  const item0 = (await port('GET', '/api/fila')).corpo.aguardando.find((f) => f.responsavel_id === resp);
  if (item0.movimento !== 'retirada') await port('POST', `/api/fila/${item0.id}/movimento`, { movimento: 'retirada' });
  const item = (await port('GET', '/api/fila')).corpo.aguardando.find((f) => f.responsavel_id === resp);
  assert.equal(item.saida_prevista, '23:59', 'usa a saída do cadastro do aluno');
  assert.equal(item.atraso_min, 0);
  await port('POST', `/api/fila/${item.id}/entregar`, {});

  // Entrega: 1º registro do aluno no dia, comparado à entrada
  const agoraM = new Date(); const minDia = agoraM.getHours() * 60 + agoraM.getMinutes();
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  if (minDia >= 31 && minDia <= 23 * 60 + 15) {
    await adm('PUT', '/api/horarios', { toleranciaAlunoMin: 10 });
    const alE = (await adm('POST', '/api/alunos', { nome: 'Aluno Entrega Tarde', turma_id: turma, horario_entrada: hhmm(minDia - 30), horario_saida: '23:59' })).corpo.id;
    const alC = (await adm('POST', '/api/alunos', { nome: 'Aluno Entrega Cedo', turma_id: turma, horario_entrada: hhmm(minDia + 20), horario_saida: '23:59' })).corpo.id;
    const rE = (await adm('POST', '/api/responsaveis', { nome: 'Resp Entrega Tarde', parentesco: 'Pai', foto: FOTO, alunos: [alE], consentimento: true })).corpo.id;
    const rC = (await adm('POST', '/api/responsaveis', { nome: 'Resp Entrega Cedo', parentesco: 'Mãe', foto: FOTO, alunos: [alC], consentimento: true })).corpo.id;
    await adm('POST', `/api/simular/${rE}`); await adm('POST', `/api/simular/${rC}`);
    let fila = (await port('GET', '/api/fila')).corpo.aguardando;
    const e1 = fila.find((f) => f.responsavel_id === rE), c1 = fila.find((f) => f.responsavel_id === rC);
    assert.equal(e1.movimento, 'entrega', '1º registro do dia: entrega');
    assert.equal(e1.situacao, 'atrasado'); assert.ok(e1.diferenca_min >= 30 && e1.diferenca_min <= 31);
    assert.equal(e1.atraso_min, null, 'entrega não entra no relatório de atrasos de retirada');
    assert.equal(c1.movimento, 'entrega'); assert.equal(c1.situacao, 'adiantado');
    // Leitura repetida com o card ainda na fila (até 30 min): não cria outro card
    await new Promise((ok) => setTimeout(ok, 1100)); // o mesmo segundo conta como uma passagem só
    await adm('POST', `/api/simular/${rE}`);
    fila = (await port('GET', '/api/fila')).corpo.aguardando.filter((f) => f.responsavel_id === rE);
    assert.deepEqual(fila.map((f) => f.movimento), ['entrega'], 'leitura repetida não duplica');
    const soEnt = (await adm('GET', '/api/retiradas?movimento=entrega')).corpo;
    assert.ok(soEnt.length >= 2 && soEnt.every((f) => f.movimento === 'entrega'), 'filtro: só entregas');
    // Confirmada a entrega, a próxima passagem do dia é RETIRADA (comparada à saída), e a entrega não conta como retirada
    const ent = fila[0];
    await port('POST', `/api/fila/${ent.id}/entregar`, {});
    await new Promise((ok) => setTimeout(ok, 1100));
    await adm('POST', `/api/simular/${rE}`);
    const ret = (await port('GET', '/api/fila')).corpo.aguardando.find((f) => f.responsavel_id === rE && f.movimento === 'retirada');
    assert.ok(ret, '2º registro do dia: retirada'); assert.equal(ret.horario_previsto, '23:59', 'comparada à saída');
    assert.equal(ret.jaRetirados, 0, 'entrega não conta como retirada');
    for (const x of (await port('GET', '/api/fila')).corpo.aguardando.filter((f) => [rE, rC].includes(f.responsavel_id))) await port('POST', `/api/fila/${x.id}/entregar`, {});
    const xr = await adm('GET', '/api/relatorio/retiradas.xlsx?situacao=atrasado');
    assert.equal(xr.status, 200); assert.equal(xr.corpo.subarray(0, 2).toString(), 'PK');
  }
});

test('[F59] recados do aluno: observação da entrada na saída, itens para devolver e conferência obrigatória', async () => {
  const espera = () => new Promise((ok) => setTimeout(ok, 1100)); // o mesmo segundo conta como uma passagem só
  // Telas: aba Recados no admin; contador e lista do dia no painel
  assert.match(await (await fetch(B + '/admin')).text(), /data-aba="recados" data-perm="recados"/);
  const painelHtml = await (await fetch(B + '/painel.html')).text();
  assert.match(painelHtml, /id="btn-recados"/); assert.match(painelHtml, /id="dlg-recados"/);
  const tur = (await adm('POST', '/api/turmas', { nome: 'Turma Recados', periodo: 'Manhã', horario_saida: '12:00' })).corpo.id;
  const ana = (await adm('POST', '/api/alunos', { nome: 'Ana Recado', turma_id: tur, horario_entrada: '07:30', horario_saida: '12:00' })).corpo.id;
  const beto = (await adm('POST', '/api/alunos', { nome: 'Beto Recado', turma_id: tur, horario_entrada: '07:30', horario_saida: '12:00' })).corpo.id;
  const mae = (await adm('POST', '/api/responsaveis', { nome: 'Mãe Recado', parentesco: 'Mãe', foto: FOTO, alunos: [ana, beto], consentimento: true })).corpo.id;
  const avo = (await adm('POST', '/api/responsaveis', { nome: 'Avó Recado', parentesco: 'Avó', foto: FOTO, alunos: [ana], consentimento: true })).corpo.id;
  const card = async (resp) => (await port('GET', '/api/fila')).corpo.aguardando.find((x) => x.responsavel_id === resp);
  const passar = async (resp, movimento) => {
    await adm('POST', `/api/simular/${resp}`);
    const c = await card(resp);
    assert.equal((await port('POST', `/api/fila/${c.id}/movimento`, { movimento })).status, 200, 'porteiro corrige o tipo');
    return card(resp);
  };

  // Entrega: observação com "Conferir na saída" + remédio deixado para a Ana
  let c1 = await passar(mae, 'entrega');
  assert.equal(c1.movimento, 'entrega'); assert.equal(c1.movimento_corrigido_por !== null, true, 'quem corrigiu fica registrado');
  await port('POST', `/api/fila/${c1.id}/observacao`, { observacao: 'Teve febre de manhã', conferir: true });
  assert.equal((await port('POST', `/api/fila/${c1.id}/recados`, { tipo: 'item', categoria: 'remedio', texto: '' })).status, 400, 'item sem descrição');
  assert.equal((await port('POST', `/api/fila/${c1.id}/recados`, { tipo: 'item', texto: 'x', alunos: [999999] })).status, 400, 'aluno de outro responsável');
  const [rem] = (await port('POST', `/api/fila/${c1.id}/recados`, { tipo: 'item', categoria: 'remedio', texto: 'Amoxicilina, 1 frasco', alunos: [ana] })).corpo.ids;
  c1 = await card(mae);
  assert.deepEqual(c1.registrados.map((r) => r.id), [rem], 'item aparece como registrado nesta entrega');
  assert.equal(c1.recados.length, 0); assert.equal(c1.pendentes, 0, 'card de entrega não bloqueia');
  assert.equal(c1.obs_conferir, true);
  assert.equal((await port('POST', `/api/fila/${c1.id}/entregar`, {})).status, 200);
  assert.equal((await port('POST', `/api/fila/${c1.id}/movimento`, { movimento: 'retirada' })).status, 409, 'card já confirmado não muda de tipo');
  assert.equal((await port('DELETE', `/api/fila/${c1.id}/recados/${rem}`)).status, 409, 'entrega confirmada: o painel não apaga mais o item');

  // Secretaria: aviso sem conferência para o Beto
  assert.equal((await port('POST', '/api/recados', { alunos: [beto], tipo: 'aviso', texto: 'x' })).status, 403, 'portaria não usa a aba Recados');
  assert.equal((await adm('POST', '/api/recados', { alunos: [beto], tipo: 'nada', texto: 'x' })).status, 400);
  const [bilhete] = (await adm('POST', '/api/recados', { alunos: [beto], tipo: 'aviso', texto: 'Entregar bilhete da reunião' })).corpo.ids;

  // Saída com a avó (só da Ana): observação da entrada + remédio aparecem e bloqueiam
  await espera();
  let c2 = await passar(avo, 'retirada');
  const textos = c2.recados.map((r) => r.texto).sort();
  assert.deepEqual(textos, ['Amoxicilina, 1 frasco', 'Teve febre de manhã'], 'observação da entrada e item aparecem na saída (só da Ana)');
  assert.equal(c2.pendentes, 2);
  const ent = await port('POST', `/api/fila/${c2.id}/entregar`, {});
  assert.equal(ent.status, 409, 'saída bloqueada até conferir'); assert.match(ent.corpo.erro, /Confira os recados/);
  const febre = c2.recados.find((r) => r.tipo === 'aviso').id;
  assert.equal((await port('POST', `/api/fila/${c2.id}/recados/${rem}/resolver`, { acao: 'nao_devolvido' })).status, 400, 'não devolvido exige motivo');
  assert.equal((await port('POST', `/api/fila/${c2.id}/recados/${febre}/resolver`, { acao: 'devolvido' })).status, 400, 'aviso só aceita conferido');
  assert.equal((await port('DELETE', `/api/fila/${c2.id}/recados/${rem}`)).status, 403, 'só remove o que foi registrado no próprio card');
  const dev = (await port('POST', `/api/fila/${c2.id}/recados/${rem}/resolver`, { acao: 'devolvido' })).corpo;
  assert.equal(dev.status, 'devolvido'); assert.equal(dev.resolvido_responsavel, 'Avó Recado (Avó)', 'registra a quem foi devolvido');
  assert.equal((await port('POST', `/api/fila/${c2.id}/recados/${rem}/resolver`, { acao: 'devolvido' })).status, 409, 'baixa dupla recusada');
  c2 = await card(avo); assert.equal(c2.pendentes, 1, 'ainda falta conferir a observação');
  await port('POST', `/api/fila/${c2.id}/recados/${febre}/resolver`, { acao: 'conferido' });
  assert.equal((await port('POST', `/api/fila/${c2.id}/entregar`, {})).status, 200, 'liberado depois de conferir');

  // Mãe volta (Ana já saiu): só os recados do Beto; aviso sem conferência não bloqueia e vira "exibido"
  await espera();
  const c3 = await passar(mae, 'retirada');
  assert.deepEqual(c3.recados.map((r) => r.texto).sort(), ['Entregar bilhete da reunião', 'Teve febre de manhã'], 'aluno já retirado não traz recados');
  assert.equal(c3.pendentes, 1);
  await port('POST', `/api/fila/${c3.id}/recados/${c3.recados.find((r) => r.conferir).id}/resolver`, { acao: 'conferido' });
  assert.equal((await port('POST', `/api/fila/${c3.id}/entregar`, {})).status, 200);
  const lista = async (q) => (await adm('GET', `/api/recados?${q}`)).corpo;
  assert.equal((await lista(`inicio=${hojeTxt()}&fim=${hojeTxt()}`)).lista.find((r) => r.id === bilhete).situacao, 'visto', 'aviso exibido na saída');
  await port('POST', `/api/fila/${c3.id}/desfazer`);
  assert.equal((await lista('situacao=aberto')).lista.find((r) => r.id === bilhete)?.situacao, 'aberto', 'desfazer volta o aviso para aberto');
  // O2: a baixa feita no card ("Li e conferi") também volta a pendente, com log do que havia
  const conf = c3.recados.find((r) => r.conferir).id;
  const reab = (await lista('situacao=aberto')).lista.find((r) => r.id === conf);
  assert.equal(reab?.situacao, 'aberto', 'desfazer volta a conferência para pendente');
  assert.match(reab.alteracoes, /voltou para pendente \(confirmação desfeita por .+\)\. Antes: Conferido/, 'log da alteração');
  assert.ok((await lista(`situacao=aberto&busca=desfeita`)).lista.some((r) => r.id === conf), 'log entra na busca');
  assert.equal((await port('POST', `/api/fila/${c3.id}/entregar`, {})).status, 409, 'precisa conferir de novo');
  await port('POST', `/api/fila/${c3.id}/recados/${conf}/resolver`, { acao: 'conferido' });
  assert.equal((await port('POST', `/api/fila/${c3.id}/entregar`, {})).status, 200);

  // Relatório e baixa pelo admin
  const rel = await lista(`inicio=${hojeTxt()}&fim=${hojeTxt()}&busca=amoxicilina`);
  assert.equal(rel.lista.length, 1); assert.equal(rel.lista[0].situacao, 'devolvido');
  assert.equal((await lista(`inicio=${hojeTxt()}&fim=${hojeTxt()}`)).resumo.conferido, 2, 'febre conferida na saída da Ana e na do Beto');
  // Histórico de alunos: coluna Recados/itens (registrado na entrada; devolvido/conferido na saída) e busca pelo texto do item
  const hist = async (q = '') => { const r = (await adm('GET', `/api/retiradas?inicio=${hojeTxt()}&fim=${hojeTxt()}${q}`)).corpo; return Array.isArray(r) ? r : r.lista; };
  const hs = await hist();
  assert.equal(hs.find((f) => f.id === c1.id).recados, 'Ana · Remédio: Amoxicilina, 1 frasco', 'entrada mostra o item deixado (a observação fica na coluna própria)');
  assert.equal(hs.find((f) => f.id === c2.id).recados, 'Ana · Remédio: Amoxicilina, 1 frasco — devolvido; Ana · Obs. da entrada: Teve febre de manhã — conferido', 'saída mostra o que foi conferido/devolvido');
  assert.deepEqual((await hist('&busca=amoxicilina')).map((f) => f.id).sort((x, y) => x - y), [c1.id, c2.id], 'busca do histórico acha pelo item');
  const xr = await adm('GET', `/api/relatorio/retiradas.xlsx?inicio=${hojeTxt()}&fim=${hojeTxt()}`);
  assert.equal(xr.status, 200); assert.equal(xr.corpo.subarray(0, 2).toString(), 'PK', 'Excel do histórico');
  const [cad] = (await adm('POST', '/api/recados', { alunos: [ana], tipo: 'item', categoria: 'objeto', texto: 'Casaco azul' })).corpo.ids;
  assert.equal((await adm('GET', '/api/alunos')).corpo.find((a) => a.id === ana).itens_abertos, 1, 'selo de item em aberto');
  assert.equal((await adm('PUT', `/api/recados/${cad}`, { texto: 'Casaco azul (moletom)' })).corpo.texto, 'Casaco azul (moletom)');
  assert.equal((await adm('POST', `/api/recados/${cad}/resolver`, { acao: 'nao_devolvido', motivo: 'Responsável não quis levar' })).corpo.situacao, 'nao_devolvido');
  assert.equal((await adm('PUT', `/api/recados/${cad}`, { texto: 'y' })).status, 409, 'resolvido não se edita');
  assert.equal((await adm('DELETE', `/api/recados/${cad}`)).status, 409, 'resolvido não se exclui');
  const xl = await adm('GET', `/api/recados/exportar.xlsx?inicio=${hojeTxt()}&fim=${hojeTxt()}`);
  assert.equal(xl.status, 200); assert.equal(xl.corpo.subarray(0, 2).toString(), 'PK');
  assert.equal((await port('GET', '/api/recados')).status, 403);
  // Painel: lista do dia (só leitura) chega junto com a fila
  const dia = (await port('GET', '/api/fila')).corpo.recadosDia;
  assert.ok(dia.lista.some((r) => r.id === rem && r.situacao === 'devolvido'), 'lista do dia no painel');
  // Recados só são conferidos no card de retirada (no de entrega, só aparecem)
  const caio = (await adm('POST', '/api/alunos', { nome: 'Caio Recado', turma_id: tur, horario_entrada: '07:30', horario_saida: '12:00' })).corpo.id;
  const paiCaio = (await adm('POST', '/api/responsaveis', { nome: 'Pai Caio', parentesco: 'Pai', foto: FOTO, alunos: [caio], consentimento: true })).corpo.id;
  const [soSaida] = (await adm('POST', '/api/recados', { alunos: [caio], tipo: 'aviso', texto: 'Conferir só na saída', conferir: true })).corpo.ids;
  const cEnt = await passar(paiCaio, 'entrega');
  const rEnt = await port('POST', `/api/fila/${cEnt.id}/recados/${soSaida}/resolver`, { acao: 'conferido' });
  assert.equal(rEnt.status, 409, 'card de entrega não dá baixa'); assert.match(rEnt.corpo.erro, /na saída/);
  await port('POST', `/api/fila/${cEnt.id}/entregar`, {});
  // Excluir o aluno apaga os recados dele
  await adm('DELETE', `/api/alunos/${beto}`);
  assert.ok(!(await lista(`inicio=${hojeTxt()}&fim=${hojeTxt()}`)).lista.some((r) => r.aluno_id === beto));
});

test('[F59] data do recado: padrão hoje, agendar para outro dia, validações, painel e histórico', async () => {
  const dia = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE');
  const hoje = hojeTxt(), amanha = dia(1);
  const tur = (await adm('POST', '/api/turmas', { nome: 'Turma Data Recado' })).corpo.id;
  const caio = (await adm('POST', '/api/alunos', { nome: 'Caio Data', turma_id: tur, horario_entrada: '00:00', horario_saida: '00:01' })).corpo.id;
  const pai = (await adm('POST', '/api/responsaveis', { nome: 'Pai Data', parentesco: 'Pai', foto: FOTO, alunos: [caio], consentimento: true })).corpo.id;
  const lista = async (q) => (await adm('GET', `/api/recados?${q}`)).corpo;

  // Sem data: vale hoje. Datas inválidas, passadas ou além de 1 ano: recusadas
  const [semData] = (await adm('POST', '/api/recados', { alunos: [caio], tipo: 'aviso', texto: 'Sem data' })).corpo.ids;
  assert.equal((await lista('situacao=aberto')).lista.find((r) => r.id === semData)?.data, hoje, 'padrão: data de hoje');
  for (const [data, msg] of [['2026-02-30', /inválida/], ['ontem', /inválida/], [dia(-1), /anterior a hoje/], [dia(400), /no máximo 365 dias/]]) {
    const r = await adm('POST', '/api/recados', { alunos: [caio], tipo: 'aviso', texto: 'x', data });
    assert.equal(r.status, 400, data); assert.match(r.corpo.erro, msg);
  }

  // Agendados para amanhã: aviso e item não aparecem hoje; ficam em "Agendados"
  const [avisoAm] = (await adm('POST', '/api/recados', { alunos: [caio], tipo: 'aviso', texto: 'Amanhã sai mais cedo', data: amanha })).corpo.ids;
  const [itemAm] = (await adm('POST', '/api/recados', { alunos: [caio], tipo: 'item', categoria: 'objeto', texto: 'Devolver casaco', data: amanha })).corpo.ids;
  const ag = await lista('situacao=agendado');
  assert.deepEqual(ag.lista.filter((r) => r.aluno_id === caio).map((r) => r.id).sort(), [avisoAm, itemAm].sort());
  assert.ok(ag.lista.every((r) => r.situacao === 'agendado'));
  assert.ok(ag.resumo.agendadosAgora >= 2);
  const abertos = (await lista('situacao=aberto')).lista.map((r) => r.id);
  assert.ok(!abertos.includes(avisoAm) && !abertos.includes(itemAm), 'agendado não está "em aberto agora"');
  assert.equal((await lista(`inicio=${amanha}&fim=${amanha}`)).lista.filter((r) => r.aluno_id === caio).length, 2, 'histórico filtra pela data do recado');
  assert.ok(!(await lista(`inicio=${hoje}&fim=${hoje}`)).lista.some((r) => r.id === avisoAm));

  // No painel, o card de hoje só traz o recado de hoje
  await adm('POST', `/api/simular/${pai}`);
  let card = (await port('GET', '/api/fila')).corpo.aguardando.find((x) => x.responsavel_id === pai);
  await port('POST', `/api/fila/${card.id}/movimento`, { movimento: 'retirada' });
  card = (await port('GET', '/api/fila')).corpo.aguardando.find((x) => x.responsavel_id === pai);
  assert.deepEqual(card.recados.map((r) => r.id), [semData], 'agendado não aparece no card antes do dia');

  // Recado da portaria (painel) é sempre do dia, mesmo que mande outra data
  const [daPortaria] = (await port('POST', `/api/fila/${card.id}/recados`, { tipo: 'item', categoria: 'outro', texto: 'Mochila', alunos: [caio], data: amanha })).corpo.ids;
  assert.equal((await lista('situacao=aberto')).lista.find((r) => r.id === daPortaria)?.data, hoje);

  // Editar a data: trazer o item para hoje faz ele aparecer no card; data passada é recusada
  assert.equal((await adm('PUT', `/api/recados/${itemAm}`, { data: dia(-1) })).status, 400);
  const ed = (await adm('PUT', `/api/recados/${itemAm}`, { data: hoje })).corpo;
  assert.equal(ed.data, hoje); assert.equal(ed.situacao, 'aberto');
  card = (await port('GET', '/api/fila')).corpo.aguardando.find((x) => x.responsavel_id === pai);
  assert.ok(card.recados.some((r) => r.id === itemAm), 'item com a data de hoje aparece no card');
  assert.ok(card.pendentes >= 1, 'item exige conferência na saída');
  // Editar só o texto mantém a data
  assert.equal((await adm('PUT', `/api/recados/${avisoAm}`, { texto: 'Amanhã sai às 10h' })).corpo.data, amanha);

  // Planilha traz a coluna da data do recado
  const x = await adm('GET', '/api/recados/exportar.xlsx?situacao=agendado');
  assert.equal(x.status, 200); assert.equal(x.corpo.subarray(0, 2).toString(), 'PK');
  for (const id of [semData, avisoAm, itemAm, daPortaria]) await adm('DELETE', `/api/recados/${id}`);
  await port('POST', `/api/fila/${card.id}/entregar`, {}).catch(() => {});
});

test('[F54] saúde do leitor, câmera ao vivo, reenviar todos e reset de fábrica (leitor simulado)', async () => {
  const chamadas = [];
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);
  const falso = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), a = u.searchParams.get('action') || '';
    chamadas.push(`${u.pathname.split('/').pop()}?${a}${u.searchParams.get('type') ? '&type=' + u.searchParams.get('type') : ''}`);
    if (u.pathname.endsWith('snapshot.cgi')) { req.resume(); res.writeHead(200, { 'Content-Type': 'image/jpeg' }); return res.end(JPEG); }
    let corpo = 'OK';
    if (u.pathname.endsWith('magicBox.cgi')) corpo = a === 'getDeviceType' ? 'type=SS 3531 MF Lite' : a === 'getSoftwareVersion' ? 'version=3.002.00IB000.0.R,build:2025-06-18' : a === 'getSerialNo' ? 'sn=TESTE2' : 'OK';
    if (u.pathname.endsWith('global.cgi') && a === 'getCurrentTime') { const d = new Date(); const z = (n) => String(n).padStart(2, '0'); corpo = `result=${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`; }
    if (u.pathname.endsWith('recordFinder.cgi')) corpo = a === 'getQuerySize' ? (u.searchParams.get('name') === 'FaceEigenValue' ? 'count=0' : 'count=7') : 'found=0';
    req.resume(); req.on('end', () => { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end(corpo); });
  });
  await new Promise((ok) => falso.listen(0, '127.0.0.1', ok));
  let dispId;
  try {
    const tk = (await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01' })).corpo;
    await lic('POST', '/api/licencas', { token: tk[0].token });
    dispId = (await lic('POST', '/api/dispositivos', { nome: 'Leitor Saude', modelo: 'SS 3531 MF Lite', ip: '127.0.0.1', porta: falso.address().port, usuario: 'admin', senha: 'x' })).corpo.id;
    const situacao = async () => (await lic('GET', '/api/dispositivos')).corpo.dispositivos.find((d) => d.id === dispId)?.situacao;
    for (let i = 0; i < 40 && await situacao() !== 'conectado'; i++) await new Promise((ok) => setTimeout(ok, 250));
    assert.equal(await situacao(), 'conectado');
    await new Promise((ok) => setTimeout(ok, 1500)); // deixa o envio inicial dos cadastros terminar

    // Saúde: contagens do leitor × sistema, relógio, firmware e recursos
    assert.equal((await port('GET', `/api/dispositivos/${dispId}/saude`)).status, 403, 'portaria não vê a saúde');
    const s = (await adm('GET', `/api/dispositivos/${dispId}/saude`)).corpo;
    assert.equal(s.leitor.usuarios, 7); assert.equal(s.leitor.faces, 0);
    assert.ok(chamadas.includes('recordFinder.cgi?getQuerySize'));
    assert.ok(Math.abs(s.relogio.diferencaSeg) < 5);
    assert.equal(s.firmwareData, '2025-06-18');
    assert.ok(s.recursos.find((r) => r.minimo === '2025-04-03').disponivel);
    assert.ok(!s.recursos.find((r) => r.minimo === '2026-04-16').disponivel);
    if (s.sistema.enviadas > 0) assert.ok(s.alertas.some((a) => a.nivel === 'erro' && /face/.test(a.texto)), 'faces faltando no leitor');

    // Câmera ao vivo: JPEG direto do leitor, sem cache
    const cam = await adm('GET', `/api/leitor/${dispId}/camera`);
    assert.equal(cam.status, 200); assert.ok(JPEG.equals(cam.corpo));
    assert.equal((await port('GET', `/api/leitor/${dispId}/camera`)).status, 403, 'portaria não abre a câmera');

    // Reenviar todos: volta a pendente para este leitor
    const re = await adm('POST', `/api/leitor/${dispId}/reenviar`);
    assert.equal(re.status, 200); assert.ok(re.corpo.pessoas >= 1);

    // Reset de fábrica: só o licenciador (e usuários com acesso total, ver F45), com senha e nome digitado
    const url = `/api/dispositivos/${dispId}/reset-fabrica`;
    assert.equal((await adm('POST', url, { modo: 'manter', senha: 'x', confirmacao: 'Leitor Saude' })).status, 403, 'admin da escola não faz reset');
    assert.equal((await lic('POST', url, { modo: 'manter', senha: SENHA_LIC, confirmacao: 'outro' })).status, 400, 'nome errado');
    assert.equal((await lic('POST', url, { modo: 'manter', senha: 'errada', confirmacao: 'Leitor Saude' })).status, 403, 'senha errada');
    assert.equal((await lic('POST', url, { modo: 'x', senha: SENHA_LIC, confirmacao: 'Leitor Saude' })).status, 400, 'modo inválido');
    assert.ok(!chamadas.some((c) => c.startsWith('magicBox.cgi?resetSystemEx')), 'nada enviado antes de confirmar');
    const r1 = await lic('POST', url, { modo: 'manter', senha: SENHA_LIC, confirmacao: 'leitor saude' });
    assert.equal(r1.status, 200);
    assert.ok(chamadas.includes('magicBox.cgi?resetSystemEx&type=1'), 'type=1 mantém usuários');
    assert.equal(await situacao(), 'resetando');
    const r0 = await lic('POST', url, { modo: 'tudo', senha: SENHA_LIC, confirmacao: 'Leitor Saude' });
    assert.equal(r0.status, 200); assert.ok(chamadas.includes('magicBox.cgi?resetSystemEx&type=0'), 'type=0 apaga tudo');
    assert.ok(r0.corpo.pessoasParaReenviar >= 1, 'pessoas voltam para a fila de envio');
  } finally {
    if (dispId) await lic('DELETE', `/api/dispositivos/${dispId}`);
    falso.close();
  }
});

test('[F56] licença Ed25519 amarrada à instalação e à série do leitor', async () => {
  const { instalacao } = (await adm('GET', '/api/licencas')).corpo;
  assert.match(instalacao, /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/, 'código da instalação visível para a escola');
  const info = (await lic('GET', '/api/licenciador/info')).corpo;
  assert.equal(info.podeGerar, true); assert.equal(info.tipo, 'fornecedor'); assert.equal(info.instalacao, instalacao);
  assert.equal((await adm('GET', '/api/licenciador/info')).status, 403);

  // Token CA2 assinado por OUTRA chave privada (ex.: alguém gerou o próprio par): recusado
  const falso = criarToken({ i: 'aaaaaaaaaaaa', v: '2099-01-01', e: '2026-01-01' }, gerarParDeChaves().chavePrivada);
  assert.equal((await adm('POST', '/api/licencas', { token: falso })).status, 400, 'assinado por outra chave');

  // Amarrado a outra instalação: recusado; à desta: aceito
  const outra = (await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01', instalacao: '0000-1111-2222-3333' })).corpo[0];
  assert.match(outra.token, /^CA2-/);
  const r1 = await adm('POST', '/api/licencas', { token: outra.token });
  assert.equal(r1.status, 400); assert.match(r1.corpo.erro, /outra instalação/);
  assert.equal((await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01', instalacao: 'xyz' })).status, 400, 'código inválido');
  assert.equal((await lic('POST', '/api/licenciador/tokens', { quantidade: 2, vencimento: '2099-01-01', serie: 'ABC12345' })).status, 400, 'série: 1 por token');

  // Amarrado à série do leitor: leitor com outra série fica sem licença; o token certo resolve pelo "Renovar"
  const falsoLeitor = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), a = u.searchParams.get('action') || '';
    let corpo = 'OK';
    if (u.pathname.endsWith('magicBox.cgi')) corpo = a === 'getDeviceType' ? 'type=SS 3531 MF Lite' : a === 'getSoftwareVersion' ? 'version=1,build:2025-06-18' : a === 'getSerialNo' ? 'sn=SERIE-REAL-1' : 'OK';
    if (u.pathname.endsWith('recordFinder.cgi')) corpo = 'found=0';
    req.resume(); req.on('end', () => { res.writeHead(200); res.end(corpo); });
  });
  await new Promise((ok) => falsoLeitor.listen(0, '127.0.0.1', ok));
  let dispId;
  try {
    // Sem sobras de outros testes: licenças livres sem série seriam preferidas (comportamento correto)
    for (const l of (await lic('GET', '/api/licenciador/licencas')).corpo.licencas.filter((x) => x.situacao === 'disponivel')) await adm('DELETE', `/api/licencas/${l.id}`);
    const errado = (await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01', instalacao, serie: 'OUTRA-SERIE' })).corpo[0];
    assert.equal((await adm('POST', '/api/licencas', { token: errado.token })).status, 200);
    dispId = (await adm('POST', '/api/dispositivos', { nome: 'Leitor amarrado', modelo: 'SS 3531 MF Lite', ip: '127.0.0.1', porta: falsoLeitor.address().port, usuario: 'admin', senha: 'x' })).corpo.id;
    const disp = async () => (await lic('GET', '/api/dispositivos')).corpo.dispositivos.find((d) => d.id === dispId);
    for (let i = 0; i < 40 && (await disp()).serial !== 'SERIE-REAL-1'; i++) await new Promise((ok) => setTimeout(ok, 250));
    const d1 = await disp();
    assert.equal(d1.situacao, 'licenca_vencida', 'licença de outro leitor não libera este');
    assert.match(d1.erro, /outro leitor/);
    const certo = (await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01', serie: 'serie-real-1' })).corpo[0];
    assert.equal(certo.serie, 'SERIE-REAL-1');
    assert.equal((await adm('POST', '/api/licencas', { token: certo.token })).status, 200);
    assert.equal((await adm('POST', `/api/dispositivos/${dispId}/renovar`)).status, 200);
    const d2 = await disp();
    assert.notEqual(d2.situacao, 'licenca_vencida', 'licença da série certa libera');
    assert.equal(d2.licenca.serie, 'SERIE-REAL-1');
    const lics = (await lic('GET', '/api/licenciador/licencas')).corpo.licencas;
    assert.equal(lics.find((l) => l.id === errado.id).dispositivo_id ?? null, null, 'a licença errada voltou a ficar livre');
  } finally {
    if (dispId) await adm('DELETE', `/api/dispositivos/${dispId}`);
    falsoLeitor.close();
  }
});

test('[F57] atualização: rota confere a assinatura antes de aceitar o pacote', async () => {
  const est = (await adm('GET', '/api/atualizacao')).corpo;
  assert.equal(est.versao, JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version);
  assert.equal((await port('GET', '/api/atualizacao')).status, 403, 'portaria não atualiza');
  const enviar = async (corpo) => { const r = await fetch(B + '/api/atualizacao', { method: 'POST', headers: { Cookie: adm.cookie() }, body: corpo }); return { status: r.status, corpo: await r.json() }; };
  const arquivos = new Map([['src/server.js', Buffer.from('x')], ['package.json', Buffer.from('{}')]]);
  const pirata = montarPacote({ versao: '9.9.9', build: '2030-01-01T00:00:00Z', arquivos }, gerarParDeChaves().chavePrivada);
  const r1 = await enviar(pirata);
  assert.equal(r1.status, 400); assert.match(r1.corpo.erro, /Assinatura/);
  assert.equal((await enviar(Buffer.from('nada a ver'))).status, 400);
  // Assinado pela chave certa: conferido; nesta máquina de teste (sem a unidade systemd) não aplica sozinho
  const r2 = await enviar(montarPacote({ versao: '9.9.9', build: '2030-01-01T00:00:00Z', arquivos }, CHAVES.chavePrivada));
  assert.ok(r2.status === 409 || r2.status === 200, `status ${r2.status}`);
  if (r2.status === 409) assert.match(r2.corpo.erro, /assinatura válida/);
  assert.ok(!existsSync(join(DADOS, 'atualizacao', 'pendente.sipre')) || r2.status === 200);
});

test('[F52] operações do dispositivo: atualizar hora e reiniciar (leitor simulado)', async () => {
  // Leitor falso em 127.0.0.1: responde às chamadas CGI e registra o que recebeu
  const chamadas = [];
  let horaLeitor = '2020-01-01 00:00:00';
  const falso = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), a = u.searchParams.get('action') || '';
    chamadas.push(`${u.pathname.split('/').pop()}?${a}`);
    let corpo = 'OK';
    if (u.pathname.endsWith('magicBox.cgi')) corpo = a === 'getDeviceType' ? 'type=SS 3531 MF Lite' : a === 'getSoftwareVersion' ? 'version=2.0' : a === 'getSerialNo' ? 'sn=TESTE1' : 'OK';
    if (u.pathname.endsWith('global.cgi') && a === 'getCurrentTime') corpo = `result=${horaLeitor}`;
    if (u.pathname.endsWith('global.cgi') && a === 'setCurrentTime') horaLeitor = u.searchParams.get('time');
    if (u.pathname.endsWith('recordFinder.cgi')) corpo = 'found=0';
    req.resume(); req.on('end', () => { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end(corpo); });
  });
  await new Promise((ok) => falso.listen(0, '127.0.0.1', ok));
  let dispId;
  try {
    const tk = (await lic('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01' })).corpo;
    await lic('POST', '/api/licencas', { token: tk[0].token });
    dispId = (await lic('POST', '/api/dispositivos', { nome: 'Leitor simulado', modelo: 'SS 3531 MF Lite', ip: '127.0.0.1', porta: falso.address().port, usuario: 'admin', senha: 'x' })).corpo.id;
    const situacao = async () => (await lic('GET', '/api/dispositivos')).corpo.dispositivos.find((d) => d.id === dispId)?.situacao;
    for (let i = 0; i < 40 && await situacao() !== 'conectado'; i++) await new Promise((ok) => setTimeout(ok, 250));
    assert.equal(await situacao(), 'conectado');

    // Atualizar hora: força o acerto e informa a diferença
    horaLeitor = '2020-01-01 00:00:00';
    const h = await lic('POST', `/api/leitor/${dispId}/hora`);
    assert.equal(h.status, 200); assert.equal(h.corpo.ajustado, true); assert.ok(h.corpo.diferencaSeg > 3600);
    assert.ok(chamadas.some((c) => c === 'global.cgi?setCurrentTime'), 'enviou a hora ao dispositivo');
    assert.equal(horaLeitor.slice(0, 10), new Date().toLocaleDateString('sv-SE'), 'relógio do leitor com a data de hoje');

    // Reiniciar: chama magicBox.cgi?action=reboot e mostra "reiniciando"
    assert.equal((await port('POST', `/api/leitor/${dispId}/reiniciar`)).status, 403, 'portaria não reinicia');
    const r = await lic('POST', `/api/leitor/${dispId}/reiniciar`);
    assert.equal(r.status, 200);
    assert.ok(chamadas.includes('magicBox.cgi?reboot'), 'enviou o comando de reinicialização');
    assert.equal(await situacao(), 'reiniciando');
    assert.equal((await lic('POST', `/api/leitor/${dispId}/desligar`)).status, 400, 'ação desconhecida');
  } finally {
    if (dispId) await lic('DELETE', `/api/dispositivos/${dispId}`);
    falso.close();
  }
});

test('[F51] backup forjado não concede acesso de licenciamento', async () => {
  // O que um backup malicioso traria: perfis visíveis com permissões de licenciamento (inclusive nomes reservados
  // que colidem entre si), perfil oculto estranho, gerador "intruso" e usuários da escola presos a perfis ocultos.
  const db = new DatabaseSync(join(DADOS, 'escola.db')); db.exec('PRAGMA busy_timeout = 10000'); 
  const perfilLic = db.prepare("SELECT id FROM perfis WHERE nome = 'Licenciador' AND oculto = 1").get().id;
  const perfilGer = db.prepare("SELECT id FROM perfis WHERE nome = 'Gerador de tokens' AND oculto = 1").get().id;
  const ins = db.prepare('INSERT INTO usuarios (nome, login, senha_hash, perfil_id, oculto) VALUES (?, ?, ?, ?, ?)');
  const pv = Number(db.prepare("INSERT INTO perfis (nome, permissoes, oculto) VALUES ('Licenciador (importado)', ?, 0)").run(JSON.stringify(['licencas.gerar', 'licencas.tokens', 'cadastros'])).lastInsertRowid);
  db.prepare("INSERT INTO perfis (nome, permissoes, oculto) VALUES ('Licenciador (importado) 2', '[\"licencas.gerar\"]', 0)").run();
  const po = Number(db.prepare("INSERT INTO perfis (nome, permissoes, oculto) VALUES ('Perfil oculto estranho', '[\"licencas.gerar\"]', 1)").run().lastInsertRowid);
  ins.run('Intruso gerador', 'intruso.gerador', hash('senha-123'), perfilGer, 1);
  ins.run('Escola com perfil de licenciador', 'escola.licenciador', hash('senha-123'), perfilLic, 0);
  ins.run('Escola com perfil visível de licenciamento', 'escola.visivel', hash('senha-123'), pv, 0);
  ins.run('Escola com perfil oculto', 'escola.oculto', hash('senha-123'), po, 0);
  db.close();
  const b = (await lic('POST', '/api/backup/agora')).corpo;
  const arquivo = (await lic('GET', `/api/backup/baixar/${encodeURIComponent(b.arquivo)}`)).corpo;
  assert.equal(arquivo.subarray(0, 5).toString(), 'CABK1');
  // Banco atual sem nada disso (a instalação "limpa" que recebe o backup)
  const db2 = new DatabaseSync(join(DADOS, 'escola.db')); db2.exec('PRAGMA busy_timeout = 10000'); 
  db2.exec("DELETE FROM usuarios WHERE login IN ('intruso.gerador', 'escola.licenciador', 'escola.visivel', 'escola.oculto')");
  db2.exec("DELETE FROM perfis WHERE nome IN ('Licenciador (importado)', 'Licenciador (importado) 2', 'Perfil oculto estranho')");
  // E um perfil visível com o nome reservado, para forçar a renomeação com colisão
  db2.close();

  const imp = await lic('POST', '/api/licenciador/importar', arquivo, { 'X-Senha-Backup': b64(SENHA_BACKUP) });
  assert.equal(imp.status, 200, 'importação concluída');
  await reentrar();
  const db3 = new DatabaseSync(join(DADOS, 'escola.db')); db3.exec('PRAGMA busy_timeout = 10000'); 
  const visiveis = db3.prepare('SELECT nome, permissoes FROM perfis WHERE oculto = 0').all();
  assert.ok(visiveis.every((p) => !/licencas\./.test(p.permissoes)), 'nenhum perfil da escola com permissão de licenciamento');
  assert.deepEqual(db3.prepare('SELECT nome FROM perfis WHERE oculto = 1 ORDER BY nome').all().map((p) => p.nome), ['Gerador de tokens', 'Licenciador'], 'só os perfis ocultos do sistema');
  assert.equal(db3.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE oculto = 0 AND perfil_id IN (SELECT id FROM perfis WHERE oculto = 1)").get().n, 0, 'nenhum usuário da escola em perfil oculto');
  assert.equal(db3.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE login = 'intruso.gerador'").get().n, 0, 'gerador do backup descartado');
  db3.close();
  const tenta = cliente();
  for (const login of ['intruso.gerador', 'escola.licenciador', 'escola.oculto']) assert.equal((await tenta('POST', '/api/login', { login, senha: 'senha-123' })).status, 401, `${login} não entra`);
  if ((await tenta('POST', '/api/login', { login: 'escola.visivel', senha: 'senha-123' })).status === 200) {
    assert.equal((await tenta('POST', '/api/licenciador/tokens', { quantidade: 1, vencimento: '2099-01-01' })).status, 403, 'não gera tokens');
  }
  assert.equal((await lic('GET', '/api/eu')).corpo.permissoes.includes('licencas.gerar'), true, 'licenciador desta instalação continua');
});

test('[F62] contraturno opcional: turma extra em dias da semana, horários do dia, painel e filtros', async () => {
  const agora = new Date(); if (agora.getHours() === 0 && agora.getMinutes() < 2) return; // evita a virada do dia
  const hoje = agora.getDay(), outro = (hoje + 1) % 7;
  const principal = (await adm('POST', '/api/turmas', { nome: 'CT 3º Ano', periodo: 'Manhã', horario_saida: '00:01' })).corpo.id;
  const oficina = (await adm('POST', '/api/turmas', { nome: 'CT Oficina Tarde', periodo: 'Tarde', horario_saida: '23:59' })).corpo.id;
  // Dia normal: 00:00–00:01 → toda passagem é retirada comparada a 00:01
  const base = { turma_id: principal, horario_entrada: '00:00', horario_saida: '00:01' };
  assert.match((await adm('POST', '/api/alunos', { ...base, nome: 'CT Igual', contraturno_turma_id: principal, contraturno_dias: [hoje] })).corpo.erro, /diferente da turma principal/);
  assert.match((await adm('POST', '/api/alunos', { ...base, nome: 'CT Sem Dias', contraturno_turma_id: oficina, contraturno_dias: '' })).corpo.erro, /dias da semana/);
  // Contraturno incoerente: entrada depois da saída
  assert.match((await adm('POST', '/api/alunos', { ...base, nome: 'CT Invertido', contraturno_turma_id: oficina, contraturno_dias: [hoje], contraturno_entrada: '18:00', contraturno_saida: '09:00' })).corpo.erro, /entrada deve ser antes da saída/);
  // Aluno com contraturno hoje: 00:00–23:59 nos dias de contraturno (retirada comparada a 23:59)
  const comCt = (await adm('POST', '/api/alunos', { ...base, nome: 'CT Hoje', contraturno_turma_id: oficina, contraturno_dias: [hoje, 9, hoje], contraturno_saida: '23:59' })).corpo.id;
  assert.match((await adm('POST', '/api/alunos', { ...base, nome: 'CT Sem Saída', contraturno_turma_id: oficina, contraturno_dias: String(outro) })).corpo.erro, /saída nos dias de contraturno/, 'saída do contraturno obrigatória');
  const semCt = (await adm('POST', '/api/alunos', { ...base, nome: 'CT Outro Dia', contraturno_turma_id: oficina, contraturno_dias: String(outro), contraturno_saida: '23:59' })).corpo.id;
  const lista = (await adm('GET', '/api/alunos')).corpo;
  const a1 = lista.find((x) => x.id === comCt);
  assert.equal(a1.contraturno_dias, String(hoje), 'dias normalizados (sem repetição nem inválidos)');
  assert.equal(a1.contraturno_turma, 'CT Oficina Tarde');
  const r1 = (await adm('POST', '/api/responsaveis', { nome: 'Resp CT Hoje', parentesco: 'Mãe', foto: FOTO, alunos: [comCt], consentimento: true })).corpo.id;
  const r2 = (await adm('POST', '/api/responsaveis', { nome: 'Resp CT Outro', parentesco: 'Pai', foto: FOTO, alunos: [semCt], consentimento: true })).corpo.id;
  await adm('POST', `/api/simular/${r1}`); await adm('POST', `/api/simular/${r2}`);
  const f10 = (await port('GET', '/api/fila')).corpo.aguardando.find((f) => f.responsavel_id === r1);
  if (f10.movimento !== 'retirada') await port('POST', `/api/fila/${f10.id}/movimento`, { movimento: 'retirada' }); // de manhã seria entrega
  const fila = (await port('GET', '/api/fila')).corpo.aguardando;
  const f1 = fila.find((f) => f.responsavel_id === r1), f2 = fila.find((f) => f.responsavel_id === r2);
  assert.equal(f1.saida_prevista, '23:59', 'dia de contraturno: saída do contraturno');
  assert.equal(f1.criancas[0].turma, 'CT Oficina Tarde', 'painel mostra a turma do contraturno');
  assert.equal(f1.criancas[0].contraturno, true);
  assert.equal(f1.criancas[0].turma_principal, 'CT 3º Ano');
  assert.equal(f2.saida_prevista, '00:01', 'outro dia: horário normal');
  assert.equal(f2.criancas[0].turma, 'CT 3º Ano'); assert.ok(!f2.criancas[0].contraturno);
  // Filtro por turma (histórico) inclui quem tem a turma como contraturno; turmas contam o contraturno
  const d = hojeTxt();
  const hist = (await adm('GET', `/api/retiradas?inicio=${d}&fim=${d}&turma=${oficina}`)).corpo;
  assert.ok([r1, r2].every((r) => hist.some((f) => f.responsavel_id === r)), 'filtro pela turma do contraturno');
  assert.equal((await adm('GET', '/api/turmas')).corpo.find((t) => t.id === oficina).total_contraturno, 2);
  for (const f of [f1, f2]) await port('POST', `/api/fila/${f.id}/entregar`, {});
  // Editar sem mandar o contraturno mantém; mandar vazio remove
  await adm('PUT', `/api/alunos/${comCt}`, { nome: 'CT Hoje', turma_id: principal });
  assert.equal((await adm('GET', '/api/alunos')).corpo.find((x) => x.id === comCt).contraturno_turma_id, oficina, 'edição parcial mantém');
  await adm('PUT', `/api/alunos/${comCt}`, { nome: 'CT Hoje', turma_id: principal, contraturno_turma_id: null, contraturno_dias: '' });
  const semMais = (await adm('GET', '/api/alunos')).corpo.find((x) => x.id === comCt);
  assert.equal(semMais.contraturno_turma_id, null); assert.equal(semMais.contraturno_dias, null);
  // Excluir a turma do contraturno limpa o contraturno dos alunos
  await adm('DELETE', `/api/turmas/${oficina}`);
  assert.equal((await adm('GET', '/api/alunos')).corpo.find((x) => x.id === semCt).contraturno_turma_id, null, 'turma excluída limpa o contraturno');
});

test('[F08] [F09] CPF do aluno e do responsável não podem ser iguais', async () => {
  const cpfA = '714.602.380-01', cpfR = '871.433.870-02';
  const al = (await adm('POST', '/api/alunos', { nome: 'CPF Aluno', cpf: cpfA })).corpo.id;
  const r1 = await adm('POST', '/api/responsaveis', { nome: 'CPF Resp Igual', parentesco: 'Pai', documento: '71460238001', foto: FOTO, consentimento: true });
  assert.equal(r1.status, 400); assert.match(r1.corpo.erro, /aluno CPF Aluno/, 'responsável com o CPF de um aluno (sem pontuação também)');
  const rp = (await adm('POST', '/api/responsaveis', { nome: 'CPF Resp', parentesco: 'Mãe', documento: cpfR, foto: FOTO, alunos: [al], consentimento: true })).corpo.id;
  const a2 = await adm('POST', '/api/alunos', { nome: 'CPF Aluno Igual', cpf: cpfR });
  assert.equal(a2.status, 400); assert.match(a2.corpo.erro, /responsável CPF Resp/, 'aluno com o CPF de um responsável');
  assert.equal((await adm('PUT', `/api/alunos/${al}`, { nome: 'CPF Aluno', cpf: cpfR })).status, 400, 'edição também confere');
  assert.equal((await adm('PUT', `/api/responsaveis/${rp}`, { nome: 'CPF Resp', parentesco: 'Mãe', documento: cpfA, telefone: '(11) 98888-0000' })).status, 400, 'edição do responsável também confere');
  assert.equal((await adm('PUT', `/api/alunos/${al}`, { nome: 'CPF Aluno Editado', cpf: cpfA })).status, 200, 'o próprio CPF continua valendo');
});

test('[F60] admin instalável como aplicativo (PWA): manifesto, ícones, service worker e card no login', async () => {
  const r = await fetch(B + '/manifest.webmanifest');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /manifest\+json/);
  const m = await r.json();
  assert.equal(m.start_url, '/admin'); assert.equal(m.display, 'standalone');
  assert.match(m.name, /Administração/);
  for (const ic of m.icons) {
    const img = await fetch(B + ic.src);
    assert.equal(img.status, 200, ic.src); assert.equal(img.headers.get('content-type'), 'image/png');
    const b = Buffer.from(await img.arrayBuffer());
    const [lw, lh] = [b.readUInt32BE(16), b.readUInt32BE(20)];
    assert.equal(`${lw}x${lh}`, ic.sizes, `${ic.src}: ícone quadrado no tamanho declarado`);
  }
  const sw = await fetch(B + '/sw.js');
  assert.equal(sw.status, 200); assert.match(sw.headers.get('content-type'), /javascript/);
  assert.match(await sw.text(), /addEventListener\('fetch'/);
  const html = await (await fetch(B + '/admin')).text();
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest">/);
  assert.match(html, /id="instalar-app"/); assert.match(html, /src="\/js\/instalar\.js"/);
});

test('[F51] segurança: CSP, sem script inline, URL malformada, push, login e leitor', async () => {
  // Cabeçalhos em todas as respostas e páginas sem JavaScript inline (a CSP bloquearia)
  const r = await fetch(B + '/admin');
  const csp = r.headers.get('content-security-policy') || '';
  assert.match(csp, /script-src 'self'/); assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  assert.match(csp, /frame-ancestors 'self'/); // só o próprio sistema (painel dentro do admin)
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
  for (const pag of ['/admin', '/painel.html', '/licenciador', '/redefinir-senha']) {
    const html = await (await fetch(B + pag)).text();
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, `${pag}: sem <script> inline`);
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i, `${pag}: sem handler on*=`);
  }
  for (const js of ['admin', 'painel', 'licenciador', 'redefinir-senha', 'icones', 'tema']) {
    const corpo = await (await fetch(B + `/js/${js}.js`)).text();
    assert.doesNotMatch(corpo, /\son(error|load|click)\s*=\s*["']/i, `js/${js}.js não gera handler inline`);
  }
  // Fora de public/: bloqueado
  assert.notEqual((await fetch(B + '/..%2fconfig.json')).status, 200);
  // URL malformada não derruba o servidor
  assert.equal((await fetch(B + '/%E0%A4%A')).status, 400);
  assert.equal((await fetch(B + '/api/identidade')).status, 200, 'servidor continua no ar');
  // Push: UserID com caminho não vira nome de arquivo
  const evento = { Events: [{ Code: 'AccessControl', Data: { UTC: 1700000000, UserID: 'a/../../INVADIU', Status: 0, ImageEncode: Buffer.from('oi').toString('base64') } }] };
  await fetch(B + '/notification', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(evento) });
  assert.ok(!existsSync(join(DADOS, 'INVADIU.jpg')) && !existsSync(join(TMP, 'INVADIU.jpg')), 'nada gravado fora da pasta de eventos');
  assert.ok(readdirSync(join(DADOS, 'eventos')).some((f) => /^ev-1700000000-x-[0-9a-f]{6}\.jpg$/.test(f)), 'foto gravada com nome numérico');
  // Login: limite de tentativas por login
  const tentativa = () => anon('POST', '/api/login', { login: 'ninguem.limite', senha: 'errada' });
  for (let i = 0; i < 8; i++) assert.equal((await tentativa()).status, 401);
  assert.equal((await tentativa()).status, 429, 'muitas tentativas');
  assert.equal((await lic('GET', '/api/eu')).status, 200, 'outros usuários não são afetados');
  // "Testar" um leitor salvo apontando para outro IP exige a senha (não envia a senha guardada a terceiros)
  const disp = (await lic('GET', '/api/dispositivos')).corpo.dispositivos?.[0];
  if (disp) {
    const t1 = await lic('POST', '/api/dispositivos/testar', { id: disp.id, ip: '192.0.2.99' });
    assert.equal(t1.status, 400); assert.match(t1.corpo.erro, /senha/);
  }
  // Backup: pasta de rede recusada
  const rede = await lic('POST', '/api/backup/verificar-pasta', { pasta: '\\\\servidor-qualquer\\backups' });
  assert.equal(rede.status, 400); assert.match(rede.corpo.erro, /rede|disco/);
});

// Este teste apaga os dados da escola: deve ser o último do arquivo.
test('[F09] [F08] [F19] [F04] correções do teste independente (bloco A)', async () => {
  // Vínculo com aluno/responsável inexistente: recusa sem criar nada pela metade
  const rAntes = (await adm('GET', '/api/responsaveis')).corpo.length;
  assert.equal((await adm('POST', '/api/responsaveis', { nome: 'QA Resp Fantasma', parentesco: 'Tio', foto: FOTO, alunos: [987654], consentimento: true })).status, 400);
  assert.equal((await adm('GET', '/api/responsaveis')).corpo.length, rAntes, 'responsável não criado');
  const aAntes = (await adm('GET', '/api/alunos')).corpo.length;
  assert.equal((await adm('POST', '/api/alunos', { nome: 'QA Aluno Fantasma', responsaveis: [987654] })).status, 400);
  assert.equal((await adm('GET', '/api/alunos')).corpo.length, aAntes, 'aluno não criado');
  // Usuário sem perfil: 400 com mensagem
  const u = await adm('POST', '/api/usuarios', { nome: 'Sem Perfil', login: 'semperfil', senha: 'abcdef12' });
  assert.equal(u.status, 400); assert.match(u.corpo.erro, /perfil/);
  // Desfazer entrega antiga com o responsável de novo na fila: recusado (não duplica)
  const al = (await adm('POST', '/api/alunos', { nome: 'QA Aluno Volta' })).corpo.id;
  const rp = (await adm('POST', '/api/responsaveis', { nome: 'QA Resp Volta', parentesco: 'Mãe', foto: FOTO, alunos: [al], consentimento: true })).corpo.id;
  await adm('POST', `/api/simular/${rp}`);
  const c1 = (await port('GET', '/api/fila')).corpo.aguardando.find((f) => f.responsavel_id === rp);
  await port('POST', `/api/fila/${c1.id}/entregar`, {});
  await new Promise((r) => setTimeout(r, 1100)); // outro segundo: outro evento
  await adm('POST', `/api/simular/${rp}`);
  const d = await port('POST', `/api/fila/${c1.id}/desfazer`);
  assert.equal(d.status, 409, 'desfazer recusado'); assert.match(d.corpo.erro, /voltou para a fila/);
  assert.equal((await port('GET', '/api/fila')).corpo.aguardando.filter((f) => f.responsavel_id === rp).length, 1, 'um card só');
});

test('[F04] [F05] [F07] [F10] [F13] [F58] correções do teste geral 2 (bloco A)', async () => {
  // Não desativar o próprio usuário
  const eu = (await adm('GET', '/api/eu')).corpo;
  const r1 = await adm('PUT', `/api/usuarios/${eu.id}`, { nome: eu.nome, login: eu.login, perfil_id: eu.perfilId, ativo: false });
  assert.equal(r1.status, 400); assert.match(r1.corpo.erro, /próprio usuário/);
  assert.equal((await adm('GET', '/api/eu')).status, 200, 'continua logado');
  // Perfil com permissões que não são lista: mensagem, não erro interno
  assert.equal((await adm('POST', '/api/perfis', { nome: 'Perfil Ruim', permissoes: 'painel.ver' })).status, 400);
  // Tipo do funcionário só entre os conhecidos
  const fRuim = await adm('POST', '/api/funcionarios', { nome: 'Func Ruim', cargo: 'X', vinculo: 'toString', foto: FOTO });
  assert.equal(fRuim.status, 400); assert.match(fRuim.corpo.erro, /Tipo do funcionário/);
  assert.equal((await adm('POST', '/api/funcionarios', { nome: 'Func Cargo Longo', cargo: 'x'.repeat(81), foto: FOTO })).status, 400, 'cargo até 80');
  // Foto precisa ser imagem de verdade
  const falsa = 'data:image/png;base64,' + Buffer.from('isto não é uma imagem').toString('base64');
  const fFalsa = await adm('POST', '/api/alunos', { nome: 'Foto Falsa', foto: falsa });
  assert.equal(fFalsa.status, 400); assert.match(fFalsa.corpo.erro, /não é uma imagem/);
  // Nome da turma com limite
  assert.equal((await adm('POST', '/api/turmas', { nome: 'T'.repeat(61), periodo: 'Manhã' })).status, 400);
  assert.equal((await adm('POST', '/api/turmas', { nome: 'T'.repeat(60), periodo: 'Manhã' })).status, 200);
  // Tolerância: só número inteiro
  for (const v of [' ', true, '0x10', '1e1', '5.5']) assert.equal((await adm('PUT', '/api/horarios', { toleranciaAlunoMin: v })).status, 400, `tolerância ${JSON.stringify(v)}`);
  assert.equal((await adm('PUT', '/api/horarios', { toleranciaAlunoMin: '10' })).status, 200);
  // Contraturno: saída do dia depois da entrada do aluno (quando a entrada do contraturno fica em branco)
  const ts = (await adm('GET', '/api/turmas')).corpo;
  const ct = await adm('POST', '/api/alunos', { nome: 'CT Saída Cedo', turma_id: ts[0].id, horario_entrada: '13:00', horario_saida: '17:00',
    contraturno_turma_id: ts[1].id, contraturno_dias: '1', contraturno_saida: '10:00' });
  assert.equal(ct.status, 400); assert.match(ct.corpo.erro, /depois da entrada do aluno/);
});

test('[F09] [F18] [F53] correções do teste geral 2 (bloco B)', async () => {
  const hoje = new Date().toLocaleDateString('sv-SE');
  const pausa = () => new Promise((r) => setTimeout(r, 1100));
  const fila = async () => (await port('GET', '/api/fila')).corpo;
  const turma = (await adm('POST', '/api/turmas', { nome: 'Turma QA2', periodo: 'Manhã' })).corpo.id;

  // F4: o mesmo card confirmado em dois painéis: vale a primeira confirmação
  const alX = (await adm('POST', '/api/alunos', { nome: 'Xavier QA', turma_id: turma, horario_entrada: '00:00', horario_saida: '00:01' })).corpo.id;
  const respX = (await adm('POST', '/api/responsaveis', { nome: 'Responsável Excluído', parentesco: 'Pai', foto: FOTO, alunos: [alX], consentimento: true, documento: '111.444.777-35' })).corpo.id;
  await adm('POST', `/api/simular/${respX}`);
  const cx = (await fila()).aguardando.find((f) => f.responsavel_id === respX);
  assert.equal((await port('POST', `/api/fila/${cx.id}/desfazer`)).status, 409, 'desfazer card que ainda está na fila');
  assert.equal((await port('POST', '/api/fila/999999/desfazer')).status, 404);
  assert.equal((await adm('POST', `/api/fila/${cx.id}/entregar`, { observacao: 'primeira' })).status, 200);
  const dup = await port('POST', `/api/fila/${cx.id}/entregar`, { observacao: 'segunda' });
  assert.equal(dup.status, 409); assert.match(dup.corpo.erro, /já foi confirmado/);
  const conf = (await fila()).entregues.find((f) => f.id === cx.id);
  assert.equal(conf.observacao, 'primeira', 'a segunda confirmação não sobrescreve');
  assert.equal((await port('POST', '/api/fila/999999/entregar', {})).status, 404);

  // F1: excluir o responsável mantém o histórico (com o nome); ele some das listas e do leitor
  assert.equal((await adm('DELETE', `/api/responsaveis/${respX}`)).status, 200);
  const hist = (await adm('GET', `/api/retiradas?inicio=${hoje}`)).corpo.find((f) => f.id === cx.id);
  assert.ok(hist, 'retirada continua no histórico'); assert.equal(hist.responsavel, 'Responsável Excluído');
  assert.ok((await adm('GET', `/api/eventos?inicio=${hoje}`)).corpo.some((e) => e.user_id === String(respX) && e.responsavel === 'Responsável Excluído'), 'acesso com o nome');
  assert.ok(!(await adm('GET', '/api/responsaveis')).corpo.some((r) => r.id === respX), 'fora da lista');
  assert.equal((await adm('PUT', `/api/responsaveis/${respX}`, { nome: 'X' })).status, 404, 'não edita excluído');
  assert.equal((await adm('POST', `/api/simular/${respX}`)).status, 404, 'não entra na fila');
  assert.equal((await adm('POST', '/api/responsaveis', { nome: 'Novo com o mesmo CPF', parentesco: 'Pai', foto: FOTO, consentimento: true, documento: '111.444.777-35' })).status, 200, 'CPF do excluído fica livre');

  const agora = new Date(); const minDia = agora.getHours() * 60 + agora.getMinutes();
  if (minDia < 41 || minDia > 23 * 60 + 50) return; // evita virada da meia-noite
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const cedo = hhmm(minDia - 40);
  const ana = (await adm('POST', '/api/alunos', { nome: 'Ana QA', turma_id: turma, horario_entrada: '00:00', horario_saida: cedo })).corpo.id;
  const bruno = (await adm('POST', '/api/alunos', { nome: 'Bruno QA', turma_id: turma, horario_entrada: '23:58', horario_saida: '23:59' })).corpo.id;

  // F2: responsável de dois alunos, só um atrasado: o relatório "por aluno" não culpa o pontual
  const tia = (await adm('POST', '/api/responsaveis', { nome: 'Tia QA', parentesco: 'Tia', foto: FOTO, alunos: [ana, bruno], consentimento: true })).corpo.id;
  await adm('POST', `/api/simular/${tia}`);
  const ct = (await fila()).aguardando.find((f) => f.responsavel_id === tia);
  assert.equal(ct.situacao, 'atrasado', 'card mostra o atraso da Ana');
  const atr = (await adm('GET', '/api/atrasos')).corpo;
  assert.ok(atr.alunos.some((a) => a.aluno === 'Ana QA'), 'Ana atrasada');
  assert.ok(!atr.alunos.some((a) => a.aluno === 'Bruno QA'), 'Bruno não estava atrasado');
  await port('POST', `/api/fila/${ct.id}/entregar`, {});

  // F3: o tio chega depois que a Ana já saiu: o atraso dela não conta
  const ana2 = (await adm('POST', '/api/alunos', { nome: 'Ana Dois QA', turma_id: turma, horario_entrada: '00:00', horario_saida: cedo })).corpo.id;
  const bruno2 = (await adm('POST', '/api/alunos', { nome: 'Bruno Dois QA', turma_id: turma, horario_entrada: '23:58', horario_saida: '23:59' })).corpo.id;
  const pai = (await adm('POST', '/api/responsaveis', { nome: 'Pai QA', parentesco: 'Pai', foto: FOTO, alunos: [ana2], consentimento: true })).corpo.id;
  const tio = (await adm('POST', '/api/responsaveis', { nome: 'Tio QA', parentesco: 'Tio', foto: FOTO, alunos: [ana2, bruno2], consentimento: true })).corpo.id;
  await adm('POST', `/api/simular/${pai}`);
  const cp = (await fila()).aguardando.find((f) => f.responsavel_id === pai);
  assert.equal(cp.situacao, 'atrasado');
  await port('POST', `/api/fila/${cp.id}/entregar`, {});
  await pausa();
  await adm('POST', `/api/simular/${tio}`);
  const cti = (await fila()).aguardando.find((f) => f.responsavel_id === tio);
  assert.notEqual(cti.situacao, 'atrasado', 'só o Bruno (saída 23:59) conta'); assert.ok(!(cti.atraso_min > 0), 'sem atraso');
  await pausa();
  await adm('POST', `/api/simular/${pai}`);
  const cp2 = (await fila()).aguardando.find((f) => f.responsavel_id === pai);
  assert.equal(cp2.situacao, null, 'o pai volta (Ciente): sem atraso'); assert.equal(cp2.atraso_min, null);
  for (const f of [cti, cp2]) await port('POST', `/api/fila/${f.id}/entregar`, {});
});

test('[F65] entrega = 1º registro do aluno no dia; os seguintes são retirada', async () => {
  const agora = new Date(); if (agora.getHours() === 0 && agora.getMinutes() < 2) return; // evita a virada do dia
  const pausa = () => new Promise((ok) => setTimeout(ok, 1100));
  const turma = (await adm('POST', '/api/turmas', { nome: 'Turma Regra Dia' })).corpo.id;
  // Horários reais (entrada 23:58): pela regra antiga, toda passagem do dia seria entrega
  const a1 = (await adm('POST', '/api/alunos', cru({ nome: 'Regra Ana', turma_id: ids.turma, horario_entrada: '23:58', horario_saida: '23:59' }))).corpo.id;
  const a2 = (await adm('POST', '/api/alunos', cru({ nome: 'Regra Beto', turma_id: turma, horario_entrada: '23:58', horario_saida: '23:59' }))).corpo.id;
  const mae = (await adm('POST', '/api/responsaveis', { nome: 'Mãe Regra', parentesco: 'Mãe', foto: FOTO, alunos: [a1], consentimento: true })).corpo.id;
  const pai = (await adm('POST', '/api/responsaveis', { nome: 'Pai Regra', parentesco: 'Pai', foto: FOTO, alunos: [a1, a2], consentimento: true })).corpo.id;
  const card = async (r) => (await port('GET', '/api/fila')).corpo.aguardando.filter((f) => f.responsavel_id === r).pop();
  await adm('POST', `/api/simular/${mae}`);
  const c1 = await card(mae);
  assert.equal(c1.movimento, 'entrega', '1º registro da Ana: entrega');
  // Leitura repetida com o card na fila: não duplica
  await pausa(); await adm('POST', `/api/simular/${mae}`);
  assert.equal((await port('GET', '/api/fila')).corpo.aguardando.filter((f) => f.responsavel_id === mae).length, 1, 'não duplica');
  await port('POST', `/api/fila/${c1.id}/entregar`, {});
  // Outro responsável depois: a Ana já passou hoje → retirada (com o Beto, que ainda não passou, vale a retirada)
  await adm('POST', `/api/simular/${pai}`);
  const c2 = await card(pai);
  assert.equal(c2.movimento, 'retirada', 'registro seguinte do dia: retirada');
  assert.equal(c2.horario_previsto, '23:59', 'comparada à saída');
  assert.equal(c2.situacao, 'adiantado', 'antes da saída: retirada adiantada');
  // A mesma pessoa de novo, depois de confirmada: também retirada
  await port('POST', `/api/fila/${c2.id}/entregar`, {});
  await pausa(); await adm('POST', `/api/simular/${mae}`);
  const c3 = await card(mae);
  assert.equal(c3.movimento, 'retirada', 'a mãe voltando no mesmo dia: retirada');
  // A portaria ainda pode corrigir
  assert.equal((await port('POST', `/api/fila/${c3.id}/movimento`, { movimento: 'entrega' })).status, 200);
  assert.equal((await card(mae)).movimento, 'entrega');
  await port('POST', `/api/fila/${c3.id}/entregar`, {});
  // Painel explica a regra
  assert.match(await (await fetch(B + '/js/painel.js')).text(), /1º registro do aluno no dia é a entrega/);
});

test('[F64] acesso negado aparece no painel ("Comparecer à secretaria") até a portaria dar ciência', async () => {
  const pausa = () => new Promise((ok) => setTimeout(ok, 1100));
  const al = (await adm('POST', '/api/alunos', { nome: 'Negado Aluno' })).corpo.id;
  const rs = (await adm('POST', '/api/responsaveis', { nome: 'Resp Negado', parentesco: 'Avó', foto: FOTO, alunos: [al], consentimento: true })).corpo.id;
  const fn = (await adm('POST', '/api/funcionarios', { nome: 'Func Negado', cargo: 'Cozinha', foto: FOTO })).corpo.id;
  const negar = (uid, erro = 16, desloc = 0) => fetch(B + '/notification', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ Events: [{ Code: 'AccessControl', Data: { UTC: Math.floor(Date.now() / 1000) - desloc, UserID: uid, Status: 0, Method: 15, ErrorCode: erro } }] }) });
  const negados = async () => (await port('GET', '/api/fila')).corpo.negados;
  assert.equal((await negar(String(rs))).status, 200);
  assert.equal((await negar(String(fn), 18)).status, 200);
  assert.equal((await negar('')).status, 200); // rosto não cadastrado
  let n = await negados();
  const nr = n.find((x) => x.pessoa?.nome === 'Resp Negado'), nf = n.find((x) => x.pessoa?.nome === 'Func Negado'), nd = n.find((x) => !x.pessoa);
  assert.ok(nr && nf && nd, 'responsável, funcionário e desconhecido no painel');
  assert.equal(nr.motivo, 'Não autorizado'); assert.deepEqual(nr.pessoa.alunos, ['Negado Aluno']); assert.equal(nr.pessoa.detalhe, 'Avó');
  assert.equal(nf.pessoa.tipo, 'funcionario'); assert.equal(nf.pessoa.detalhe, 'Cozinha'); assert.equal(nf.motivo, 'Sem permissão nesta porta');
  assert.ok(!(await port('GET', '/api/fila')).corpo.aguardando.some((f) => f.responsavel_id === rs), 'negado não entra na fila de retirada');
  // A mesma pessoa negada de novo: um aviso só (o mais recente); desconhecidos em sequência: um só
  await pausa(); await negar(String(rs)); await negar('', 16, -1);
  n = await negados();
  assert.equal(n.filter((x) => x.pessoa?.nome === 'Resp Negado').length, 1, 'mesma pessoa: um aviso');
  assert.equal(n.filter((x) => !x.pessoa).length, 1, 'desconhecido repetido: um aviso');
  // Acesso antigo (relido do leitor) não aparece
  await negar(String(fn), 16, 3 * 3600);
  assert.equal((await negados()).filter((x) => x.pessoa?.nome === 'Func Negado').length, 1, 'registro antigo não vira aviso');
  // Ciente: só quem confirma no painel; some do painel e fica registrado
  const alvo = (await negados()).find((x) => x.pessoa?.nome === 'Resp Negado');
  assert.equal((await anon('POST', `/api/fila/negados/${alvo.id}/ciente`)).status, 401);
  assert.equal((await port('POST', `/api/fila/negados/${alvo.id}/ciente`)).status, 200);
  assert.equal((await port('POST', `/api/fila/negados/${alvo.id}/ciente`)).status, 404, 'ciência dupla');
  assert.ok(!(await negados()).some((x) => x.id === alvo.id), 'some do painel');
  for (const x of await negados()) await port('POST', `/api/fila/negados/${x.id}/ciente`);
  assert.equal((await negados()).length, 0);
  // Continua no histórico de acessos
  assert.ok((await adm('GET', `/api/eventos?inicio=${hojeTxt()}&resultado=negado`)).corpo.some((e) => e.user_id === String(rs)), 'histórico de acessos');
  const html = await (await fetch(B + '/painel.html')).text();
  assert.match(html, /id="negados"/);
  assert.match(await (await fetch(B + '/js/painel.js')).text(), /Comparecer à secretaria/);
});

test('[F63] modo demonstração: limpar as passagens pelo painel (painel e históricos)', async () => {
  const hoje = new Date().toLocaleDateString('sv-SE');
  const pausa = () => new Promise((r) => setTimeout(r, 1100));
  const push = (utc, uid) => fetch(B + '/notification', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ Events: [{ Code: 'AccessControl', Data: { UTC: utc, UserID: String(uid), Status: 1, Method: 15, ErrorCode: 0 } }] }) });
  const acessosHoje = async () => (await adm('GET', `/api/eventos?inicio=${hoje}`)).corpo;

  // Desligado por padrão: o painel não limpa nada; só quem tem Diagnóstico liga
  assert.equal((await port('GET', '/api/fila')).corpo.demonstracao, false);
  assert.equal((await port('POST', '/api/fila/demonstracao/limpar', {})).status, 409, 'desligado: recusa');
  assert.equal((await port('PUT', '/api/demonstracao', { ativo: true })).status, 403, 'portaria não liga');
  assert.equal((await adm('PUT', '/api/demonstracao', { ativo: 'sim' })).status, 400);
  assert.deepEqual((await adm('PUT', '/api/demonstracao', { ativo: true })).corpo, { ativo: true });
  assert.equal((await port('GET', '/api/fila')).corpo.demonstracao, true, 'o painel fica sabendo (mostra o botão)');
  assert.equal((await adm('GET', '/api/demonstracao')).corpo.ativo, true);
  const verif = (await adm('POST', '/api/diagnostico/verificar')).corpo.itens.find((i) => i.funcionalidade === 'F63');
  assert.equal(verif.status, 'alerta', 'Verificar sistema avisa que está ligado');

  // Cenário do showroom: o pai passa (retirada), é confirmado, passa de novo e o aluno aparece como já retirado
  const turma = (await adm('POST', '/api/turmas', { nome: 'Turma Demo', periodo: 'Manhã' })).corpo.id;
  const al = (await adm('POST', '/api/alunos', { nome: 'Caio Demo', turma_id: turma, horario_entrada: '00:00', horario_saida: '00:01' })).corpo.id;
  const pai = (await adm('POST', '/api/responsaveis', { nome: 'Pai Demo', parentesco: 'Pai', foto: FOTO, alunos: [al], consentimento: true })).corpo.id;
  const mae = (await adm('POST', '/api/responsaveis', { nome: 'Mãe Demo', parentesco: 'Mãe', foto: FOTO, alunos: [al], consentimento: true })).corpo.id;
  const func = (await adm('POST', '/api/funcionarios', { nome: 'Recepção Demo', cargo: 'Recepção', foto: FOTO })).corpo.id;
  await adm('POST', '/api/recados', { alunos: [al], tipo: 'aviso', texto: 'Recado da demonstração', conferir: true });
  await adm('POST', `/api/simular/${pai}`);
  const c1 = (await port('GET', '/api/fila')).corpo.aguardando.find((f) => f.responsavel_id === pai);
  const rid = c1.recados.find((r) => r.texto === 'Recado da demonstração').id;
  assert.equal((await port('POST', `/api/fila/${c1.id}/recados/${rid}/resolver`, { acao: 'conferido' })).status, 200);
  assert.equal((await port('POST', `/api/fila/${c1.id}/entregar`, {})).status, 200);
  await pausa();
  await adm('POST', `/api/simular/${pai}`);
  const c2 = (await port('GET', '/api/fila')).corpo.aguardando.find((f) => f.responsavel_id === pai);
  assert.ok(c2.criancas[0].retirado, 'antes de limpar: aparece "já retirado"');
  await adm('POST', `/api/simular/${mae}`);
  const utcF = Math.floor(Date.now() / 1000);
  await push(utcF, func);

  // Lista do painel: quem passou hoje
  assert.equal((await anon('GET', '/api/fila/demonstracao')).status, 401);
  const lista = (await port('GET', '/api/fila/demonstracao')).corpo;
  const lp = lista.pessoas.find((x) => x.id === pai);
  assert.deepEqual([lp.passagens, lp.acessos, lp.tipo], [2, 2, 'responsavel']);
  assert.ok(lista.pessoas.some((x) => x.id === func && x.tipo === 'funcionario' && x.acessos === 1 && x.passagens === 0));
  assert.ok((await port('GET', '/api/fila/demonstracao?anteriores=1')).corpo.pessoas.some((x) => x.id === pai), 'todos os dias inclui hoje');
  assert.equal((await port('POST', '/api/fila/demonstracao/limpar', { pessoa: 'x' })).status, 400);
  assert.equal((await port('POST', '/api/fila/demonstracao/limpar', { pessoa: 999999 })).status, 404);

  // Limpar só o pai: some do painel e dos históricos; a mãe e o funcionário continuam
  const r1 = (await port('POST', '/api/fila/demonstracao/limpar', { pessoa: pai })).corpo;
  assert.deepEqual([r1.passagens, r1.acessos, r1.reabertos], [2, 2, 1]);
  const fila = (await port('GET', '/api/fila')).corpo;
  assert.ok(!fila.aguardando.some((f) => f.responsavel_id === pai) && !fila.entregues.some((f) => f.responsavel_id === pai), 'sumiu do painel');
  const cMae = fila.aguardando.find((f) => f.responsavel_id === mae);
  assert.ok(cMae && !cMae.criancas[0].retirado, 'o aluno não aparece mais como já retirado');
  assert.ok(!(await adm('GET', `/api/retiradas?inicio=${hoje}`)).corpo.some((f) => f.responsavel_id === pai), 'histórico de alunos');
  const ac = await acessosHoje();
  assert.ok(!ac.some((e) => e.user_id === String(pai)), 'histórico de acessos');
  assert.ok(ac.some((e) => e.user_id === String(func)) && ac.some((e) => e.user_id === String(mae)), 'os outros continuam');
  const rec = (await adm('GET', '/api/recados?situacao=aberto')).corpo.lista.find((r) => r.id === rid);
  assert.ok(rec, 'recado conferido na passagem apagada volta a pendente');
  assert.match((await adm('GET', `/api/recados?busca=${encodeURIComponent('limpeza da demonstração')}`)).corpo.lista.map((r) => r.id).join(','), new RegExp(`\\b${rid}\\b`), 'com log');

  // Limpar tudo: painel vazio, sem acessos de hoje (inclui funcionário)
  const r2 = (await port('POST', '/api/fila/demonstracao/limpar', {})).corpo;
  assert.ok(r2.passagens >= 1 && r2.acessos >= 2);
  const vazia = (await port('GET', '/api/fila')).corpo;
  assert.equal(vazia.aguardando.length + vazia.entregues.length, 0, 'painel vazio');
  assert.equal((await acessosHoje()).length, 0, 'sem acessos de hoje');
  assert.equal((await port('GET', '/api/fila/demonstracao')).corpo.pessoas.length, 0);

  // O leitor é relido a partir do último horário: o acesso apagado não volta
  await push(utcF, func);
  assert.equal((await acessosHoje()).length, 0, 'acesso apagado não volta ao reler o leitor');
  // Uma passagem nova entra normalmente
  await pausa();
  await adm('POST', `/api/simular/${pai}`);
  const nova = (await port('GET', '/api/fila')).corpo.aguardando.find((f) => f.responsavel_id === pai);
  assert.ok(nova && !nova.criancas[0].retirado, 'nova demonstração começa do zero');

  // Desligar: o painel não limpa mais
  assert.deepEqual((await adm('PUT', '/api/demonstracao', { ativo: false })).corpo, { ativo: false });
  assert.equal((await port('GET', '/api/fila')).corpo.demonstracao, false);
  assert.equal((await port('POST', '/api/fila/demonstracao/limpar', { pessoa: pai })).status, 409);
});

test('[F50] licenciador redefine o banco de dados (escola volta ao estado de instalação nova)', async () => {
  const tur = (await adm('POST', '/api/turmas', { nome: 'Redefinir T1' })).corpo.id;
  const al = (await adm('POST', '/api/alunos', { nome: 'Aluno Redefinir', turma_id: tur, foto: FOTO })).corpo.id;
  const rs = (await adm('POST', '/api/responsaveis', { nome: 'Resp Redefinir', foto: FOTO, alunos: [al] })).corpo.id;
  await adm('POST', '/api/funcionarios', { nome: 'Func Redefinir', cargo: 'Portaria', foto: FOTO });
  await adm('POST', `/api/simular/${rs}`);
  const perfis = (await adm('GET', '/api/perfis')).corpo;
  await adm('POST', '/api/usuarios', { nome: 'Usuária Escola', login: 'usuaria.redef', senha: 'senha-123', perfil_id: perfis[0].id });
  const licencasAntes = (await lic('GET', '/api/licenciador/licencas')).corpo.licencas;
  const identAntes = (await anon('GET', '/api/identidade')).corpo;

  assert.equal((await adm('GET', '/api/licenciador/redefinir')).status, 403, 'escola não redefine');
  assert.equal((await adm('POST', '/api/licenciador/redefinir', { senha: SENHA_ADMIN, confirmacao: 'REDEFINIR' })).status, 403);
  const resumo = (await lic('GET', '/api/licenciador/redefinir')).corpo;
  assert.equal(resumo.frase, 'REDEFINIR');
  assert.ok(resumo.alunos >= 1 && resumo.responsaveis >= 1 && resumo.funcionarios >= 1 && resumo.turmas >= 1 && resumo.acessos >= 1 && resumo.retiradas >= 1 && resumo.usuarios >= 2);
  assert.equal((await lic('POST', '/api/licenciador/redefinir', { senha: SENHA_LIC, confirmacao: 'apagar' })).status, 400, 'frase errada');
  assert.equal((await lic('POST', '/api/licenciador/redefinir', { senha: 'errada', confirmacao: 'REDEFINIR' })).status, 403, 'senha errada');
  assert.ok((await adm('GET', '/api/alunos')).corpo.length >= 1, 'nada foi apagado nas tentativas inválidas');

  const r = await lic('POST', '/api/licenciador/redefinir', { senha: SENHA_LIC, confirmacao: 'redefinir' });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.apagados.alunos, resumo.alunos);
  const depois = (await lic('GET', '/api/licenciador/redefinir')).corpo;
  for (const k of ['turmas', 'alunos', 'responsaveis', 'funcionarios', 'acessos', 'retiradas']) assert.equal(depois[k], 0, `${k} apagados`);
  assert.equal(depois.usuarios, 1, 'só o admin inicial');

  // Escola: sessões antigas encerradas, admin inicial com troca obrigatória, usuários antigos não existem
  assert.equal((await adm('GET', '/api/alunos')).status, 401, 'sessão da escola encerrada');
  const novo = cliente();
  assert.equal((await novo('POST', '/api/login', { login: 'usuaria.redef', senha: 'senha-123' })).status, 401);
  assert.equal((await novo('POST', '/api/login', { login: 'admin', senha: SENHA_ADMIN })).status, 200, 'admin com a senha inicial');
  assert.equal((await novo('GET', '/api/eu')).corpo.trocarSenha, true, 'troca de senha exigida');
  assert.deepEqual((await lic('GET', '/api/perfis')).corpo.map((p) => p.nome).sort(), ['Administrador', 'Portaria', 'Secretaria'], 'perfis padrão');

  // Licenciador continua logado; licenças, identidade e fila
  assert.equal((await lic('GET', '/api/eu')).status, 200, 'licenciador continua com acesso');
  assert.deepEqual((await lic('GET', '/api/licenciador/licencas')).corpo.licencas.map((l) => l.id), licencasAntes.map((l) => l.id), 'licenças mantidas');
  assert.equal((await anon('GET', '/api/identidade')).corpo.nomeEscola, identAntes.nomeEscola, 'identidade mantida');
  const fila = (await lic('GET', '/api/fila')).corpo;
  assert.equal(fila.aguardando.length + fila.entregues.length, 0, 'fila vazia');
  assert.equal(readdirSync(join(DADOS, 'fotos')).length, 0, 'fotos apagadas');
  // IDs de pessoas não se repetem (o leitor pode ainda ter o cadastro antigo)
  const rs2 = (await lic('POST', '/api/responsaveis', { nome: 'Depois da redefinição', foto: FOTO, alunos: [] })).corpo.id;
  assert.ok(rs2 > rs, 'ID novo maior que os antigos');
});
