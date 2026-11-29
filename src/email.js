// Envio de e-mail por SMTP (Node puro, sem dependências), com padrões do Brevo:
//   servidor smtp-relay.brevo.com · porta 587 (STARTTLS) ou 465 (SSL/TLS) · 2525 alternativa
//   usuário = "Login" em Brevo → Configurações → SMTP & API (não é o endereço do servidor)
//   senha   = chave SMTP gerada na mesma tela (a chave de API NÃO funciona no SMTP)
//   remetente = e-mail verificado ou domínio autenticado no Brevo (não use o login SMTP como remetente)
// A configuração fica no banco (estado 'smtp'); a senha é cifrada com a chave da instalação.
import net from 'node:net';
import tls from 'node:tls';
import { randomBytes } from 'node:crypto';
import { getEstado, setEstado } from './db.js';
import { cifrar, decifrar } from './cripto.js';

export const PADRAO_SMTP = {
  host: 'smtp-relay.brevo.com', porta: 587, seguranca: 'starttls', usuario: '', senha: '',
  remetenteEmail: '', remetenteNome: '', urlSistema: '',
};
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
export const emailValido = (e) => EMAIL_RE.test(String(e || '')) && String(e).length <= 120;

function lerConfig() {
  try { return { ...PADRAO_SMTP, ...JSON.parse(getEstado('smtp', '{}')) }; } catch { return { ...PADRAO_SMTP }; }
}

export const smtpConfigurado = () => { const c = lerConfig(); return !!(c.host && c.usuario && c.senha && c.remetenteEmail); };

/** Configuração para a tela (sem a senha). */
export function obterConfigSmtp() {
  const { senha, ...c } = lerConfig();
  return { ...c, temSenha: !!senha, configurado: smtpConfigurado() };
}

export function salvarConfigSmtp(d = {}) {
  const atual = lerConfig();
  const c = {
    host: String(d.host ?? atual.host).trim(),
    porta: Number(d.porta ?? atual.porta),
    seguranca: d.seguranca ?? atual.seguranca,
    usuario: String(d.usuario ?? atual.usuario).trim(),
    senha: d.senha ? cifrar(String(d.senha)) : d.limparSenha ? '' : atual.senha,
    remetenteEmail: String(d.remetenteEmail ?? atual.remetenteEmail).trim(),
    remetenteNome: String(d.remetenteNome ?? atual.remetenteNome).trim().slice(0, 80),
    urlSistema: String(d.urlSistema ?? atual.urlSistema).trim().replace(/\/+$/, ''),
  };
  if (!/^[a-z0-9.-]{3,253}$/i.test(c.host)) throw erro('Servidor SMTP inválido');
  if (!Number.isInteger(c.porta) || c.porta < 1 || c.porta > 65535) throw erro('Porta inválida');
  if (!['starttls', 'ssl', 'nenhuma'].includes(c.seguranca)) throw erro('Segurança inválida');
  if (c.usuario.length > 120) throw erro('Usuário muito longo');
  if (c.remetenteEmail && !emailValido(c.remetenteEmail)) throw erro('E-mail do remetente inválido');
  if (c.urlSistema && !/^https?:\/\/[^\s/]+(:\d+)?(\/[^\s]*)?$/i.test(c.urlSistema)) throw erro('Endereço do sistema inválido (ex.: http://192.168.1.10:3000)');
  if (/smtp-relay\.brevo\.com/i.test(c.usuario)) throw erro('O usuário é o "Login" mostrado em Brevo → SMTP & API, não o endereço do servidor');
  if (c.remetenteEmail && c.usuario && c.remetenteEmail.toLowerCase() === c.usuario.toLowerCase() && /@smtp-brevo\.com$/i.test(c.usuario)) {
    throw erro('Use como remetente um e-mail verificado no Brevo, não o login SMTP');
  }
  setEstado('smtp', JSON.stringify(c));
  return obterConfigSmtp();
}

// ---------------- Cliente SMTP ----------------
const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
const cabecalhoUtf8 = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const quebrar = (s) => s.replace(/.{1,76}/g, '$&\r\n');
const limparCabecalho = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();

/** Conversa SMTP: devolve funções para enviar comandos e ler respostas (multilinha). */
function conversa(socketInicial, timeoutMs) {
  let socket = socketInicial, buffer = '', esperando = null, falha = null;
  const linhas = [];
  const aoDados = (d) => {
    buffer += d.toString('utf8');
    let i;
    while ((i = buffer.indexOf('\n')) >= 0) {
      const l = buffer.slice(0, i).replace(/\r$/, ''); buffer = buffer.slice(i + 1);
      linhas.push(l);
      if (/^\d{3} /.test(l) || /^\d{3}$/.test(l)) { const resp = linhas.splice(0); if (esperando) { const e = esperando; esperando = null; e.ok(resp); } else pendentes.push(resp); }
    }
  };
  const pendentes = [];
  const aoErro = (e) => { falha = e; if (esperando) { const x = esperando; esperando = null; x.falhou(e); } };
  const aoFechar = () => aoErro(new Error('Conexão SMTP encerrada pelo servidor'));
  const aoTempo = () => { aoErro(new Error('Tempo esgotado na conexão SMTP')); socket.destroy(); };
  const ligar = (s) => { s.on('data', aoDados); s.on('error', aoErro); s.on('close', aoFechar); s.setTimeout(timeoutMs, aoTempo); };
  const desligar = (s) => { s.off('data', aoDados); s.off('error', aoErro); s.off('close', aoFechar); s.setTimeout(0); s.off('timeout', aoTempo); };
  ligar(socket);
  const ler = () => new Promise((ok, falhou) => {
    if (pendentes.length) return ok(pendentes.shift());
    if (falha) return falhou(falha);
    esperando = { ok, falhou };
  });
  const esperar = async (codigos, cmdTexto) => {
    const resp = await ler();
    const cod = Number(resp[resp.length - 1].slice(0, 3));
    if (!codigos.includes(cod)) {
      const msg = resp.map((l) => l.slice(4)).join(' ').trim();
      const e = erro(`SMTP recusou ${cmdTexto}: ${cod} ${msg}`.slice(0, 300), 502);
      e.codigoSmtp = cod; throw e;
    }
    return resp;
  };
  return {
    get socket() { return socket; },
    enviar: (texto) => socket.write(texto + '\r\n'),
    esperar,
    desligar() { desligar(socket); },
    trocarSocket(novo) { socket = novo; ligar(novo); },
  };
}

function conectar(host, porta, ssl, timeoutMs) {
  return new Promise((ok, falhou) => {
    const s = ssl ? tls.connect({ host, port: porta, servername: host }) : net.connect({ host, port: porta });
    const t = setTimeout(() => { s.destroy(); falhou(erro(`Não foi possível conectar a ${host}:${porta} (tempo esgotado)`, 502)); }, timeoutMs);
    s.once(ssl ? 'secureConnect' : 'connect', () => { clearTimeout(t); ok(s); });
    s.once('error', (e) => { clearTimeout(t); falhou(erro(`Não foi possível conectar a ${host}:${porta}: ${e.message}`, 502)); });
  });
}

function montarMensagem({ de, deNome, para, assunto, texto, html }) {
  const fronteira = 'b_' + randomBytes(12).toString('hex');
  const dominio = de.split('@')[1] || 'localhost';
  const cab = [
    `From: ${deNome ? `${cabecalhoUtf8(limparCabecalho(deNome))} ` : ''}<${de}>`,
    `To: <${para}>`,
    `Subject: ${cabecalhoUtf8(limparCabecalho(assunto))}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${randomBytes(16).toString('hex')}@${dominio}>`,
    'MIME-Version: 1.0',
  ];
  if (!html) return [...cab, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', quebrar(b64(texto))].join('\r\n');
  return [...cab, `Content-Type: multipart/alternative; boundary="${fronteira}"`, '',
    `--${fronteira}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', quebrar(b64(texto || '')),
    `--${fronteira}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', quebrar(b64(html)),
    `--${fronteira}--`, ''].join('\r\n');
}

/** Envia um e-mail com a configuração salva (ou a informada, para teste). */
export async function enviarEmail({ para, assunto, texto, html }, cfgTeste = null) {
  const c = cfgTeste || lerConfig();
  if (!c.host || !c.usuario || !c.senha || !c.remetenteEmail) throw erro('SMTP não configurado (Licenciador → E-mail / SMTP)', 503);
  if (!emailValido(para)) throw erro('E-mail de destino inválido');
  let senha;
  try { senha = decifrar(c.senha); } catch { throw erro('A chave SMTP não pode ser lida nesta instalação. Informe a chave novamente no licenciador.', 503); }
  const timeout = 20000;
  const sock = await conectar(c.host, c.porta, c.seguranca === 'ssl', timeout);
  const s = conversa(sock, timeout);
  const nomeLocal = 'retirada-escolar.local';
  try {
    await s.esperar([220], 'a conexão');
    s.enviar(`EHLO ${nomeLocal}`);
    let ehlo = await s.esperar([250], 'EHLO');
    if (c.seguranca === 'starttls') {
      if (!ehlo.some((l) => /STARTTLS/i.test(l))) throw erro('O servidor não oferece STARTTLS nesta porta. Use 587 (STARTTLS) ou 465 (SSL).', 502);
      s.enviar('STARTTLS');
      await s.esperar([220], 'STARTTLS');
      s.desligar(); // o TLS assume o socket; a conversa passa a usar o socket seguro
      const seguro = await new Promise((ok, falhou) => {
        const t = tls.connect({ socket: s.socket, servername: c.host }, () => ok(t));
        t.once('error', (e) => falhou(erro('Falha no TLS: ' + e.message, 502)));
      });
      s.trocarSocket(seguro);
      s.enviar(`EHLO ${nomeLocal}`);
      ehlo = await s.esperar([250], 'EHLO');
    }
    const auth = ehlo.find((l) => /AUTH/i.test(l)) || '';
    try {
      if (/PLAIN/i.test(auth) || !/LOGIN/i.test(auth)) {
        s.enviar(`AUTH PLAIN ${Buffer.from(`\0${c.usuario}\0${senha}`, 'utf8').toString('base64')}`);
        await s.esperar([235], 'a autenticação');
      } else {
        s.enviar('AUTH LOGIN'); await s.esperar([334], 'AUTH LOGIN');
        s.enviar(b64(c.usuario)); await s.esperar([334], 'o usuário');
        s.enviar(b64(senha)); await s.esperar([235], 'a autenticação');
      }
    } catch (e) {
      if (e.codigoSmtp === 535) throw erro('Usuário ou chave SMTP incorretos (Brevo: use o "Login" e uma chave SMTP de Configurações → SMTP & API).', 502);
      throw e;
    }
    s.enviar(`MAIL FROM:<${c.remetenteEmail}>`); await s.esperar([250], 'o remetente');
    s.enviar(`RCPT TO:<${para}>`); await s.esperar([250, 251], 'o destinatário');
    s.enviar('DATA'); await s.esperar([354], 'DATA');
    const msg = montarMensagem({ de: c.remetenteEmail, deNome: c.remetenteNome, para, assunto, texto, html })
      .split('\r\n').map((l) => (l.startsWith('.') ? '.' + l : l)).join('\r\n');
    s.enviar(msg + '\r\n.');
    await s.esperar([250], 'a mensagem');
    s.enviar('QUIT');
  } finally {
    setTimeout(() => s.socket.destroy(), 200);
  }
  return { ok: true };
}
