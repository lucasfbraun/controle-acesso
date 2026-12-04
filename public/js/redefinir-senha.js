// Comportamento da página redefinir-senha.html.
(() => {
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const token = params.get('token');
  const origem = params.get('de') === 'painel' ? '/painel.html' : '/admin';
  if (token) history.replaceState(null, '', location.pathname); // o token não fica no histórico nem na barra
  document.querySelectorAll('[data-voltar]').forEach((a) => { a.href = origem; });

  fetch('/api/identidade').then((r) => r.json()).then((i) => aplicarMarca(i, 'Redefinir senha')).catch(() => {});

  async function api(url, corpo) {
    const r = await fetch(url, corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : {});
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Erro ' + r.status);
    return j;
  }
  const mostrar = (id) => ['#form-pedir', '#enviado', '#form-nova', '#aviso'].forEach((s) => { $(s).hidden = s !== id; });
  function aviso(titulo, msg, acoes) {
    $('#aviso-titulo').textContent = titulo; $('#aviso-msg').textContent = msg; $('#aviso-acoes').innerHTML = acoes || '';
    mostrar('#aviso');
  }

  async function iniciar() {
    if (token) {
      try {
        const u = await api('/api/senha/conferir', { token });
        $('#nova-quem').textContent = `Conta: ${u.nome} (${u.login})`;
        mostrar('#form-nova');
        setTimeout(() => $('#form-nova').nova.focus(), 50);
      } catch (e) {
        aviso('Link inválido', e.message, `<a href="/redefinir-senha">Pedir um novo link</a>`);
      }
      return;
    }
    const d = await api('/api/senha/disponivel').catch(() => ({ disponivel: false }));
    if (!d.disponivel) return aviso('Recuperação indisponível', 'O envio de e-mails não está configurado. Peça ao administrador para redefinir sua senha em Usuários.', `<a href="${origem}">Voltar para o login</a>`);
    mostrar('#form-pedir');
    setTimeout(() => $('#form-pedir').identificador.focus(), 50);
  }

  $('#form-pedir').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; $('#pedir-erro').textContent = '';
    const btn = f.querySelector('button'); btn.disabled = true;
    try {
      const r = await api('/api/senha/esqueci', { identificador: f.identificador.value });
      $('#enviado-msg').textContent = r.mensagem; mostrar('#enviado');
    } catch (err) { $('#pedir-erro').textContent = err.message; }
    finally { btn.disabled = false; }
  };

  $('#form-nova').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; $('#nova-erro').textContent = '';
    if (f.nova.value !== f.repetir.value) return ($('#nova-erro').textContent = 'As senhas não conferem');
    const btn = f.querySelector('button'); btn.disabled = true;
    try {
      await api('/api/senha/redefinir', { token, nova: f.nova.value });
      aviso('Senha alterada', 'Sua nova senha já vale. Entre novamente com ela.', `<a href="/admin">Ir para a administração</a> · <a href="/painel.html">Ir para o painel</a>`);
    } catch (err) { $('#nova-erro').textContent = err.message; }
    finally { btn.disabled = false; }
  };

  iniciar();
})();
