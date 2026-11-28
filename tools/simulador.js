// Simula o leitor facial enviando um evento de acesso no formato do "Servidor de Envio de Eventos".
// Uso: npm run simular -- <UserID> [negado]     (ex.: npm run simular -- 1)
const [userId = '1', negado] = process.argv.slice(2);
const porta = process.env.PORTA || 3000;
const utc = Math.floor(Date.now() / 1000);

const corpo = {
  Channel: 0,
  Events: [{
    Action: 'Pulse', Code: 'AccessControl', Index: 0,
    Data: { CardName: '', CardNo: '', CardType: 0, CreateTime: utc, Door: 0, ErrorCode: negado ? 16 : 0,
      Method: 15, ReaderID: '1', Status: negado ? 0 : 1, Type: 'Entry', UTC: utc, UserID: String(userId), UserType: 0 },
  }],
  Time: new Date().toLocaleString('pt-BR'),
};

const multipart = `--myboundary\r\nContent-Type: application/json\r\nContent-Disposition: form-data; name="info"\r\n\r\n${JSON.stringify(corpo)}\r\n--myboundary--\r\n`;

const r = await fetch(`http://localhost:${porta}/notification`, {
  method: 'POST', headers: { 'Content-Type': 'multipart/form-data; boundary=myboundary' }, body: multipart,
});
console.log(`Evento enviado (UserID=${userId}, ${negado ? 'NEGADO' : 'LIBERADO'}) -> HTTP ${r.status} ${await r.text()}`);
