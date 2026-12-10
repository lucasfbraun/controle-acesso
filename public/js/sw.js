// Service worker do aplicativo instalável (PWA). Não guarda nada em cache: tudo vem do servidor,
// então uma atualização do sistema vale na hora. Se o servidor não responder, mostra um aviso em vez do erro do navegador.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const FORA_DO_AR = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Servidor fora do ar</title><style>*{box-sizing:border-box}body{font-family:"Inter","Segoe UI",system-ui,sans-serif;display:flex;min-height:100vh;margin:0;align-items:center;justify-content:center;background:#f4f6f3;color:#111;text-align:center;padding:24px}
@media (prefers-color-scheme: dark){body{background:#0e0f0e;color:#f2f2f2}}a{display:inline-block;margin-top:16px;padding:12px 22px;border-radius:999px;background:#38c808;color:#0b1a04;text-decoration:none;font-weight:600}</style></head>
<body><div><h1 style="font-weight:600">Sem conexão com o servidor</h1><p>Confira se o computador do servidor está ligado e se este aparelho está na mesma rede.</p><a href="">Tentar de novo</a></div></body></html>`;

self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return; // API, fila (SSE), imagens e downloads seguem direto
  e.respondWith(fetch(e.request).catch(() => new Response(FORA_DO_AR, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
