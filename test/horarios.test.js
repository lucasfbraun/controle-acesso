// Regras de horário: tolerância (adiantado / no horário / atrasado) e separação das batidas do funcionário.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const TMP = mkdtempSync(join(tmpdir(), 'retirada-horarios-'));
process.env.DIR_DADOS = join(TMP, 'dados');
process.env.CONFIG = join(TMP, 'config.json');
const { classificar, separarBatidas, salvarHorarios, obterHorarios, migrarHorariosParaOCadastro } = await import('../src/horarios.js');
const dbMod = await import('../src/db.js');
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

test('tolerâncias do aluno e do funcionário, com migração das antigas', () => {
  const { setEstado } = dbMod;
  assert.deepEqual([obterHorarios().toleranciaAlunoMin, obterHorarios().toleranciaFuncionarioMin], [10, 10], 'padrão');
  setEstado('horarios_saida', JSON.stringify({ manha: '12:00', toleranciaMin: 7 }));
  assert.deepEqual([obterHorarios().toleranciaAlunoMin, obterHorarios().toleranciaFuncionarioMin], [7, 7], 'tolerância única antiga vale para as duas');
  setEstado('horarios_saida', JSON.stringify({ toleranciaEntradaMin: 5, toleranciaSaidaMin: 15 }));
  assert.deepEqual([obterHorarios().toleranciaAlunoMin, obterHorarios().toleranciaFuncionarioMin], [15, 5], 'saída → aluno (retirada); entrada → funcionário');
  salvarHorarios({ toleranciaAlunoMin: 12, toleranciaFuncionarioMin: 3 });
  assert.deepEqual([obterHorarios().toleranciaAlunoMin, obterHorarios().toleranciaFuncionarioMin], [12, 3]);
  assert.deepEqual(Object.keys(JSON.parse(dbMod.getEstado('horarios_saida'))).sort(), ['toleranciaAlunoMin', 'toleranciaFuncionarioMin'], 'só as novas ficam gravadas');
  assert.throws(() => salvarHorarios({ toleranciaAlunoMin: 121 }), /Tolerância do aluno/);
  assert.throws(() => salvarHorarios({ toleranciaFuncionarioMin: -1 }), /Tolerância do funcionário/);
  assert.throws(() => salvarHorarios({ toleranciaAlunoMin: '' }), /Tolerância do aluno/);
});

test('migração: saída da turma/período vai para o cadastro do aluno (e do contraturno)', () => {
  const { db, setEstado } = dbMod;
  setEstado('horarios_saida', JSON.stringify({ manha: '11:45', tarde: '17:30', integral: '18:00' }));
  const tM = Number(db.prepare("INSERT INTO turmas (nome, periodo) VALUES ('Mig Manhã', 'Manhã')").run().lastInsertRowid);
  const tP = Number(db.prepare("INSERT INTO turmas (nome, periodo, horario_saida) VALUES ('Mig Própria', 'Tarde', '16:40')").run().lastInsertRowid);
  const ins = db.prepare('INSERT INTO alunos (nome, turma_id, horario_entrada, horario_saida, contraturno_turma_id, contraturno_dias) VALUES (?, ?, ?, ?, ?, ?)');
  const a1 = Number(ins.run('Mig Período', tM, '07:30', null, null, null).lastInsertRowid);
  const a2 = Number(ins.run('Mig Própria', tP, null, null, null, null).lastInsertRowid);
  const a3 = Number(ins.run('Mig Já Tem', tM, '07:30', '12:30', null, null).lastInsertRowid);
  const a4 = Number(ins.run('Mig Contraturno', tM, '07:30', null, tP, '13').lastInsertRowid);
  migrarHorariosParaOCadastro({ forcar: true });
  const saida = (id) => db.prepare('SELECT horario_saida, contraturno_saida FROM alunos WHERE id = ?').get(id);
  assert.equal(saida(a1).horario_saida, '11:45', 'período da escola');
  assert.equal(saida(a2).horario_saida, '16:40', 'horário próprio da turma');
  assert.equal(saida(a3).horario_saida, '12:30', 'quem já tinha continua igual');
  assert.deepEqual({ ...saida(a4) }, { horario_saida: '11:45', contraturno_saida: '16:40' }, 'contraturno: saída da turma do contraturno');
  assert.equal(dbMod.getEstado('horarios_no_cadastro'), '1');
  db.prepare('UPDATE alunos SET horario_saida = NULL WHERE id = ?').run(a3);
  migrarHorariosParaOCadastro();
  assert.equal(saida(a3).horario_saida, null, 'sem forcar, roda uma vez só');
});
