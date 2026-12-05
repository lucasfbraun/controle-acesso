// Etapas interativas da instalação em uma máquina nova (chamado pelo instalar.bat).
// Cria o config.json e configura licenciamento e backup. Pode ser executado de novo:
// o que já está configurado é mantido.
import { createInterface } from 'node:readline';
import { readFileSync, writeFileSync, existsSync, copyFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = process.env.CONFIG || join(RAIZ, 'config.json');
// Fila de linhas: funciona digitando ou com respostas encadeadas (sem perder linhas); fim da entrada = resposta vazia.
const rl = createInterface({ input: process.stdin, terminal: false });
const fila = [], esperando = [];
let fim = false;
rl.on('line', (l) => (esperando.length ? esperando.shift()(l) : fila.push(l)));
rl.on('close', () => { fim = true; while (esperando.length) esperando.shift()(''); });
const perguntar = (texto) => {
  process.stdout.write(texto);
  const quebra = () => { if (!process.stdin.isTTY) process.stdout.write('\n'); };
  if (fila.length) { quebra(); return Promise.resolve(fila.shift().trim()); }
  if (fim) { process.stdout.write('\n'); return Promise.resolve(''); }
  return new Promise((ok) => esperando.push((l) => { quebra(); ok(l.trim()); }));
};
const ler = () => JSON.parse(readFileSync(CONFIG, 'utf8'));
const rodar = (script, env) => spawnSync(process.execPath, [join(RAIZ, 'tools', script)], { stdio: 'inherit', env: { ...process.env, ...env } }).status === 0;

// 1. config.json
if (!existsSync(CONFIG)) {
  copyFileSync(join(RAIZ, 'config.example.json'), CONFIG);
  let senha = '';
  while (senha.length < 6) {
    senha = await perguntar(' Senha inicial do usuário admin (mínimo 6 caracteres; a troca será exigida no 1º acesso): ');
    if (senha.length < 6) { if (fim) { console.log('   Sem resposta: usando a senha padrão do config (troque no 1º acesso).'); senha = ler().admin?.senha || 'trocar-esta-senha'; break; } console.log('   A senha precisa ter pelo menos 6 caracteres.'); }
  }
  const c = ler(); c.admin = { senha }; writeFileSync(CONFIG, JSON.stringify(c, null, 2) + '\n');
  console.log(' [ok] config.json criado.');
} else {
  console.log(' [ok] config.json já existe — mantido.');
}

// Licenciador e chaves de backup embutidos no instalador (.exe): aplica o que faltar e apaga o arquivo
const EMBUTIDO = join(RAIZ, 'embutido.json');
if (existsSync(EMBUTIDO)) {
  try {
    const emb = JSON.parse(readFileSync(EMBUTIDO, 'utf8'));
    const c = ler();
    if (emb.licenca && !c.licenca?.chavePublica && !c.licenca?.segredo) { c.licenca = emb.licenca; console.log(` [ok] Licenciamento embutido aplicado (licenciador: ${emb.licenca.licenciadorLogin}).`); }
    else if (emb.licenca?.chavePublica && !c.licenca?.chavePublica) { c.licenca = { ...c.licenca, chavePublica: emb.licenca.chavePublica }; console.log(' [ok] Chave pública Ed25519 adicionada (tokens novos CA2).'); }
    if (emb.email?.manterAtivaPara && !c.email?.manterAtivaPara) { c.email = { ...(c.email || {}), manterAtivaPara: emb.email.manterAtivaPara }; console.log(` [ok] E-mail semanal da chave SMTP: ${emb.email.manterAtivaPara}.`); }
    if (emb.backup && !c.backup?.chavePublica) { c.backup = { ...(c.backup || {}), ...emb.backup }; console.log(' [ok] Chaves de backup embutidas aplicadas.'); }
    writeFileSync(CONFIG, JSON.stringify(c, null, 2) + '\n');
  } catch (e) { console.log(' [aviso] Não foi possível aplicar o embutido: ' + e.message); }
  rmSync(EMBUTIDO, { force: true });
}

// 2. Licenciamento
if (ler().licenca?.chavePublica || ler().licenca?.segredo) {
  console.log(' [ok] Licenciamento já configurado.');
} else {
  console.log('\n Licenciamento: informe login, senha e a CHAVE PÚBLICA (ed25519:...) fornecidos pelo fornecedor.');
  console.log(' Deixe o login em branco para configurar depois (npm run licenca:configurar).');
  const login = await perguntar(' Login do licenciador: ');
  if (login) {
    const senha = await perguntar(' Senha do licenciador: ');
    const chave = await perguntar(' Chave pública de licenciamento (ed25519:...): ');
    if (!rodar('configurar-licenca.js', { LIC_LOGIN: login, LIC_SENHA: senha, LIC_CHAVE: chave, CONFIG })) console.log(' [aviso] Licenciamento não configurado.');
  }
}

// 3. Backup criptografado
if (ler().backup?.chavePublica) {
  console.log(' [ok] Backup já configurado.');
} else {
  console.log('\n Backup criptografado: defina a senha de backup (guarde-a: sem ela não há restauração).');
  console.log(' Deixe em branco para configurar depois (npm run backup:configurar).');
  const senha = await perguntar(' Senha de backup (mínimo 8 caracteres): ');
  if (senha && !rodar('configurar-backup.js', { BK_SENHA: senha, CONFIG })) console.log(' [aviso] Backup não configurado.');
}
rl.close();
