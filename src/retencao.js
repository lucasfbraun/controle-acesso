// Política de retenção de dados pessoais (LGPD — Lei 13.709/2018).
// A lei não fixa prazos: exige guardar apenas o necessário para a finalidade (art. 6º, III — necessidade)
// e eliminar ao fim do tratamento (arts. 15 e 16). Aqui a finalidade do histórico é a segurança e a
// auditoria das retiradas; por padrão os registros são mantidos por 12 meses e as fotos de eventos por 30 dias.
// A escola pode ajustar os prazos (Admin → Backup → Retenção de dados).
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { db, getEstado, setEstado } from './db.js';
import { DIR_DADOS, DIR_EVENTOS, lerJsonSeguro } from './config.js';

const ARQ = join(DIR_DADOS, 'retencao.json');
const PADRAO = { mesesHistorico: 12, diasFotosEventos: 30 };
const erro = (msg) => Object.assign(new Error(msg), { status: 400 });

/** Data limite (AAAA-MM-DD): registros anteriores a ela são eliminados. */
function dataLimite(meses) {
  const d = new Date(); d.setMonth(d.getMonth() - meses);
  return d.toLocaleDateString('sv-SE');
}

export function obterRetencao() {
  const c = { ...PADRAO, ...lerJsonSeguro(ARQ) };
  return {
    ...c,
    limiteHistorico: dataLimite(c.mesesHistorico),
    ultimaExecucao: getEstado('retencao_ultima'),
    ultimoResultado: JSON.parse(getEstado('retencao_resultado', 'null')),
    texto: textoPolitica(c),
  };
}

export function textoPolitica(c = obterRetencao()) {
  const limite = dataLimite(c.mesesHistorico).split('-').reverse().join('/');
  return `Política de retenção (LGPD): acessos, retiradas e recados são mantidos por ${c.mesesHistorico} ${c.mesesHistorico === 1 ? 'mês' : 'meses'} `
    + `e eliminados automaticamente depois disso (registros anteriores a ${limite} já não constam). `
    + `Fotos registradas pelos leitores são mantidas por ${c.diasFotosEventos} dias.`;
}

export function salvarRetencao({ mesesHistorico, diasFotosEventos }) {
  const c = { ...PADRAO, ...lerJsonSeguro(ARQ) };
  if (mesesHistorico !== undefined) {
    const n = Number(mesesHistorico);
    if (!Number.isInteger(n) || n < 1 || n > 60) throw erro('Histórico: de 1 a 60 meses');
    c.mesesHistorico = n;
  }
  if (diasFotosEventos !== undefined) {
    const n = Number(diasFotosEventos);
    if (!Number.isInteger(n) || n < 1 || n > 365) throw erro('Fotos de eventos: de 1 a 365 dias');
    c.diasFotosEventos = n;
  }
  writeFileSync(ARQ, JSON.stringify(c, null, 2));
  aplicarRetencao();
  return obterRetencao();
}

/** Elimina o que passou do prazo. Executada ao iniciar e a cada 6 horas. */
export function aplicarRetencao() {
  const c = obterRetencao();
  const limite = c.limiteHistorico;
  const limiteUtc = Math.floor(new Date(limite + 'T00:00:00').getTime() / 1000);
  const r = { eventos: 0, retiradas: 0, recados: 0, fotos: 0 };

  r.eventos = Number(db.prepare('DELETE FROM eventos WHERE utc < ?').run(limiteUtc).changes);
  r.retiradas = Number(db.prepare('DELETE FROM fila_retirada WHERE date(chegada) < ?').run(limite).changes);
  // Recados seguem o prazo do histórico; item ainda não devolvido é mantido até a baixa.
  r.recados = Number(db.prepare("DELETE FROM recados WHERE date(criado_em) < ? AND NOT (tipo = 'item' AND status = 'aberto')").run(limite).changes);
  // Pessoa excluída guardada só para o histórico: sai de vez quando não resta histórico dela
  db.prepare(`DELETE FROM responsaveis WHERE sync_status = 'excluido' AND NOT EXISTS (SELECT 1 FROM fila_retirada f WHERE f.responsavel_id = responsaveis.id)
              AND NOT EXISTS (SELECT 1 FROM eventos e WHERE e.responsavel_id = responsaveis.id)`).run();

  // Fotos de eventos (imagens capturadas pelo leitor)
  const limiteFotos = Date.now() - c.diasFotosEventos * 86400_000;
  if (existsSync(DIR_EVENTOS)) {
    for (const f of readdirSync(DIR_EVENTOS)) {
      try {
        const caminho = join(DIR_EVENTOS, f);
        if (statSync(caminho).mtimeMs < limiteFotos) { unlinkSync(caminho); r.fotos++; db.prepare('UPDATE eventos SET foto_evento = NULL WHERE foto_evento = ?').run(f); }
      } catch {}
    }
  }
  setEstado('retencao_ultima', new Date().toISOString());
  setEstado('retencao_resultado', JSON.stringify(r));
  if (r.eventos || r.retiradas || r.recados || r.fotos) console.log(`[retenção] eliminados: ${r.eventos} acesso(s), ${r.retiradas} retirada(s), ${r.recados} recado(s), ${r.fotos} foto(s) (limite ${limite})`);
  return r;
}

export function iniciarRetencao() {
  try { aplicarRetencao(); } catch (e) { console.warn('[retenção]', e.message); }
  setInterval(() => { try { aplicarRetencao(); } catch (e) { console.warn('[retenção]', e.message); } }, 6 * 3600_000);
}
