// Regras de horário: tolerância (adiantado / no horário / atrasado) e separação das batidas do funcionário.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const TMP = mkdtempSync(join(tmpdir(), 'retirada-horarios-'));
process.env.DIR_DADOS = join(TMP, 'dados');
process.env.CONFIG = join(TMP, 'config.json');
const { classificar, separarBatidas, salvarHorarios, obterHorarios } = await import('../src/horarios.js');
after(() => { try { rmSync(TMP, { recursive: true, force: true }); } catch {} });

test('tolerância: 07:30 com 10 min → antes de 07:20 adiantado, 07:20–07:40 no horário, depois atrasado', () => {
  const dif = (hhmm) => (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))) - (7 * 60 + 30);
  assert.equal(classificar(dif('07:19'), 10), 'adiantado');
  assert.equal(classificar(dif('07:20'), 10), 'no_horario');
  assert.equal(classificar(dif('07:30'), 10), 'no_horario');
  assert.equal(classificar(dif('07:40'), 10), 'no_horario');
  assert.equal(classificar(dif('07:41'), 10), 'atrasado');
  assert.equal(classificar(null, 10), null, 'sem horário previsto');
  assert.equal(classificar(-1, 0), 'adiantado', 'tolerância zero');
});

test('batidas do funcionário: o meio da jornada separa entrada, intervalo e saída', () => {
  assert.deepEqual(separarBatidas(['16:30', '07:25', '12:00'], '07:00', '17:00'), { entrada: '07:25', saida: '16:30', intervalo: ['12:00'] });
  assert.deepEqual(separarBatidas(['07:58', '12:01', '13:02', '17:04'], '08:00', '17:00'), { entrada: '07:58', saida: '17:04', intervalo: ['12:01', '13:02'] });
  assert.deepEqual(separarBatidas(['17:05'], '08:00', '17:00'), { entrada: null, saida: '17:05', intervalo: [] }, 'uma batida à tarde é saída');
  assert.deepEqual(separarBatidas(['07:55'], '08:00', '17:00'), { entrada: '07:55', saida: null, intervalo: [] }, 'uma batida de manhã é entrada');
  assert.deepEqual(separarBatidas(['08:00', '08:00'], '08:00', '17:00'), { entrada: '08:00', saida: null, intervalo: [] }, 'batida repetida conta uma vez');
  assert.deepEqual(separarBatidas(['09:00', '15:00', '11:00'], null, null), { entrada: '09:00', saida: '15:00', intervalo: ['11:00'] }, 'sem jornada: 1ª e última');
  assert.deepEqual(separarBatidas(['09:00'], null, null), { entrada: '09:00', saida: null, intervalo: [] });
  assert.deepEqual(separarBatidas([], '08:00', '17:00'), { entrada: null, saida: null, intervalo: [] });
});

test('tolerâncias de entrada e saída separadas, com migração da tolerância única', () => {
  assert.deepEqual([obterHorarios().toleranciaEntradaMin, obterHorarios().toleranciaSaidaMin], [10, 10], 'padrão');
  salvarHorarios({ toleranciaMin: 7 });
  assert.deepEqual([obterHorarios().toleranciaEntradaMin, obterHorarios().toleranciaSaidaMin], [7, 7], 'valor antigo vale para as duas');
  salvarHorarios({ toleranciaEntradaMin: 5, toleranciaSaidaMin: 15 });
  assert.deepEqual([obterHorarios().toleranciaEntradaMin, obterHorarios().toleranciaSaidaMin], [5, 15]);
  assert.throws(() => salvarHorarios({ toleranciaSaidaMin: 121 }), /Tolerância de saída/);
  assert.throws(() => salvarHorarios({ toleranciaEntradaMin: -1 }), /Tolerância de entrada/);
});
