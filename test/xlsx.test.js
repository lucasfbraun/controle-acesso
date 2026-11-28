import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync, crc32 } from 'node:zlib';
import { gerarXlsx } from '../src/xlsx.js';

/** Lê as entradas de um zip (só o necessário para o teste). */
function lerZip(buf) {
  const arquivos = {};
  let p = 0;
  while (buf.readUInt32LE(p) === 0x04034b50) {
    const crc = buf.readUInt32LE(p + 14), tam = buf.readUInt32LE(p + 18), nomeLen = buf.readUInt16LE(p + 26), extra = buf.readUInt16LE(p + 28);
    const nome = buf.subarray(p + 30, p + 30 + nomeLen).toString('utf8');
    const dados = inflateRawSync(buf.subarray(p + 30 + nomeLen + extra, p + 30 + nomeLen + extra + tam));
    assert.equal(crc32(dados), crc, `CRC de ${nome}`);
    arquivos[nome] = dados.toString('utf8');
    p += 30 + nomeLen + extra + tam;
  }
  return arquivos;
}

test('[F22] xlsx: estrutura válida, acentos e escape de XML', () => {
  const buf = gerarXlsx({
    titulo: 'Relatório — Novembro',
    colunas: [{ titulo: 'Nome' }, { titulo: 'Espera (min)' }],
    linhas: [['João & Maria <teste>', 7], ['Ação "ok"', 0]],
  });
  const z = lerZip(buf);
  for (const parte of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']) {
    assert.ok(z[parte], `faltando ${parte}`);
  }
  const s = z['xl/worksheets/sheet1.xml'];
  assert.match(s, /Relatório — Novembro/);
  assert.match(s, /João &amp; Maria &lt;teste&gt;/);
  assert.match(s, /<c r="B4" s="0"><v>7<\/v><\/c>/); // número grava como número
  assert.match(s, /<autoFilter ref="A3:B5"\/>/);
});
