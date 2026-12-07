// Ícones SVG em traço (24×24), usados no lugar de emojis.
window.ICONES = {
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  voltar: '<path d="M10 6l-6 6 6 6"/><path d="M4 12h16"/>',
  telaCheia: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  sairTelaCheia: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  desfazer: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>',
  alerta: '<path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/>',
  nota: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  som: '<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 010 7"/><path d="M18.5 5.5a9 9 0 010 13"/>',
  upload: '<path d="M12 15V4"/><path d="M7.5 8.5L12 4l4.5 4.5"/><path d="M4 15v3a2 2 0 002 2h12a2 2 0 002-2v-3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13" r="3.5"/>',
  sincronizar: '<path d="M20 11a8 8 0 00-14.3-4.9L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0014.3 4.9L20 16"/><path d="M20 20v-4h-4"/>',
  testar: '<path d="M7 5v14l11-7L7 5z"/>',
  sair: '<path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3"/><path d="M10 16l-4-4 4-4"/><path d="M6 12h10"/>',
  usuario: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
  planilha: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 3v18"/>',
  documento: '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>',
  energia: '<path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/>',
  relogio:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  saude: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  restaurar: '<path d="M3 12a9 9 0 109-9"/><path d="M3 4v5h5"/><path d="M12 8v4l3 2"/>',
};

window.icone = (nome, extra = '') =>
  `<svg class="ico ${extra}" viewBox="0 0 24 24" aria-hidden="true">${window.ICONES[nome] || ''}</svg>`;

/**
 * Troca obrigatória de senha (senha inicial ou redefinida por outra pessoa).
 * Mostra uma tela por cima de tudo e só resolve depois que a senha for trocada.
 */
window.exigirTrocaSenha = (eu) => new Promise((resolver) => {
  if (document.getElementById('troca-obrigatoria')) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tela = document.createElement('div');
  tela.id = 'troca-obrigatoria';
  tela.className = 'tela-login';
  tela.style.zIndex = 60;
  tela.innerHTML = `<form class="cartao login-cartao">
    <div class="login-logo" data-login-logo></div>
    <h1>Crie uma nova senha</h1>
    <p class="login-msg">Olá, ${esc(eu?.nome || '')}. Por segurança, troque a senha ${eu?.login === 'admin' ? 'inicial do sistema' : 'definida pelo administrador'} antes de continuar.</p>
    <label>Senha atual<input class="campo" type="password" name="atual" required autocomplete="current-password"></label>
    <label>Nova senha<input class="campo" type="password" name="nova" required minlength="6" autocomplete="new-password"></label>
    <label>Repita a nova senha<input class="campo" type="password" name="nova2" required minlength="6" autocomplete="new-password"></label>
    <div class="erro-txt"></div>
    <button class="btn btn-primario">Salvar e continuar</button>
  </form>`;
  document.body.appendChild(tela);
  window.aplicarLogoSipre?.(tela);
  const logo = document.querySelector('[data-login-logo]:not(#troca-obrigatoria [data-login-logo])');
  if (logo) tela.querySelector('[data-login-logo]').innerHTML = logo.innerHTML;
  const f = tela.querySelector('form');
  setTimeout(() => f.atual.focus(), 50);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const erro = f.querySelector('.erro-txt'); erro.textContent = '';
    if (f.nova.value !== f.nova2.value) { erro.textContent = 'As senhas novas não conferem'; return; }
    const r = await fetch('/api/eu/senha', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ atual: f.atual.value, nova: f.nova.value }) });
    if (!r.ok) { erro.textContent = (await r.json().catch(() => ({}))).erro || 'Não foi possível trocar a senha'; return; }
    tela.remove();
    resolver();
  };
});

// Aplica nome/logo da escola em elementos .marca e no título da página.
window.aplicarMarca = (ident, sufixoTitulo) => {
  document.querySelectorAll('[data-marca]').forEach((el) => {
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    el.innerHTML = ident.logo
      ? `<img src="/marca/${encodeURIComponent(ident.logo)}" alt="${esc(ident.nomeEscola)}">`
      : `<span class="nome-escola">${esc(ident.nomeEscola)}</span>`;
  });
  // Tela de login: logo própria (ou a logo principal, ou o nome), título e mensagem.
  const escL = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const logoLogin = ident.loginLogo || ident.logo;
  document.querySelectorAll('[data-login-logo]').forEach((el) => {
    el.innerHTML = logoLogin
      ? `<img src="/marca/${encodeURIComponent(logoLogin)}" alt="${escL(ident.nomeEscola)}">`
      : `<span class="nome-escola">${escL(ident.nomeEscola)}</span>`;
  });
  document.querySelectorAll('[data-login-titulo]').forEach((el) => { el.textContent = ident.loginTitulo || 'Bem-vindo'; });
  document.querySelectorAll('[data-login-msg]').forEach((el) => { el.textContent = ident.loginMensagem || ''; });
  if (sufixoTitulo) document.title = `${sufixoTitulo} · ${ident.nomeEscola}`;
  const css = document.getElementById('css-identidade');
  if (css) css.href = '/identidade.css?v=' + Date.now();
};

// Logo SIPRE: preenche [data-logo-sipre] e o topo de cada cartão de login.
window.logoSipreHtml = () => '<img class="ll-claro" src="/img/sipre-logo-claro.png" alt="SIPRE · Sistema Integrado de Proteção e Retirada Escolar"><img class="ll-escuro" src="/img/sipre-logo-escuro.png" alt="SIPRE · Sistema Integrado de Proteção e Retirada Escolar">';
window.aplicarLogoSipre = (raiz = document) => {
  raiz.querySelectorAll('[data-logo-sipre]').forEach((el) => { if (!el.firstChild) { el.classList.add('logo-sipre'); el.innerHTML = logoSipreHtml(); } });
  raiz.querySelectorAll('.login-cartao').forEach((f) => {
    if (f.querySelector(':scope > .logo-sipre')) return;
    const d = document.createElement('div'); d.className = 'logo-sipre'; d.innerHTML = logoSipreHtml(); f.prepend(d);
  });
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => aplicarLogoSipre()); else aplicarLogoSipre();

// Foto que não carrega (arquivo apagado ou corrompido): troca por um marcador, sem handler inline (CSP).
//   data-fallback="iniciais" → <div class="foto ph">INICIAIS</div>   ·   data-fallback="mini" → <span class="mini"></span>
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.dataset.fallback) return;
  const el = document.createElement(img.dataset.fallback === 'mini' ? 'span' : 'div');
  el.className = img.dataset.fallback === 'mini' ? 'mini' : 'foto ph';
  if (img.dataset.fallback === 'iniciais') el.textContent = img.dataset.ini || '?';
  img.replaceWith(el);
}, true);
