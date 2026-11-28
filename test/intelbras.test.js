import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ParserStreamEventos, parseRegistros, parseChaveValor, formatarDataHora } from '../src/intelbras.js';
import { parseDesafio, montarAuthorization } from '../src/digest.js';
import { createHash } from 'node:crypto';

const md5 = (s) => createHash('md5').update(s).digest('hex');

test('parser do stream attach: heartbeat, evento e partes quebradas entre chunks', () => {
  const p = new ParserStreamEventos();
  const hb = '--myboundary\r\nContent-Type: text/plain\r\nContent-Length: 9\r\n\r\nHeartbeat\r\n\r\n';
  const ev = '--myboundary\r\nContent-Type: text/plain\r\nContent-Length:315\r\n\r\nCode=AccessControl;action=Pulse;index=0;data={\n "CardNo" : "", "Method" : 15,\n "Status" : 1, "UTC" : 1629721071, "UserID" : "7"\n}\r\n\r\n';
  const tudo = hb + ev + '--myboundary\r\n';
  const meio = Math.floor(tudo.length / 2);
  const saida = [...p.alimentar(tudo.slice(0, meio)), ...p.alimentar(tudo.slice(meio))];
  assert.equal(saida.length, 2);
  assert.equal(saida[0].code, 'Heartbeat');
  assert.equal(saida[1].code, 'AccessControl');
  assert.equal(saida[1].data.UserID, '7');
  assert.equal(saida[1].data.Status, 1);
});

test('parser de registros do recordFinder', () => {
  const t = 'found=2\r\nrecords[0].CreateTime=100\r\nrecords[0].Status=0\r\nrecords[0].UserID=\r\nrecords[1].CreateTime=200\r\nrecords[1].Status=1\r\nrecords[1].UserID=5\r\n';
  const r = parseRegistros(t);
  assert.equal(r.length, 2);
  assert.deepEqual(r[1], { CreateTime: '200', Status: '1', UserID: '5' });
  assert.equal(parseChaveValor(t).found, '2');
});

test('digest: resposta igual à do exemplo RFC 2617', () => {
  const d = parseDesafio('Digest realm="testrealm@host.com", qop="auth,auth-int", nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093", opaque="5ccc069c403ebaf9f0171e9517f40e41"');
  assert.equal(d.realm, 'testrealm@host.com');
  const h = montarAuthorization({ usuario: 'Mufasa', senha: 'Circle Of Life', metodo: 'GET', uri: '/dir/index.html', desafio: d });
  const cnonce = /cnonce="([^"]+)"/.exec(h)[1];
  const esperado = md5(`${md5('Mufasa:testrealm@host.com:Circle Of Life')}:${d.nonce}:00000001:${cnonce}:auth:${md5('GET:/dir/index.html')}`);
  assert.match(h, new RegExp(`response="${esperado}"`));
});

test('formatação de data/hora para setCurrentTime', () => {
  assert.equal(formatarDataHora(new Date(2026, 10, 28, 9, 5, 3)), '2026-11-28 09:05:03');
});
