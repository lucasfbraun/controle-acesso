import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRegistros, parseChaveValor, formatarDataHora, traduzirErroFace } from '../src/intelbras.js';
import { parseDesafio, montarAuthorization } from '../src/digest.js';
import { createHash } from 'node:crypto';

const md5 = (s) => createHash('md5').update(s).digest('hex');

test('[F17] parser de registros do recordFinder', () => {
  const t = 'found=2\r\nrecords[0].CreateTime=100\r\nrecords[0].Status=0\r\nrecords[0].UserID=\r\nrecords[1].CreateTime=200\r\nrecords[1].Status=1\r\nrecords[1].UserID=5\r\n';
  const r = parseRegistros(t);
  assert.equal(r.length, 2);
  assert.deepEqual(r[1], { CreateTime: '200', Status: '1', UserID: '5' });
  assert.equal(parseChaveValor(t).found, '2');
});

test('[F33] digest: resposta igual à do exemplo RFC 2617', () => {
  const d = parseDesafio('Digest realm="testrealm@host.com", qop="auth,auth-int", nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093", opaque="5ccc069c403ebaf9f0171e9517f40e41"');
  assert.equal(d.realm, 'testrealm@host.com');
  const h = montarAuthorization({ usuario: 'Mufasa', senha: 'Circle Of Life', metodo: 'GET', uri: '/dir/index.html', desafio: d });
  const cnonce = /cnonce="([^"]+)"/.exec(h)[1];
  const esperado = md5(`${md5('Mufasa:testrealm@host.com:Circle Of Life')}:${d.nonce}:00000001:${cnonce}:auth:${md5('GET:/dir/index.html')}`);
  assert.match(h, new RegExp(`response="${esperado}"`));
});

test('[F33] formatação de data/hora para acerto do relógio', () => {
  assert.equal(formatarDataHora(new Date(2026, 10, 28, 9, 5, 3)), '2026-11-28 09:05:03');
});

test('[F16] tradução dos códigos de recusa de face', () => {
  assert.match(traduzirErroFace('{"detail":{"FailCodes":[288686093]}}'), /muito perto ou muito longe/);
  assert.match(traduzirErroFace('{"code":268632336,"detail":{"FailCodes":[286064926],"FailCount":1}}'), /foto duplicada/, 'doc "Cadastro de foto duplicado"');
  assert.match(traduzirErroFace('{"detail":{"FailCodes":[288686087]}}'), /nenhum rosto/);
  assert.match(traduzirErroFace('{"detail":{"FailCodes":[288686092]}}'), /outra pessoa/);
  assert.match(traduzirErroFace('{"detail":{"FailCodes":[999]}}'), /código 999/);
});
