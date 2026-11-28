// Mantém os responsáveis cadastrados no leitor facial e recupera eventos perdidos.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { db, getEstado, setEstado } from './db.js';
import { DIR_FOTOS } from './config.js';
import { processarAcesso, deRegistro } from './eventos.js';

let rodando = false;

/** Envia (ou remove) um responsável no leitor. Atualiza sync_status no banco. */
export async function sincronizarResponsavel(leitor, id) {
  const r = db.prepare('SELECT * FROM responsaveis WHERE id = ?').get(id);
  if (!r) return;
  const marcar = (status, erro = null) =>
    db.prepare("UPDATE responsaveis SET sync_status = ?, sync_erro = ?, sync_em = datetime('now','localtime') WHERE id = ?")
      .run(status, erro, id);

  try {
    if (r.sync_status === 'remover' || !r.ativo) {
      await leitor.removerUsuario(id);
      if (r.sync_status === 'remover') db.prepare('DELETE FROM responsaveis WHERE id = ?').run(id);
      else marcar('ok');
      return;
    }
    await leitor.salvarUsuario({ userId: id, nome: r.nome });
    if (r.foto && existsSync(join(DIR_FOTOS, r.foto))) {
      await leitor.salvarFace(id, readFileSync(join(DIR_FOTOS, r.foto)).toString('base64'));
    }
    marcar('ok');
  } catch (e) {
    marcar(r.sync_status === 'remover' ? 'remover' : 'erro', e.message);
    throw e;
  }
}

/** Reenvia tudo que está pendente/erro. Chamado periodicamente e quando o leitor reconecta. */
export async function sincronizarPendentes(leitor) {
  if (rodando) return;
  rodando = true;
  try {
    const ids = db.prepare("SELECT id FROM responsaveis WHERE sync_status IN ('pendente','erro','remover')").all();
    for (const { id } of ids) {
      try { await sincronizarResponsavel(leitor, id); } catch { /* fica para a próxima rodada */ }
    }
  } finally {
    rodando = false;
  }
}

/**
 * Lê os acessos gravados no leitor (recordFinder) desde o último já processado.
 * É a fonte principal de eventos: chamada a cada ~1,5s e também cobre períodos
 * em que o servidor ficou desligado ou a rede caiu.
 */
let consultando = false;
export async function recuperarEventos(leitor) {
  if (consultando) return { encontrados: 0, novos: 0 };
  consultando = true;
  try { return await _recuperar(leitor); } finally { consultando = false; }
}

async function _recuperar(leitor) {
  const agora = Math.floor(Date.now() / 1000);
  const desde = Number(getEstado('ultimo_utc_recuperado', agora - 3600 * 12));
  const registros = await leitor.buscarAcessos(desde, agora + 3600);
  let novos = 0;
  let maior = desde;
  for (const rec of registros) {
    const ev = deRegistro(rec);
    if (!ev.utc) continue;
    if (processarAcesso(ev).novo) novos++;
    maior = Math.max(maior, ev.utc);
  }
  setEstado('ultimo_utc_recuperado', maior);
  return { encontrados: registros.length, novos };
}
