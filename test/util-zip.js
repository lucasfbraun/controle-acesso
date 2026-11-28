// Leitor mínimo de zip (para conferir o conteúdo das planilhas .xlsx nos testes).
import { inflateRawSync } from 'node:zlib';

export function lerZip(buf) {
  const arquivos = {};
  let p = 0;
  while (p + 30 <= buf.length && buf.readUInt32LE(p) === 0x04034b50) {
    const metodo = buf.readUInt16LE(p + 8), tam = buf.readUInt32LE(p + 18), nomeLen = buf.readUInt16LE(p + 26), extra = buf.readUInt16LE(p + 28);
    const nome = buf.subarray(p + 30, p + 30 + nomeLen).toString('utf8');
    const bruto = buf.subarray(p + 30 + nomeLen + extra, p + 30 + nomeLen + extra + tam);
    arquivos[nome] = (metodo === 8 ? inflateRawSync(bruto) : bruto).toString('utf8');
    p += 30 + nomeLen + extra + tam;
  }
  return arquivos;
}
