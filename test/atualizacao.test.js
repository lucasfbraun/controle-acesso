// Atualização por pacote assinado: formato, assinatura, caminhos e aplicação com volta automática.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gerarParDeChaves } from '../src/licenca-cripto.js';
import { montarPacote, conferirPacote, abrirPacote, caminhoPermitido } from '../src/atualizacao-formato.js';
import { aplicar } from '../tools/aplicar-atualizacao.js';

const K = gerarParDeChaves();
const base = (extra = {}) => new Map(Object.entries({ 'src/server.js': 'v2', 'package.json': '{"version":"2.0.0"}', 'public/x.js': 'x', ...extra }).map(([k, v]) => [k, Buffer.from(v)]));

test('[F57] pacote de atualização: só o fornecedor assina; adulteração e caminhos perigosos são recusados', () => {
  const p = montarPacote({ versao: '2.0.0', build: '2027-01-01T10:00:00Z', arquivos: base() }, K.chavePrivada);
  const ok = abrirPacote(p, K.chavePublica);
  assert.equal(ok.versao, '2.0.0'); assert.equal(ok.arquivos.get('src/server.js').toString(), 'v2');
  assert.throws(() => conferirPacote(p, gerarParDeChaves().chavePublica), /Assinatura/, 'outra chave');
  const adulterado = Buffer.from(p); adulterado[adulterado.length - 5] ^= 0xff;
  assert.throws(() => conferirPacote(adulterado, K.chavePublica), /corrompido|Assinatura/);
  assert.throws(() => conferirPacote(Buffer.from('qualquer coisa'), K.chavePublica), /não é um pacote/);
  // Cabeçalho trocado (ex.: build mais novo) com a assinatura antiga
  const n = p.readUInt32BE(10), h = JSON.parse(p.subarray(14, 14 + n)); h.build = '2099-01-01T00:00:00Z';
  const cab = Buffer.from(JSON.stringify(h)), tam = Buffer.alloc(4); tam.writeUInt32BE(cab.length);
  assert.throws(() => conferirPacote(Buffer.concat([p.subarray(0, 10), tam, cab, p.subarray(14 + n)]), K.chavePublica), /Assinatura/);
  for (const c of ['../etc/passwd', '/etc/passwd', 'data/escola.db', 'config.json', 'node/bin/node', 'src/../config.json', 'src\\x.js', '.anterior/x']) assert.ok(!caminhoPermitido(c), c);
  for (const c of ['src/server.js', 'public/js/admin.js', 'linux/pos-atualizacao.sh', 'package.json', 'BUILD']) assert.ok(caminhoPermitido(c), c);
  assert.throws(() => montarPacote({ versao: '1', build: '2027-01-01T10:00:00Z', arquivos: base({ 'config.json': '{}' }) }, K.chavePrivada), /não permitido/);
});

function instalacao() {
  const d = mkdtempSync(join(tmpdir(), 'sipre-atualizar-'));
  mkdirSync(join(d, 'src')); mkdirSync(join(d, 'public')); mkdirSync(join(d, 'data', 'atualizacao'), { recursive: true });
  writeFileSync(join(d, 'src', 'server.js'), 'v1'); writeFileSync(join(d, 'src', 'velho.js'), 'some');
  writeFileSync(join(d, 'package.json'), '{"version":"1.0.0"}'); writeFileSync(join(d, 'config.json'), '{"segredo":1}');
  writeFileSync(join(d, 'data', 'escola.db'), 'dados'); writeFileSync(join(d, 'BUILD'), JSON.stringify({ versao: '1.0.0', build: '2026-12-01T00:00:00Z' }));
  return d;
}
const enviar = (d, pacote) => writeFileSync(join(d, 'data', 'atualizacao', 'pendente.sipre'), pacote);
const lerEstado = (d) => JSON.parse(readFileSync(join(d, 'data', 'atualizacao', 'estado.json'), 'utf8'));

test('[F57] aplicar: troca o programa, mantém dados/config; volta sozinho se o servidor não subir; recusa pacote velho', async () => {
  const d = instalacao();
  try {
    const silencio = () => {};
    let reinicios = 0;
    // 1. Sucesso
    enviar(d, montarPacote({ versao: '2.0.0', build: '2027-01-01T10:00:00Z', arquivos: base() }, K.chavePrivada));
    const r1 = await aplicar({ destino: d, chavePublica: K.chavePublica, reiniciar: async () => { reinicios++; }, saudavel: async () => true, log: silencio });
    assert.equal(r1.situacao, 'aplicada');
    assert.equal(readFileSync(join(d, 'src', 'server.js'), 'utf8'), 'v2');
    assert.ok(!existsSync(join(d, 'src', 'velho.js')), 'arquivo que saiu da versão nova some');
    assert.equal(readFileSync(join(d, 'config.json'), 'utf8'), '{"segredo":1}', 'config mantido');
    assert.equal(readFileSync(join(d, 'data', 'escola.db'), 'utf8'), 'dados', 'dados mantidos');
    assert.equal(JSON.parse(readFileSync(join(d, 'BUILD'))).build, '2027-01-01T10:00:00Z');
    assert.equal(reinicios, 1); assert.equal(lerEstado(d).situacao, 'aplicada');
    assert.ok(!existsSync(join(d, 'data', 'atualizacao', 'pendente.sipre')));

    // 2. Servidor não volta: restaura a 2.0.0
    enviar(d, montarPacote({ versao: '3.0.0', build: '2027-02-01T10:00:00Z', arquivos: base({ 'src/server.js': 'v3-quebrada' }) }, K.chavePrivada));
    const r2 = await aplicar({ destino: d, chavePublica: K.chavePublica, reiniciar: async () => { reinicios++; }, saudavel: async () => false, log: silencio });
    assert.equal(r2.situacao, 'revertida');
    assert.equal(readFileSync(join(d, 'src', 'server.js'), 'utf8'), 'v2', 'versão anterior restaurada');
    assert.equal(JSON.parse(readFileSync(join(d, 'BUILD'))).build, '2027-01-01T10:00:00Z');
    assert.equal(reinicios, 3, 'reinicia na troca e na volta');

    // 3. Pacote mais velho (ou o mesmo) e assinatura de outra chave: recusados sem mexer em nada
    enviar(d, montarPacote({ versao: '1.5.0', build: '2026-12-15T00:00:00Z', arquivos: base({ 'src/server.js': 'velha' }) }, K.chavePrivada));
    assert.equal((await aplicar({ destino: d, chavePublica: K.chavePublica, reiniciar: async () => {}, saudavel: async () => true, log: silencio })).situacao, 'recusada');
    enviar(d, montarPacote({ versao: '9.0.0', build: '2030-01-01T00:00:00Z', arquivos: base({ 'src/server.js': 'pirata' }) }, gerarParDeChaves().chavePrivada));
    const r4 = await aplicar({ destino: d, chavePublica: K.chavePublica, reiniciar: async () => {}, saudavel: async () => true, log: silencio });
    assert.equal(r4.situacao, 'recusada'); assert.match(r4.erro, /Assinatura/);
    assert.equal(readFileSync(join(d, 'src', 'server.js'), 'utf8'), 'v2');
    assert.equal(await aplicar({ destino: d, chavePublica: K.chavePublica, reiniciar: async () => {}, saudavel: async () => true }), null, 'sem pacote: nada a fazer');
  } finally { rmSync(d, { recursive: true, force: true }); }
});
