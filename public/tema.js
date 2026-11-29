// Modo claro / escuro. Carregado no <head> (antes da pintura) para a página já abrir no tema certo.
// Preferência por navegador: "auto" (segue o sistema), "claro" ou "escuro" — guardada em localStorage.
// Qualquer elemento com [data-alternar-tema] vira o botão de alternância (ícone + título atualizados).
(() => {
  const CHAVE = 'tema';
  const ORDEM = ['auto', 'claro', 'escuro'];
  const ROTULO = { auto: 'Tema: automático (segue o sistema)', claro: 'Tema: claro', escuro: 'Tema: escuro' };
  const SVG = (p) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const ICONE = {
    claro: SVG('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    escuro: SVG('<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>'),
    auto: SVG('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 000-17z" fill="currentColor" stroke="none"/>'),
  };
  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : { matches: false, addEventListener() {} };
  const ler = () => { try { const v = localStorage.getItem(CHAVE); return ORDEM.includes(v) ? v : 'auto'; } catch { return 'auto'; } };
  const gravar = (v) => { try { localStorage.setItem(CHAVE, v); } catch {} };

  function atualizarBotoes(pref) {
    document.querySelectorAll('[data-alternar-tema]').forEach((b) => {
      b.innerHTML = ICONE[pref];
      b.title = ROTULO[pref] + ' — clique para trocar';
      b.setAttribute('aria-label', ROTULO[pref]);
    });
  }
  function aplicar(pref = ler()) {
    const escuro = pref === 'escuro' || (pref === 'auto' && mq.matches);
    const raiz = document.documentElement;
    raiz.dataset.tema = escuro ? 'escuro' : 'claro';
    raiz.dataset.temaPref = pref;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = escuro ? '#0b0b0b' : '#f4f6f3';
    atualizarBotoes(pref);
  }
  window.alternarTema = () => {
    const prox = ORDEM[(ORDEM.indexOf(ler()) + 1) % ORDEM.length];
    gravar(prox);
    document.documentElement.classList.add('trocando-tema'); // transição suave só na troca
    aplicar(prox);
    setTimeout(() => document.documentElement.classList.remove('trocando-tema'), 400);
  };
  /** HTML do botão (para páginas que montam o cabeçalho por JavaScript). */
  window.botaoTema = () => `<button type="button" class="btn btn-terciario btn-icone btn-tema" data-alternar-tema>${ICONE[ler()]}</button>`;

  mq.addEventListener?.('change', () => aplicar());
  window.addEventListener('storage', (e) => { if (e.key === CHAVE) aplicar(); }); // outras abas
  document.addEventListener('click', (e) => { if (e.target.closest('[data-alternar-tema]')) window.alternarTema(); });
  document.addEventListener('DOMContentLoaded', () => atualizarBotoes(ler()));
  aplicar();
})();
