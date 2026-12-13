// Atualização do sistema por pacote assinado (.sipre), enviado em Admin → Diagnóstico.
//
// O servidor (usuário sem privilégios) só CONFERE a assinatura e deixa o pacote em data/atualizacao/pendente.sipre.
// No Linux, a unidade systemd sipre-atualizar.path (root) percebe o arquivo e roda tools/aplicar-atualizacao.js,
// que confere de novo com a chave pública de /etc/sipre (fora do alcance do serviço), troca o programa, reinicia
// e, se o servidor não voltar, restaura a versão anterior. data/ e config.json nunca são tocados.
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { platform } from 'node:os';
import { config, DIR_DADOS, RAIZ } from './config.js';
import { conferirPacote, lerBuild } from './atualizacao-formato.js';
import { NOVIDADES } from './novidades.js';

const DIR = join(DIR_DADOS, 'atualizacao');
const ARQ_PENDENTE = join(DIR, 'pendente.sipre');
const ARQ_ESTADO = join(DIR, 'estado.json');
const UNIDADE = '/etc/systemd/system/sipre-atualizar.path';
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });

export function buildAtual() {
  const b = existsSync(join(RAIZ, 'BUILD')) ? lerBuild(readFileSync(join(RAIZ, 'BUILD'), 'utf8')) : { versao: null, build: null };
  if (!b.versao) b.versao = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;
  return b;
}
const aplicacaoAutomatica = () => platform() === 'linux' && existsSync(UNIDADE);
const lerEstado = () => { try { return JSON.parse(readFileSync(ARQ_ESTADO, 'utf8')); } catch { return null; } };

export function estadoAtualizacao() {
  return { ...buildAtual(), automatica: aplicacaoAutomatica(), pendente: existsSync(ARQ_PENDENTE), ultima: lerEstado(), novidades: NOVIDADES };
}

/** Confere o pacote e o deixa pronto para o aplicador. */
export function receberAtualizacao(buf) {
  const p = conferirPacote(buf, config.licenca?.chavePublica);
  const atual = buildAtual();
  if (atual.build && p.build <= atual.build) throw erro(`Este pacote (${p.versao}, ${p.build}) não é mais novo que o instalado (${atual.versao}, ${atual.build})`);
  if (!aplicacaoAutomatica()) throw erro(platform() === 'win32'
    ? 'No Windows o pacote .sipre não é aplicado: atualize rodando o instalador SIPRE-Instalador (.exe) mais recente, que mantém cadastros, fotos e histórico. Pacote conferido: assinatura válida.'
    : 'Esta instalação não aplica atualizações automaticamente (disponível no Linux, instalado pelo instalar.sh). Pacote conferido: assinatura válida.', 409);
  if (existsSync(ARQ_PENDENTE)) throw erro('Já há uma atualização sendo aplicada. Aguarde alguns minutos.', 409);
  mkdirSync(DIR, { recursive: true });
  writeFileSync(ARQ_ESTADO, JSON.stringify({ situacao: 'pendente', versao: p.versao, build: p.build, de: atual, recebidoEm: new Date().toISOString() }, null, 2));
  const tmp = ARQ_PENDENTE + '.tmp';
  writeFileSync(tmp, buf);
  renameSync(tmp, ARQ_PENDENTE); // só aparece completo: dispara o aplicador
  console.log(`[atualização] pacote ${p.versao} (${p.build}) recebido e conferido; aplicando...`);
  return { versao: p.versao, build: p.build };
}
