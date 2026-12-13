// Versão do sistema: o package.json precisa ter novidades registradas e a lista fica da mais nova para a mais antiga.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOVIDADES, compararVersoes } from '../src/novidades.js';

const versao = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

test('versão do package.json é semântica e tem novidades registradas (é a mais nova)', () => {
  assert.match(versao, /^\d+\.\d+\.\d+$/);
  assert.equal(NOVIDADES[0].versao, versao, 'a primeira entrada de src/novidades.js deve ser a versão do package.json');
  for (const n of NOVIDADES) {
    assert.match(n.versao, /^\d+\.\d+\.\d+$/);
    assert.match(n.data, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(Array.isArray(n.itens) && n.itens.length, `novidades da ${n.versao}`);
  }
  for (let i = 1; i < NOVIDADES.length; i++) assert.ok(compararVersoes(NOVIDADES[i - 1].versao, NOVIDADES[i].versao) > 0, 'ordem: mais nova primeiro, sem repetir');
});

test('compararVersoes', () => {
  assert.ok(compararVersoes('1.10.0', '1.9.9') > 0);
  assert.ok(compararVersoes('1.1.0', '1.1.1') < 0);
  assert.equal(compararVersoes('2.0.0', '2.0.0'), 0);
});
