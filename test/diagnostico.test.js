// Interpretação da saída TAP usada pela aba Diagnóstico (sem rodar a suíte recursivamente).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// O módulo abre o banco ao ser importado: aponta para uma pasta temporária antes.
const TMP = mkdtempSync(join(tmpdir(), 'retirada-diag-'));
process.env.DIR_DADOS = join(TMP, 'dados');
writeFileSync(join(TMP, 'config.json'), JSON.stringify({ cripto: { chave: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=' } }));
process.env.CONFIG = join(TMP, 'config.json');
const { interpretarTap, coberturaFuncionalidades } = await import('../src/diagnostico.js');

const TAP = `TAP version 13
# Subtest: [F01] login
ok 1 - [F01] login
  ---
  duration_ms: 12.5
  ...
# Subtest: [F02] pai
    # Subtest: [F10] filho que falha
    not ok 1 - [F10] filho que falha
      ---
      duration_ms: 3
      error: |-
        Expected values to be strictly equal:
        2 !== 1
      expected: 1
      actual: 2
      ...
    1..1
not ok 2 - [F02] pai
  ---
  duration_ms: 5
  error: '1 subtest failed'
  ...
ok 3 - [F03] pulado # SKIP sem leitor
ok 4 - texto F13 solto não conta
not ok 5 - [F04] ainda não implementado # TODO depois
1..5
`;

test('[F30] parser TAP: subtestes, erros de várias linhas, SKIP, TODO e IDs só entre colchetes', () => {
  const t = interpretarTap(TAP);
  const por = (nome) => t.find((x) => x.nome.startsWith(nome));
  assert.equal(por('[F01]').ok, true);
  assert.equal(por('[F01]').duracaoMs, 13);
  const filho = por('[F10]');
  assert.equal(filho.ok, false, 'subteste falhando é capturado');
  assert.equal(filho.nivel > 0, true);
  assert.match(filho.erro, /strictly equal/, 'erro de várias linhas preservado');
  assert.match(filho.erro, /expected: 1/);
  assert.equal(por('[F03]').pulado, true);
  assert.deepEqual(por('texto F13').ids, [], 'F13 sem colchetes não conta');
  assert.equal(por('[F04]').ok, true, 'TODO que falha não reprova');
  const cob = Object.fromEntries(coberturaFuncionalidades(t).map((f) => [f.id, f.status]));
  assert.equal(cob.F01, 'passou');
  assert.equal(cob.F10, 'falhou', 'falha no subteste marca a funcionalidade');
  assert.equal(cob.F03, 'pulado', 'SKIP não conta como aprovado');
  assert.equal(cob.F40, 'manual', 'funcionalidade de validação manual');
});
