// Criptografia do licenciamento (src/licenca-cripto.js): Ed25519, legado HMAC e códigos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { gerarParDeChaves, publicaDaPrivada, criarToken, criarTokenLegado, abrirToken, normalizarInstalacao, normalizarSerie, idInstalacao, ehChavePublica, assinar, conferir } from '../src/licenca-cripto.js';

test('[F56] tokens Ed25519: só a chave privada gera, a pública confere', () => {
  const k = gerarParDeChaves();
  assert.match(k.chavePublica, /^ed25519:[A-Za-z0-9_-]{43}$/);
  assert.equal(publicaDaPrivada(k.chavePrivada), k.chavePublica);
  assert.ok(ehChavePublica(k.chavePublica)); assert.ok(!ehChavePublica(randomBytes(32).toString('base64url')), 'segredo legado não é chave pública');
  const payload = { i: 'a1b2c3d4e5f6', v: '2099-12-31', e: '2026-12-05', c: 'Escola', m: '1A2B-3C4D-5E6F-7A8B', s: 'OBZ123' };
  const t = criarToken(payload, k.chavePrivada);
  const l = abrirToken(t, { publica: k.chavePublica });
  assert.deepEqual([l.id, l.vencimento, l.cliente, l.instalacao, l.serie], ['a1b2c3d4e5f6', '2099-12-31', 'Escola', '1A2B-3C4D-5E6F-7A8B', 'OBZ123']);
  // Adulterar o conteúdo (ex.: trocar o vencimento) invalida a assinatura
  const [corpo, sig] = t.split('.');
  const outro = 'CA2-' + Buffer.from(JSON.stringify({ ...payload, v: '2199-12-31' })).toString('base64url');
  assert.throws(() => abrirToken(`${outro}.${sig}`, { publica: k.chavePublica }), /assinatura/);
  // troca um caractere do meio (o fim do base64url tem bits ignorados: trocar ali às vezes não muda nada)
  const sigTrocada = sig.slice(0, 10) + (sig[10] === 'A' ? 'B' : 'A') + sig.slice(11);
  assert.throws(() => abrirToken(`${corpo}.${sigTrocada}`, { publica: k.chavePublica }), /assinatura/);
  assert.throws(() => abrirToken(t, { publica: gerarParDeChaves().chavePublica }), /assinatura/, 'outra chave pública não confere');
  assert.throws(() => abrirToken(t, {}), /chave pública/);
  assert.ok(conferir('x', assinar('x', k.chavePrivada), k.chavePublica));
});

test('[F56] legado CA1 só com segredo; códigos de instalação e série', () => {
  const segredo = randomBytes(32).toString('base64url');
  const t1 = criarTokenLegado({ i: 'b1b2c3d4e5f6', v: '2099-01-01', e: '2026-01-01' }, segredo);
  assert.equal(abrirToken(t1, { segredo }).id, 'b1b2c3d4e5f6');
  assert.throws(() => abrirToken(t1, { publica: gerarParDeChaves().chavePublica }), /formato antigo/, 'instalação nova não aceita CA1');
  assert.equal(normalizarInstalacao('1a2b3c4d5e6f7a8b'), '1A2B-3C4D-5E6F-7A8B');
  assert.throws(() => normalizarInstalacao('123'));
  assert.equal(normalizarSerie(' obz 0009400521 '), 'OBZ0009400521');
  assert.throws(() => normalizarSerie('a'));
  assert.match(idInstalacao(), /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/);
  assert.equal(idInstalacao(), idInstalacao(), 'estável');
});
