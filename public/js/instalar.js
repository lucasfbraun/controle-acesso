// Card "Instalar como aplicativo" na tela de login da administração (PWA).
(() => {
  const card = document.getElementById('instalar-app');
  if (!card) return;
  const btn = document.getElementById('btn-instalar'), dica = document.getElementById('instalar-dica');
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
  // Já aberto como aplicativo: não oferece de novo.
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;

  let pedido = null;
  const mostrar = (texto) => {
    card.hidden = false;
    btn.hidden = !pedido;
    dica.hidden = !texto;
    if (texto) dica.innerHTML = texto;
  };
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedido = e; mostrar(''); });
  window.addEventListener('appinstalled', () => { pedido = null; mostrar('Aplicativo instalado. Abra pelo atalho na área de trabalho ou no menu Iniciar.'); });
  btn.onclick = async () => {
    if (!pedido) return;
    pedido.prompt();
    const { outcome } = await pedido.userChoice.catch(() => ({}));
    if (outcome === 'accepted') { pedido = null; mostrar('Instalando… o aplicativo abre em uma janela própria.'); }
  };

  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!window.isSecureContext) {
    mostrar('O navegador só permite instalar em conexão segura: abra a administração <b>no computador do servidor</b> ou pelo endereço <b>https://</b> da escola.');
  } else if (ios) {
    mostrar('No iPhone ou iPad: toque em <b>Compartilhar</b> e depois em <b>Adicionar à Tela de Início</b>.');
  }
})();
