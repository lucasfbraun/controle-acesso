// Mantém os responsáveis cadastrados em cada leitor facial e lê os acessos gravados neles.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { db, getEstado, setEstado } from './db.js';
import { DIR_FOTOS } from './config.js';
import { processarAcesso, deRegistro } from './eventos.js';

// Situação de cada responsável em cada dispositivo.
db.exec(`
  CREATE TABLE IF NOT EXISTS responsavel_dispositivo (
    responsavel_id INTEGER NOT NULL,
    dispositivo_id INTEGER NOT NULL,
    status         TEXT NOT NULL,      -- ok | erro | removido
    erro           TEXT,
    em             TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    PRIMARY KEY (responsavel_id, dispositivo_id)
  );
`);

/** Dispositivos ativos com licença válida. */
export function idsDispositivosAtivos() {
  return db.prepare(`SELECT d.id FROM dispositivos d JOIN licencas l ON l.dispositivo_id = d.id
                      WHERE d.ativo = 1 AND l.vencimento >= date('now','localtime')`).all().map((r) => r.id);
}

/**
 * Exclusão definitiva de um responsável/funcionário. O registro fica guardado só com o nome (e parentesco/cargo) para o
 * histórico de retiradas e acessos continuar mostrando quem foi; sai de todas as listas, dos vínculos e dos leitores, e
 * documento, telefone e foto são apagados. Some de vez quando a retenção apaga o histórico dele.
 */
export function arquivarPessoa(rid) {
  db.prepare('DELETE FROM responsavel_dispositivo WHERE responsavel_id = ?').run(rid);
  db.prepare('DELETE FROM responsavel_aluno WHERE responsavel_id = ?').run(rid);
  db.prepare(`UPDATE responsaveis SET sync_status = 'excluido', sync_erro = NULL, sync_em = datetime('now','localtime'), foto = NULL,
              documento = NULL, telefone = NULL, ativo = 0 WHERE id = ?`).run(rid);
}

/** Recalcula a situação geral do responsável (coluna "Leitor" no admin) a partir de cada dispositivo. */
export function atualizarAgregado(rid) {
  const r = db.prepare('SELECT sync_status, foto FROM responsaveis WHERE id = ?').get(rid);
  if (!r || r.sync_status === 'excluido') return;
  const ativos = idsDispositivosAtivos();
  const linhas = db.prepare(`SELECT rd.*, d.nome FROM responsavel_dispositivo rd LEFT JOIN dispositivos d ON d.id = rd.dispositivo_id
                              WHERE rd.responsavel_id = ?`).all(rid);
  const de = (id) => linhas.find((l) => l.dispositivo_id === id);

  if (r.sync_status === 'remover') {
    if (ativos.every((id) => de(id)?.status === 'removido')) {
      arquivarPessoa(rid);
    }
    return;
  }
  // Sem foto do rosto a pessoa não vai ao leitor (não seria reconhecida); é enviada quando a foto for cadastrada.
  if (!r.foto) {
    db.prepare("UPDATE responsaveis SET sync_status = 'sem_foto', sync_erro = NULL, sync_em = datetime('now','localtime') WHERE id = ?").run(rid);
    return;
  }
  let status = 'pendente', erro = ativos.length ? null : 'Nenhum dispositivo ativo';
  const comErro = ativos.map(de).filter((l) => l?.status === 'erro');
  if (comErro.length) { status = 'erro'; erro = comErro.map((l) => `${l.nome}: ${l.erro}`).join(' | '); }
  else if (ativos.length && ativos.every((id) => de(id)?.status === 'ok')) status = 'ok';
  db.prepare("UPDATE responsaveis SET sync_status = ?, sync_erro = ?, sync_em = datetime('now','localtime') WHERE id = ?").run(status, erro, rid);
}

/** Após editar um responsável: todos os dispositivos precisam receber de novo. */
export function marcarParaResincronizar(rid) {
  db.prepare('DELETE FROM responsavel_dispositivo WHERE responsavel_id = ?').run(rid);
  db.prepare("UPDATE responsaveis SET sync_status = CASE WHEN sync_status = 'remover' THEN 'remover' ELSE 'pendente' END WHERE id = ?").run(rid);
  atualizarAgregado(rid);
}

/** Envia (ou remove) um responsável em um dispositivo. */
export async function sincronizarResponsavel(leitor, dispositivoId, rid) {
  const r = db.prepare('SELECT * FROM responsaveis WHERE id = ?').get(rid);
  if (!r || r.sync_status === 'excluido') return;
  const marcar = (status, erro = null) => db.prepare(`
      INSERT INTO responsavel_dispositivo (responsavel_id, dispositivo_id, status, erro, em) VALUES (?, ?, ?, ?, datetime('now','localtime'))
      ON CONFLICT(responsavel_id, dispositivo_id) DO UPDATE SET status = excluded.status, erro = excluded.erro, em = excluded.em`)
    .run(rid, dispositivoId, status, erro);
  // Acesso por dispositivo: NULL = todos; senão, lista de ids permitidos.
  const permitidos = r.dispositivos ? JSON.parse(r.dispositivos) : null;
  const temAcesso = !permitidos || permitidos.includes(dispositivoId);
  try {
    if (!r.foto && r.sync_status !== 'remover') return; // sem foto: não envia ao leitor
    if (r.sync_status === 'remover' || !temAcesso) {
      await leitor.removerUsuario(rid);
      marcar(r.sync_status === 'remover' ? 'removido' : 'ok'); // sem acesso: estado desejado é "ausente"
      return;
    }
    // Inativo: continua no leitor com validade vencida (o leitor nega e registra a tentativa).
    await leitor.salvarUsuario({ userId: rid, nome: r.nome, inativo: !r.ativo });
    if (r.foto && existsSync(join(DIR_FOTOS, r.foto))) {
      await leitor.salvarFace(rid, readFileSync(join(DIR_FOTOS, r.foto)).toString('base64'));
    }
    marcar('ok');
  } catch (e) {
    marcar('erro', e.message);
    throw e;
  } finally {
    atualizarAgregado(rid);
  }
}

const rodando = new Set();
/** Envia ao dispositivo tudo que ele ainda não tem (ou precisa remover). */
export async function sincronizarPendentes(leitor, dispositivoId) {
  if (rodando.has(dispositivoId)) return;
  rodando.add(dispositivoId);
  try {
    const ids = db.prepare(`
      SELECT r.id FROM responsaveis r
       WHERE (r.sync_status = 'remover' AND NOT EXISTS (SELECT 1 FROM responsavel_dispositivo rd WHERE rd.responsavel_id = r.id AND rd.dispositivo_id = ? AND rd.status = 'removido'))
          OR (r.sync_status <> 'remover' AND r.foto IS NOT NULL AND NOT EXISTS (SELECT 1 FROM responsavel_dispositivo rd WHERE rd.responsavel_id = r.id AND rd.dispositivo_id = ? AND rd.status = 'ok'))`)
      .all(dispositivoId, dispositivoId);
    for (const { id } of ids) {
      try { await sincronizarResponsavel(leitor, dispositivoId, id); } catch { /* fica para a próxima rodada */ }
    }
  } finally {
    rodando.delete(dispositivoId);
  }
}

/** Recalcula a situação de todos (ex.: dispositivo adicionado, removido ou com licença vencida). */
export function atualizarTodosAgregados() {
  for (const { id } of db.prepare('SELECT id FROM responsaveis').all()) atualizarAgregado(id);
}

/**
 * Lê os acessos gravados no dispositivo (recordFinder) desde o último já processado.
 * Fonte principal de eventos (~1,5s); também cobre períodos com servidor desligado ou rede fora.
 */
const consultando = new Set();
export async function recuperarEventos(leitor, dispositivoId) {
  if (consultando.has(dispositivoId)) return null; // consulta anterior ainda em andamento (não indica conexão)
  consultando.add(dispositivoId);
  try {
    const chave = `ultimo_utc:${dispositivoId}`;
    const agora = Math.floor(Date.now() / 1000);
    const desde = Number(getEstado(chave, agora - 3600 * 12));
    const registros = await leitor.buscarAcessos(desde, agora + 3600);
    let novos = 0, maior = desde;
    for (const rec of registros) {
      const ev = deRegistro(rec);
      if (!ev.utc) continue;
      if (processarAcesso({ ...ev, dispositivoId }).novo) novos++;
      maior = Math.max(maior, ev.utc);
    }
    setEstado(chave, maior);
    return { encontrados: registros.length, novos };
  } finally {
    consultando.delete(dispositivoId);
  }
}
