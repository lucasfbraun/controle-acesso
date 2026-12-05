// Backup criptografado do banco e dos arquivos (fotos, logos, identidade), com agendamento e importação.
//
// Formato do arquivo (.cabk):
//   "CABK1\n" | uint32 tamanho do cabeçalho | cabeçalho JSON | conteúdo cifrado
// O conteúdo (gzip de um contêiner de arquivos) é cifrado com AES-256-GCM e uma chave aleatória.
// Essa chave é cifrada com a chave pública RSA da instalação. A chave privada RSA vai no cabeçalho,
// protegida pela senha de backup (PKCS#8 com AES-256). Resultado:
//   - o servidor faz backups automáticos sem conhecer a senha;
//   - só quem tem a senha abre o backup, em qualquer instalação.
// As chaves ficam em config.json → backup (gere com: npm run backup:configurar -- <senha>).
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync, accessSync, constants } from 'node:fs';
import { join, resolve, basename, parse as parsePath } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { randomBytes, createCipheriv, createDecipheriv, publicEncrypt, privateDecrypt, createPrivateKey, constants as cc } from 'node:crypto';
import { homedir, platform } from 'node:os';
import { db, getEstado, setEstado } from './db.js';
import { config, DIR_DADOS, DIR_FOTOS, DIR_EVENTOS, lerJsonSeguro } from './config.js';
import { DIR_MARCA } from './identidade.js';

const MAGICO = Buffer.from('CABK1\n');
const ARQ_CONFIG = join(DIR_DADOS, 'backup.json');
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });

export const backupConfigurado = () => !!(config.backup?.chavePublica && config.backup?.chavePrivada);
if (!backupConfigurado()) console.warn('[backup] chaves de backup ausentes em config.json. Execute: npm run backup:configurar -- <senha>');

// ---------------- Configuração do agendamento ----------------
const PADRAO = { ativo: false, periodicidade: 'diario', hora: '02:00', diaSemana: 0, intervaloHoras: 6, pasta: join(DIR_DADOS, 'backups'), manter: 30 };

export function obterConfigBackup() {
  const salvo = lerJsonSeguro(ARQ_CONFIG);
  const c = { ...PADRAO, ...salvo };
  return { ...c, configurado: backupConfigurado(), ultimo: getEstado('backup_ultimo'), ultimoErro: getEstado('backup_ultimo_erro'), proximo: proximaExecucao(c) };
}

export function salvarConfigBackup(d) {
  const c = { ...PADRAO, ...(lerJsonSeguro(ARQ_CONFIG)) };
  if (d.ativo !== undefined) c.ativo = !!d.ativo;
  if (d.periodicidade !== undefined) {
    if (!['diario', 'semanal', 'intervalo'].includes(d.periodicidade)) throw erro('Periodicidade inválida');
    c.periodicidade = d.periodicidade;
  }
  if (d.hora !== undefined) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.hora)) throw erro('Hora inválida (HH:MM)'); c.hora = d.hora; }
  if (d.diaSemana !== undefined) { const n = Number(d.diaSemana); if (!(n >= 0 && n <= 6)) throw erro('Dia da semana inválido'); c.diaSemana = n; }
  if (d.intervaloHoras !== undefined) { const n = Number(d.intervaloHoras); if (!(Number.isInteger(n) && n >= 1 && n <= 168)) throw erro('Intervalo deve ser de 1 a 168 horas'); c.intervaloHoras = n; }
  if (d.manter !== undefined) { const n = Number(d.manter); if (!(Number.isInteger(n) && n >= 1 && n <= 365)) throw erro('Quantidade a manter deve ser de 1 a 365'); c.manter = n; }
  if (d.pasta !== undefined) c.pasta = verificarPasta(d.pasta).caminho;
  if (c.ativo && !backupConfigurado()) throw erro('Backup não configurado nesta instalação (execute npm run backup:configurar).');
  writeFileSync(ARQ_CONFIG, JSON.stringify(c, null, 2));
  return obterConfigBackup();
}

/** Confere a pasta sem criar nada (usado pela verificação do sistema). */
export function situacaoPasta(caminho) {
  const abs = resolve(String(caminho || ''));
  if (!existsSync(abs)) return { caminho: abs, existe: false, gravavel: false };
  try { accessSync(abs, constants.W_OK); return { caminho: abs, existe: true, gravavel: true }; }
  catch { return { caminho: abs, existe: true, gravavel: false }; }
}

/** Garante que a pasta existe (cria se preciso) e tem permissão de escrita. */
/** Só pastas em discos locais: caminhos de rede (\\\\servidor\\pasta) são recusados. Unidades mapeadas (Z:) não são detectáveis aqui. */
function exigirPastaLocal(p) {
  const s = String(p || '').trim();
  if (/^[\\/]{2}/.test(s)) throw erro('Use uma pasta em um disco desta máquina (caminhos de rede \\\\servidor não são aceitos)');
  const abs = resolve(s);
  if (platform() === 'win32' && !/^[A-Za-z]:\\/.test(abs)) throw erro('Use uma pasta em um disco desta máquina');
  return abs;
}

export function verificarPasta(caminho) {
  const p = String(caminho || '').trim();
  if (!p) throw erro('Informe a pasta de destino');
  const abs = exigirPastaLocal(p);
  try { mkdirSync(abs, { recursive: true }); accessSync(abs, constants.W_OK); }
  catch (e) { throw erro(`Não foi possível usar a pasta "${abs}": ${e.code === 'EACCES' || e.code === 'EPERM' ? 'sem permissão de escrita' : e.message}`); }
  return { caminho: abs, ok: true };
}

/** Lista unidades e subpastas para o seletor de pasta do admin. */
export function listarPastas(caminho) {
  if (!caminho) {
    const raizes = platform() === 'win32'
      ? 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => `${l}:\\`).filter((d) => { try { statSync(d); return true; } catch { return false; } })
      : ['/'];
    return { caminho: '', pai: null, pastas: raizes.map((r) => ({ nome: r, caminho: r })), atalhos: [
      { nome: 'Pasta de dados do sistema', caminho: join(DIR_DADOS, 'backups') },
      { nome: 'Documentos', caminho: join(homedir(), 'Documents') },
      ...(platform() === 'linux' && existsSync('/srv/sipre-backup') ? [{ nome: 'Backup SIPRE (/srv/sipre-backup)', caminho: '/srv/sipre-backup' }] : []),
    ] };
  }
  const abs = exigirPastaLocal(caminho);
  let itens;
  try { itens = readdirSync(abs, { withFileTypes: true }); } catch (e) { throw erro(`Não foi possível abrir "${abs}"`); }
  const pastas = itens.filter((i) => { try { return i.isDirectory() && !i.name.startsWith('$') && !i.name.startsWith('.'); } catch { return false; } })
    .map((i) => ({ nome: i.name, caminho: join(abs, i.name) })).sort((a, b) => a.nome.localeCompare(b.nome)).slice(0, 500);
  const pai = parsePath(abs).root === abs ? '' : resolve(abs, '..');
  return { caminho: abs, pai, pastas };
}

function proximaExecucao(c) {
  if (!c.ativo) return null;
  const ultimo = getEstado('backup_ultimo');
  const agora = new Date();
  if (c.periodicidade === 'intervalo') {
    const base = ultimo ? new Date(ultimo) : agora;
    const prox = new Date(base.getTime() + c.intervaloHoras * 3600_000);
    return (prox < agora ? agora : prox).toISOString();
  }
  const [h, m] = c.hora.split(':').map(Number);
  const prox = new Date(agora); prox.setHours(h, m, 0, 0);
  if (c.periodicidade === 'diario') { if (prox <= agora) prox.setDate(prox.getDate() + 1); }
  else { const dias = (c.diaSemana - prox.getDay() + 7) % 7; prox.setDate(prox.getDate() + dias); if (prox <= agora) prox.setDate(prox.getDate() + 7); }
  return prox.toISOString();
}

// ---------------- Contêiner de arquivos ----------------
function empacotar(entradas) {
  const partes = [];
  for (const [nome, dados] of entradas) {
    const n = Buffer.from(nome, 'utf8');
    const cab = Buffer.alloc(6); cab.writeUInt16LE(n.length, 0); cab.writeUInt32LE(dados.length, 2);
    partes.push(cab, n, dados);
  }
  return gzipSync(Buffer.concat(partes), { level: 6 });
}

function desempacotar(buf) {
  const dados = gunzipSync(buf);
  const out = new Map();
  let p = 0;
  while (p < dados.length) {
    const nl = dados.readUInt16LE(p), dl = dados.readUInt32LE(p + 2);
    const nome = dados.subarray(p + 6, p + 6 + nl).toString('utf8');
    out.set(nome, dados.subarray(p + 6 + nl, p + 6 + nl + dl));
    p += 6 + nl + dl;
  }
  return out;
}

const arquivosDe = (dir, prefixo) => (existsSync(dir) ? readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile()).map((f) => [`${prefixo}/${f}`, readFileSync(join(dir, f))]) : []);

// ---------------- Gerar backup ----------------
let emAndamento = false;

export async function fazerBackup({ motivo = 'manual', pasta } = {}) {
  if (!backupConfigurado()) throw erro('Backup não configurado nesta instalação (execute npm run backup:configurar).', 503);
  if (emAndamento) throw erro('Já existe um backup em andamento');
  emAndamento = true;
  const temp = join(DIR_DADOS, `.backup-${Date.now()}.db`);
  try {
    const cfg = obterConfigBackup();
    const destino = verificarPasta(pasta || cfg.pasta).caminho;
    db.exec(`VACUUM INTO '${temp.replace(/'/g, "''")}'`); // cópia consistente do banco, mesmo em uso
    const entradas = [['escola.db', readFileSync(temp)]];
    const ident = join(DIR_DADOS, 'identidade.json');
    if (existsSync(ident)) entradas.push(['identidade.json', readFileSync(ident)]);
    entradas.push(...arquivosDe(DIR_FOTOS, 'fotos'), ...arquivosDe(DIR_MARCA, 'marca'), ...arquivosDe(DIR_EVENTOS, 'eventos'));

    const chave = randomBytes(32), iv = randomBytes(12);
    const cifra = createCipheriv('aes-256-gcm', chave, iv);
    const conteudo = Buffer.concat([cifra.update(empacotar(entradas)), cifra.final()]);
    const cabecalho = Buffer.from(JSON.stringify({
      versao: 1, criadoEm: new Date().toISOString(), motivo, arquivos: entradas.length,
      escola: (existsSync(ident) ? JSON.parse(readFileSync(ident, 'utf8')).nomeEscola : null) || null,
      iv: iv.toString('base64'), tag: cifra.getAuthTag().toString('base64'),
      chaveCifrada: publicEncrypt({ key: config.backup.chavePublica, padding: cc.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, chave).toString('base64'),
      chavePrivada: config.backup.chavePrivada, // protegida pela senha de backup
    }));
    const tam = Buffer.alloc(4); tam.writeUInt32LE(cabecalho.length, 0);
    const carimbo = new Date().toLocaleString('sv-SE').replace(/[: ]/g, (c) => (c === ' ' ? '_' : '-'));
    const base = `backup_${carimbo}${motivo === 'manual' || motivo === 'agendado' ? '' : '_' + motivo}`;
    // Nunca sobrescreve: dois backups no mesmo segundo recebem sufixo -2, -3...
    let nome = `${base}.cabk`;
    for (let i = 2; existsSync(join(destino, nome)); i++) nome = `${base}-${i}.cabk`;
    const caminho = join(destino, nome);
    writeFileSync(caminho, Buffer.concat([MAGICO, tam, cabecalho, conteudo]));
    setEstado('backup_ultimo', new Date().toISOString());
    setEstado('backup_ultimo_erro', '');
    if (motivo === 'agendado' || motivo === 'manual') aplicarRetencao(destino, cfg.manter);
    const r = { arquivo: nome, caminho, tamanho: statSync(caminho).size, arquivos: entradas.length };
    console.log(`[backup] ${motivo}: ${caminho} (${Math.round(r.tamanho / 1024)} KB, ${r.arquivos} arquivos)`);
    return r;
  } catch (e) {
    setEstado('backup_ultimo_erro', `${new Date().toLocaleString('pt-BR')}: ${e.message}`);
    throw e;
  } finally {
    emAndamento = false;
    try { unlinkSync(temp); } catch {}
  }
}

function aplicarRetencao(pasta, manter) {
  const lista = listarBackups(pasta).filter((b) => !/_(antes-de-importar)/.test(b.arquivo));
  for (const b of lista.slice(manter)) { try { unlinkSync(join(pasta, b.arquivo)); } catch {} }
}

export function listarBackups(pasta = obterConfigBackup().pasta) {
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta).filter((f) => /^backup_.*\.cabk$/.test(f)).map((f) => {
    const st = statSync(join(pasta, f));
    return { arquivo: f, tamanho: st.size, criadoEm: st.mtime.toISOString() };
  }).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}

export function caminhoBackup(arquivo) {
  const nome = basename(String(arquivo || ''));
  if (!/^backup_.*\.cabk$/.test(nome)) throw erro('Arquivo de backup inválido');
  const caminho = join(obterConfigBackup().pasta, nome);
  if (!existsSync(caminho)) throw erro('Backup não encontrado', 404);
  return caminho;
}

// ---------------- Importar backup ----------------
/** Abre e descriptografa um backup. Lança erro se a senha estiver errada ou o arquivo corrompido. */
export function abrirBackup(buf, senha) {
  if (!Buffer.isBuffer(buf) || buf.length < 10 || !buf.subarray(0, MAGICO.length).equals(MAGICO)) throw erro('Arquivo não é um backup deste sistema (.cabk)');
  const tam = buf.readUInt32LE(MAGICO.length);
  let cab;
  try { cab = JSON.parse(buf.subarray(MAGICO.length + 4, MAGICO.length + 4 + tam).toString('utf8')); } catch { throw erro('Backup corrompido (cabeçalho)'); }
  let privada;
  try { privada = createPrivateKey({ key: cab.chavePrivada, format: 'pem', passphrase: String(senha || '') }); }
  catch { throw erro('Senha de descriptografia incorreta', 401); }
  let chave;
  try { chave = privateDecrypt({ key: privada, padding: cc.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(cab.chaveCifrada, 'base64')); }
  catch { throw erro('Senha de descriptografia incorreta', 401); }
  const decifra = createDecipheriv('aes-256-gcm', chave, Buffer.from(cab.iv, 'base64'));
  decifra.setAuthTag(Buffer.from(cab.tag, 'base64'));
  let pacote;
  try { pacote = Buffer.concat([decifra.update(buf.subarray(MAGICO.length + 4 + tam)), decifra.final()]); }
  catch { throw erro('Backup corrompido ou adulterado (falha na verificação de integridade)'); }
  const arquivos = desempacotar(pacote);
  if (!arquivos.has('escola.db')) throw erro('Backup sem banco de dados');
  return { cabecalho: { ...cab, chavePrivada: undefined, chaveCifrada: undefined }, arquivos };
}

// Não vêm do backup: sessões, o histórico de tokens do licenciador desta instalação e o controle de autoincremento.
// (Licenciadores ocultos que vierem no backup são removidos por garantirLicenciador logo após a importação.)
const NAO_RESTAURAR = new Set(['sessoes', 'sqlite_sequence', 'tokens_gerados', 'senha_redefinicoes']);
const UNIR = new Set(['licencas_revogadas']);

/**
 * Substitui o banco e os arquivos atuais pelo conteúdo do backup.
 * Antes, gera um backup de segurança do estado atual.
 */
export async function importarBackup(buf, senha, { aoRestaurar } = {}) {
  const { cabecalho, arquivos } = abrirBackup(buf, senha); // valida senha antes de mexer em qualquer coisa
  for (const nome of arquivos.keys()) {
    const pref = ['fotos/', 'marca/', 'eventos/'].find((x) => nome.startsWith(x));
    if (!pref) continue;
    const arq = nome.slice(pref.length);
    if (!arq || arq === '.' || arq === '..' || basename(arq) !== arq) throw erro('Backup inválido: nome de arquivo inesperado');
  }
  let seguranca = null;
  try { seguranca = await fazerBackup({ motivo: 'antes-de-importar' }); } catch (e) { console.warn('[backup] não foi possível gerar backup de segurança:', e.message); }

  const temp = join(DIR_DADOS, `.importar-${Date.now()}.db`);
  writeFileSync(temp, arquivos.get('escola.db'));
  try {
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(`ATTACH DATABASE '${temp.replace(/'/g, "''")}' AS bk`);
    try {
      db.exec('BEGIN');
      const tabelasBk = db.prepare("SELECT name FROM bk.sqlite_master WHERE type = 'table'").all().map((t) => t.name);
      const tabelasAtuais = new Set(db.prepare("SELECT name FROM main.sqlite_master WHERE type = 'table'").all().map((t) => t.name));
      const resumo = {};
      for (const t of tabelasBk) {
        if (NAO_RESTAURAR.has(t) || !tabelasAtuais.has(t)) continue;
        if (UNIR.has(t)) { // soma o backup ao que já existe: uma revogação nunca é desfeita por importação
          const ca = new Set(db.prepare(`PRAGMA main.table_info("${t}")`).all().map((c) => c.name));
          const cs = db.prepare(`PRAGMA bk.table_info("${t}")`).all().map((c) => c.name).filter((c) => ca.has(c)).map((c) => `"${c}"`).join(', ');
          db.exec(`INSERT OR IGNORE INTO main."${t}" (${cs}) SELECT ${cs} FROM bk."${t}"`);
          resumo[t] = db.prepare(`SELECT COUNT(*) AS n FROM main."${t}"`).get().n;
          continue;
        }
        const colsAtuais = new Set(db.prepare(`PRAGMA main.table_info("${t}")`).all().map((c) => c.name));
        const cols = db.prepare(`PRAGMA bk.table_info("${t}")`).all().map((c) => c.name).filter((c) => colsAtuais.has(c));
        const lista = cols.map((c) => `"${c}"`).join(', ');
        db.exec(`DELETE FROM main."${t}"`);
        db.exec(`INSERT INTO main."${t}" (${lista}) SELECT ${lista} FROM bk."${t}"`);
        resumo[t] = db.prepare(`SELECT COUNT(*) AS n FROM main."${t}"`).get().n;
      }
      if (tabelasBk.includes('sqlite_sequence')) {
        db.exec('DELETE FROM main.sqlite_sequence');
        db.exec('INSERT INTO main.sqlite_sequence (name, seq) SELECT name, seq FROM bk.sqlite_sequence');
      }
      db.exec('DELETE FROM main.sessoes'); // todos precisam entrar de novo (ids de usuário podem ter mudado)
      aoRestaurar?.(); // saneamento dentro da mesma transação: se falhar, nada da importação é gravado
      db.exec('COMMIT');
      cabecalho.resumo = resumo;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    } finally {
      db.exec('DETACH DATABASE bk');
      db.exec('PRAGMA foreign_keys = ON');
    }
  } finally {
    try { unlinkSync(temp); } catch {}
  }

  // Arquivos: fotos, logos, fotos de eventos e identidade
  for (const [dir, prefixo] of [[DIR_FOTOS, 'fotos/'], [DIR_MARCA, 'marca/'], [DIR_EVENTOS, 'eventos/']]) {
    mkdirSync(dir, { recursive: true });
    for (const f of readdirSync(dir)) { try { unlinkSync(join(dir, f)); } catch {} }
    for (const [nome, dados] of arquivos) if (nome.startsWith(prefixo)) writeFileSync(join(dir, basename(nome)), dados);
  }
  const ident = join(DIR_DADOS, 'identidade.json');
  if (arquivos.has('identidade.json')) writeFileSync(ident, arquivos.get('identidade.json'));
  else if (existsSync(ident)) unlinkSync(ident);

  console.log(`[backup] importado backup de ${cabecalho.criadoEm} (${cabecalho.escola || 'sem nome'})`);
  return { ...cabecalho, backupSeguranca: seguranca?.arquivo || null };
}

// ---------------- Agendador ----------------
export function iniciarAgendador() {
  const verificar = async () => {
    const c = obterConfigBackup();
    if (!c.ativo || !c.configurado || !c.proximo) return;
    const ultimo = c.ultimo ? new Date(c.ultimo) : null;
    const devido = c.periodicidade === 'intervalo'
      ? !ultimo || Date.now() - ultimo.getTime() >= c.intervaloHoras * 3600_000
      : (() => {
          // Horário do dia (e dia da semana) passou e ainda não houve backup desde então.
          const [h, m] = c.hora.split(':').map(Number);
          const alvo = new Date(); alvo.setHours(h, m, 0, 0);
          if (c.periodicidade === 'semanal') alvo.setDate(alvo.getDate() - ((alvo.getDay() - c.diaSemana + 7) % 7));
          return Date.now() >= alvo.getTime() && (!ultimo || ultimo < alvo);
        })();
    if (devido) { try { await fazerBackup({ motivo: 'agendado' }); } catch (e) { console.warn('[backup] falha no backup agendado:', e.message); } }
  };
  setInterval(verificar, 60_000);
  setTimeout(verificar, 10_000);
}
