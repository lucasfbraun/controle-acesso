// Cadastros nunca trazem nada "em memória": o navegador não pode sugerir nomes, documentos, telefones etc.
// digitados antes, nem preencher senhas salvas em formulários que não são de login.
// Vale para os campos que já existem e para os criados depois (o admin monta os formulários na hora).
(() => {
  const TIPOS_SEM_TEXTO = new Set(['hidden', 'checkbox', 'radio', 'file', 'color', 'range', 'button', 'submit', 'reset', 'image']);
  const ehLogin = (el) => !!el.closest('form[id^="form-login"]'); // telas de login: o navegador pode lembrar o usuário

  function ajustar(el) {
    if (el.tagName === 'FORM') { if (!el.id.startsWith('form-login')) el.setAttribute('autocomplete', 'off'); return; }
    if (ehLogin(el)) return;
    if (el.tagName === 'INPUT') {
      const tipo = (el.getAttribute('type') || 'text').toLowerCase();
      if (TIPOS_SEM_TEXTO.has(tipo)) return;
      // Senha fora do login: "new-password" impede o navegador de colar a senha salva.
      el.setAttribute('autocomplete', tipo === 'password' ? 'new-password' : 'off');
    } else if (el.tagName === 'TEXTAREA') el.setAttribute('autocomplete', 'off');
    el.setAttribute('autocorrect', 'off');
    el.setAttribute('data-lpignore', 'true'); // gerenciadores de senha (LastPass etc.)
    el.setAttribute('data-1p-ignore', '');
  }
  const SELETOR = 'form, input, textarea';
  function varrer(raiz) {
    if (raiz.nodeType !== 1) return;
    if (raiz.matches(SELETOR)) ajustar(raiz);
    raiz.querySelectorAll(SELETOR).forEach(ajustar);
  }
  const iniciar = () => {
    varrer(document.documentElement);
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(varrer)))
      .observe(document.documentElement, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
  // Garantia extra: campo que ganhe foco sem ter passado pelo observador (ex.: atributo trocado depois).
  document.addEventListener('focusin', (e) => { if (e.target.matches?.('input, textarea')) ajustar(e.target); }, true);
})();
