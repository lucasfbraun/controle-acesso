// Cliente da API CGI da linha de faciais Intelbras (testado com SS 3531 MF Lite, fw 3.002 build 2025-06-18).
import { EventEmitter } from 'node:events';
import { digestFetch } from './digest.js';

const pad = (n) => String(n).padStart(2, '0');
export function formatarDataHora(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Converte respostas "chave=valor" (uma por linha) em objeto. */
export function parseChaveValor(texto) {
  const out = {};
  for (const linha of texto.split(/\r?\n/)) {
    const i = linha.indexOf('=');
    if (i > 0) out[linha.slice(0, i).trim()] = linha.slice(i + 1).trim();
  }
  return out;
}

/** Converte "records[0].Status=1 ..." em lista de objetos. */
export function parseRegistros(texto) {
  const kv = parseChaveValor(texto);
  const lista = [];
  for (const [k, v] of Object.entries(kv)) {
    const m = /^records\[(\d+)\]\.(.+)$/.exec(k);
    if (!m) continue;
    (lista[Number(m[1])] ||= {})[m[2]] = v;
  }
  return lista.filter(Boolean);
}

/**
 * Parser incremental do stream multipart do eventManager.cgi?action=attach.
 * Cada parte: "Code=AccessControl;action=Pulse;index=0;data={...}" ou "Heartbeat".
 */
export class ParserStreamEventos {
  constructor() { this.buffer = ''; }
  alimentar(texto) {
    this.buffer += texto;
    const partes = this.buffer.split('--myboundary');
    this.buffer = partes.pop(); // última pode estar incompleta
    return partes.map(parseParte).filter(Boolean);
  }
}

export function parseParte(parte) {
  const sep = parte.indexOf('\r\n\r\n');
  const corpo = (sep >= 0 ? parte.slice(sep + 4) : parte).trim();
  if (!corpo) return null;
  if (corpo === 'Heartbeat') return { code: 'Heartbeat' };
  const m = /^Code=([^;]+);action=([^;]+);index=(\d+)(?:;data=([\s\S]*))?$/.exec(corpo);
  if (!m) return null;
  let data = {};
  if (m[4]) { try { data = JSON.parse(m[4]); } catch { data = { bruto: m[4] }; } }
  return { code: m[1], action: m[2], index: Number(m[3]), data };
}

/** Mensagem amigável para falhas de cadastro de face (códigos observados no SS 3531 MF Lite). */
export function traduzirErroFace(msg) {
  const codigo = /FailCodes":\[(\d+)/.exec(msg)?.[1];
  // Códigos da tabela "Parâmetros Retornados em Requisições" (docs/intelbras) + observados em campo.
  const conhecidos = {
    286064900: 'imagem inválida ou sem rosto detectável',
    286064921: 'não foi possível extrair as características do rosto',
    286064925: 'esta foto já está cadastrada',
    286064926: 'formato de imagem inválido',
    288686080: 'a imagem excede o tamanho permitido',
    288686082: 'não foi possível extrair as características do rosto',
    288686083: 'esta foto já está cadastrada',
    288686084: 'limite de fotos do leitor atingido',
    288686085: 'formato de imagem inválido',
    288686086: 'nenhum rosto foi detectado na foto',
    288686087: 'há mais de um rosto na foto',
    288686088: 'não foi possível abrir a imagem',
    288686090: 'qualidade da foto abaixo do recomendado',
    288686091: 'este rosto já está cadastrado para outra pessoa',
    288686092: 'o rosto não está de frente (ângulo excessivo)',
    288686093: 'o rosto está muito perto ou muito longe (proporção do rosto na foto fora do limite)',
    288686094: 'a foto está clara demais (superexposta)',
    288686095: 'a foto está escura demais (subexposta)',
    288686096: 'iluminação desigual no rosto',
    288686097: 'baixa confiança na detecção do rosto',
    288686098: 'rosto mal alinhado na foto',
    288686099: 'o rosto está parcialmente coberto (óculos, boné, máscara ou mão)',
    288686104: 'a foto está incompleta',
  };
  const motivo = conhecidos[codigo] || `o leitor recusou a foto${codigo ? ` (código ${codigo})` : ''}`;
  return `Foto não aceita: ${motivo}. Use foto 3x4 nítida, rosto de frente ocupando cerca de metade da imagem, fundo neutro, sem óculos/boné.`;
}

export class LeitorIntelbras extends EventEmitter {
  constructor({ ip, porta = 80, usuario, senha }) {
    super();
    this.base = `http://${ip}${porta && porta !== 80 ? ':' + porta : ''}/cgi-bin/`;
    this.cred = { usuario, senha };
    this.conectado = false;
    this.ultimoContato = null;
    this._parar = false;
  }

  async req(caminho, { method = 'GET', json, timeoutMs = 15000 } = {}) {
    const opts = { ...this.cred, method, timeoutMs };
    if (json !== undefined) {
      opts.body = JSON.stringify(json);
      opts.headers = { 'Content-Type': 'application/json' };
    }
    const r = await digestFetch(this.base + caminho, opts);
    const texto = await r.text();
    if (r.status === 401) throw new Error('Usuário/senha do leitor inválidos');
    if (!r.ok) throw new Error(`HTTP ${r.status} em ${caminho.split('?')[0]}: ${texto.trim().slice(0, 200)}`);
    return texto;
  }

  // ---- Informações / hora ------------------------------------------------
  async info() {
    const [tipo, versao, hora] = await Promise.all([
      this.req('magicBox.cgi?action=getDeviceType'),
      this.req('magicBox.cgi?action=getSoftwareVersion'),
      this.req('global.cgi?action=getCurrentTime'),
    ]);
    return {
      modelo: parseChaveValor(tipo).type,
      firmware: parseChaveValor(versao).version,
      hora: parseChaveValor(hora).result,
    };
  }

  async obterHora() {
    return parseChaveValor(await this.req('global.cgi?action=getCurrentTime')).result;
  }

  async definirHora(d = new Date()) {
    const t = encodeURIComponent(formatarDataHora(d));
    return (await this.req(`global.cgi?action=setCurrentTime&time=${t}`)).trim();
  }

  /** Acerta o relógio do leitor se estiver com diferença maior que `toleranciaSeg`. */
  async sincronizarHora(toleranciaSeg = 30) {
    const atual = await this.obterHora();
    const dif = Math.abs(new Date(atual.replace(' ', 'T')).getTime() - Date.now()) / 1000;
    if (Number.isNaN(dif) || dif > toleranciaSeg) {
      await this.definirHora();
      return { ajustado: true, antes: atual, diferencaSeg: Math.round(dif) };
    }
    return { ajustado: false, diferencaSeg: Math.round(dif) };
  }

  // ---- Usuários e faces --------------------------------------------------
  /** inativo: mantém o usuário e a face no leitor, mas com validade vencida (o leitor nega o acesso). */
  usuarioPayload({ userId, nome, inativo = false }) {
    return {
      UserID: String(userId),
      UserName: nome.slice(0, 32),
      UserType: 0,
      Authority: 2,
      Doors: [0],
      TimeSections: [255],
      ValidFrom: inativo ? '2000-01-01 00:00:00' : '2020-01-01 00:00:00',
      ValidTo: inativo ? '2000-01-02 00:00:00' : '2037-12-31 23:59:59',
    };
  }

  /** Cadastra ou atualiza o usuário (tenta insert, cai para update se já existir). */
  async salvarUsuario(u) {
    const corpo = { UserList: [this.usuarioPayload(u)] };
    try {
      return await this.req('AccessUser.cgi?action=insertMulti', { method: 'POST', json: corpo });
    } catch (e) {
      return await this.req('AccessUser.cgi?action=updateMulti', { method: 'POST', json: corpo });
    }
  }

  /** Cadastra ou atualiza a face (base64 JPEG, máx. 100KB). */
  async salvarFace(userId, base64) {
    const corpo = { FaceList: [{ UserID: String(userId), PhotoData: [base64] }] };
    try {
      return await this.req('AccessFace.cgi?action=insertMulti', { method: 'POST', json: corpo, timeoutMs: 30000 });
    } catch (erroInsert) {
      try {
        // Face já existente: o insert falha e o update substitui.
        return await this.req('AccessFace.cgi?action=updateMulti', { method: 'POST', json: corpo, timeoutMs: 30000 });
      } catch {
        throw new Error(traduzirErroFace(erroInsert.message));
      }
    }
  }

  async removerUsuario(userId) {
    const id = encodeURIComponent(String(userId));
    await this.req(`AccessFace.cgi?action=removeMulti&UserIDList[0]=${id}`).catch(() => {});
    return this.req(`AccessUser.cgi?action=removeMulti&UserIDList[0]=${id}`);
  }

  // ---- Registros (recuperação de eventos perdidos) -----------------------
  async buscarAcessos(inicioUtc, fimUtc, count = 1000) {
    const t = await this.req(
      `recordFinder.cgi?action=find&name=AccessControlCardRec&StartTime=${inicioUtc}&EndTime=${fimUtc}&count=${count}`,
    );
    return parseRegistros(t);
  }

  // ---- Stream de eventos em tempo real -----------------------------------
  /**
   * Mantém conexão eventManager attach aberta, reconectando automaticamente.
   * Emite: 'evento' (obj), 'conectado', 'desconectado' (erro).
   */
  iniciarStream() {
    this._parar = false;
    const loop = async () => {
      let espera = 2000;
      while (!this._parar) {
        try {
          await this._streamUmaVez();
          espera = 2000;
        } catch (e) {
          if (this._parar) break;
          this._marcar(false, e);
        }
        await new Promise((r) => setTimeout(r, espera));
        espera = Math.min(espera * 2, 30000);
      }
    };
    loop();
  }

  pararStream() {
    this._parar = true;
    this._ctrl?.abort();
  }

  _marcar(conectado, erro) {
    if (conectado === this.conectado) return;
    this.conectado = conectado;
    this.emit(conectado ? 'conectado' : 'desconectado', erro);
  }

  async _streamUmaVez() {
    this._ctrl = new AbortController();
    const url = this.base + 'eventManager.cgi?action=attach&codes=%5BAll%5D&heartbeat=5';
    const r = await digestFetch(url, { ...this.cred, signal: this._ctrl.signal, timeoutMs: 0 });
    if (r.status !== 200) throw new Error(`attach retornou HTTP ${r.status}`);

    // Watchdog: heartbeat a cada 5s; sem dados por 20s => conexão morta.
    let vigia;
    const armar = () => {
      clearTimeout(vigia);
      vigia = setTimeout(() => this._ctrl.abort(new Error('Sem heartbeat do leitor')), 20000);
    };
    armar();

    const parser = new ParserStreamEventos();
    const dec = new TextDecoder();
    try {
      for await (const chunk of r.body) {
        armar();
        this.ultimoContato = new Date();
        this._marcar(true);
        for (const ev of parser.alimentar(dec.decode(chunk, { stream: true }))) {
          if (ev.code !== 'Heartbeat') this.emit('evento', ev);
        }
      }
      throw new Error('Stream encerrado pelo leitor');
    } finally {
      clearTimeout(vigia);
    }
  }
}
