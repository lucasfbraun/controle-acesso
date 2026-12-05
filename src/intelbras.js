// Cliente da API CGI da linha de faciais Intelbras (testado com SS 3531 MF Lite, fw 3.002 build 2025-06-18).
// Eventos são lidos pelos registros (recordFinder): este firmware não envia reconhecimentos pelo stream attach.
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

/** Mensagem amigável para falhas de cadastro de face (códigos observados no SS 3531 MF Lite). */
export function traduzirErroFace(msg) {
  const codigo = /FailCodes":\[(\d+)/.exec(msg)?.[1];
  // Conferido com "Parâmetros Retornados em Requisições" e "Cadastro de foto duplicado" (docs/intelbras),
  // alinhando código ↔ identificador (ex.: faceInfoManagerErrorPhotoFormat = 288686086).
  const conhecidos = {
    286064900: 'os dados da foto são inválidos',
    286064922: 'não foi possível extrair as características do rosto',
    286064923: 'a imagem excede o tamanho permitido',
    286064924: 'limite de fotos do leitor atingido',
    286064925: 'a pessoa não existe no leitor',
    286064926: 'este rosto já está cadastrado no leitor (foto duplicada — possivelmente de outra pessoa)',
    286064927: 'formato de imagem inválido (use JPEG)',
    288686081: 'a imagem excede o tamanho permitido',
    288686082: 'a pessoa não existe no leitor',
    288686083: 'não foi possível extrair as características do rosto',
    288686084: 'esta foto já está cadastrada',
    288686085: 'limite de fotos do leitor atingido',
    288686086: 'formato de imagem inválido (use JPEG)',
    288686087: 'nenhum rosto foi detectado na foto',
    288686088: 'há mais de um rosto na foto',
    288686089: 'não foi possível abrir a imagem',
    288686090: 'qualidade da foto muito baixa',
    288686091: 'foto não recomendada (baixa confiabilidade do reconhecimento)',
    288686092: 'este rosto já está cadastrado para outra pessoa',
    288686093: 'o rosto não está de frente ou está fora de proporção (ângulo excessivo, muito perto ou muito longe)',
    288686094: 'o rosto está muito perto ou muito longe (deve ocupar entre 1/3 e 2/3 da foto)',
    288686095: 'a foto está clara demais (rosto superexposto)',
    288686096: 'a foto está escura demais (rosto subexposto)',
    288686097: 'iluminação desigual no rosto (metade clara, metade escura)',
    288686098: 'baixa confiança na detecção do rosto',
    288686099: 'rosto mal alinhado na foto',
    288686100: 'o rosto está parcialmente coberto',
    288686101: 'o rosto está pequeno demais (olhos muito próximos na imagem)',
    288686103: 'rosto detectado, mas não foi possível extrair as características',
    288686104: 'rosto recusado por atributos (máscara, óculos, boné/chapéu)',
    288686105: 'a foto do rosto está incompleta',
  };
  const motivo = conhecidos[codigo] || `o leitor recusou a foto${codigo ? ` (código ${codigo})` : ''}`;
  return `Foto não aceita: ${motivo}. Use foto 3x4 nítida, rosto de frente ocupando cerca de metade da imagem, fundo neutro, sem óculos/boné.`;
}

export class LeitorIntelbras {
  constructor({ ip, porta = 80, usuario, senha }) {
    this.base = `http://${ip}${porta && porta !== 80 ? ':' + porta : ''}/cgi-bin/`;
    this.cred = { usuario, senha };
  }

  async req(caminho, { method = 'GET', json, timeoutMs = 15000 } = {}) {
    const opts = { ...this.cred, method, timeoutMs };
    if (json !== undefined) {
      opts.body = JSON.stringify(json);
      opts.headers = { 'Content-Type': 'application/json' };
    }
    const r = await digestFetch(this.base + caminho, opts);
    const texto = await r.text();
    if (r.status === 401) throw Object.assign(new Error('Usuário/senha do leitor inválidos'), { status: 502 });
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status} em ${caminho.split('?')[0]}: ${texto.trim().slice(0, 200)}`), { status: 502 });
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

  /** Reinicia o dispositivo (fica fora do ar por 1–2 minutos). */
  async reiniciar() {
    const t = (await this.req('magicBox.cgi?action=reboot')).trim();
    if (!/^OK/i.test(t)) throw Object.assign(new Error(`O dispositivo não confirmou a reinicialização: ${t.slice(0, 120)}`), { status: 502 });
    return { ok: true };
  }

  /**
   * Reset de fábrica (doc "Reset de Fábrica"): magicBox.cgi?action=resetSystemEx.
   * manterUsuarios=false → type=0 (limpa TODOS os dados); true → type=1 (mantém usuários e faces).
   */
  async resetFabrica(manterUsuarios) {
    const t = (await this.req(`magicBox.cgi?action=resetSystemEx&type=${manterUsuarios ? 1 : 0}`, { timeoutMs: 20000 })).trim();
    if (!/^OK/i.test(t)) throw Object.assign(new Error(`O dispositivo não confirmou o reset: ${t.slice(0, 120)}`), { status: 502 });
    return { ok: true };
  }

  /** Quantidade de registros de uma tabela do leitor (recordFinder getQuerySize) ou null se não suportado. */
  async contar(nome) {
    try { const n = Number(parseChaveValor(await this.req(`recordFinder.cgi?action=getQuerySize&name=${nome}`)).count); return Number.isFinite(n) ? n : null; }
    catch { return null; }
  }

  /** Foto do momento da câmera do leitor (doc "Obter Captura de Imagem"): JPEG. */
  async capturarImagem() {
    const r = await digestFetch(this.base + 'snapshot.cgi', { ...this.cred, timeoutMs: 10000 });
    const buf = Buffer.from(await r.arrayBuffer());
    if (r.status === 401) throw Object.assign(new Error('Usuário/senha do leitor inválidos'), { status: 502 });
    if (!r.ok || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) throw Object.assign(new Error(`O leitor não retornou imagem (HTTP ${r.status})`), { status: 502 });
    return buf;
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
}
