// Comportamento da página licenciador.html.
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtD = (s) => s ? s.slice(0, 10).split('-').reverse().join('/') : '';
  const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), 2500); };

  async function api(metodo, url, corpo) {
    const r = await fetch(url, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && url !== '/api/login') { mostrarLogin(); throw new Error('Sessão expirada'); }
    if (!r.ok) throw new Error(j.erro || 'Erro ' + r.status);
    return j;
  }

  async function copiar(texto) {
    try { await navigator.clipboard.writeText(texto); }
    catch { const ta = Object.assign(document.createElement('textarea'), { value: texto }); document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    toast('Copiado');
  }

  function mostrarLogin(msg = '') {
    $('#app').hidden = true; $('#tela-login').hidden = false; $('#login-erro').textContent = msg;
    setTimeout(() => $('#login-usuario').focus(), 50);
  }

  const vazioTd = (n, msg) => `<tr><td colspan="${n}" style="text-align:center;color:var(--ink-muted);padding:24px">${msg}</td></tr>`;
  let principal = false; // licenciador principal (acesso total) × gerador de tokens (só gera)
  async function historico() {
    const lista = await api('GET', '/api/licenciador/tokens');
    $('#historico').innerHTML = `<tr><th>Token</th><th>Cliente</th><th>Vencimento</th>${principal ? '<th>Gerado por</th>' : ''}<th>Gerado em</th><th></th></tr>`
      + (lista.map((t) => `<tr><td><code>${esc(t.id)}</code>${amarracao(t) ? `<div class="sub">${amarracao(t)}</div>` : ''}${t.utilizado_aqui ? ' <span class="selo">inserido nesta instalação</span>' : ''}${t.revogado ? ' <span class="selo selo-erro">revogado</span>' : ''}</td>
          <td>${esc(t.cliente || '—')}</td><td>${fmtD(t.vencimento)}</td>${principal ? `<td class="sub">${esc(t.gerado_por_nome || 'Licenciador')}</td>` : ''}<td class="sub">${esc(t.gerado_em)}</td>
          <td class="acoes"><button class="btn btn-secundario" data-copiar="${esc(t.token)}">Copiar</button>
            ${principal && !t.revogado ? `<button class="btn btn-perigo" data-revogar="${esc(t.id)}">Revogar</button>` : ''}</td></tr>`).join('')
      || vazioTd(principal ? 6 : 5, 'Nenhum token gerado ainda.'));
  }

  // ---------- Geradores de tokens ----------
  async function geradores() {
    const lista = await api('GET', '/api/licenciador/geradores');
    $('#geradores').innerHTML = `<tr><th>Nome</th><th>Login</th><th>Situação</th><th>Tokens gerados</th><th>Último acesso</th><th></th></tr>`
      + (lista.map((g) => `<tr><td><b style="font-weight:600">${esc(g.nome)}</b></td><td>${esc(g.login)}</td>
          <td>${g.ativo ? '<span class="selo selo-ok">Ativo</span>' : '<span class="selo selo-erro">Inativo</span>'}</td>
          <td>${g.tokens}</td><td class="sub">${esc(g.ultimo_acesso || 'Nunca')}</td>
          <td class="acoes"><button class="btn btn-secundario" data-ger-ativo="${g.id}" data-ativo="${g.ativo}">${g.ativo ? 'Inativar' : 'Ativar'}</button>
            <button class="btn btn-secundario" data-ger-senha="${g.id}">Nova senha</button>
            <button class="btn btn-perigo" data-ger-excluir="${g.id}" data-nome="${esc(g.nome)}">Excluir</button></td></tr>`).join('')
      || vazioTd(6, 'Nenhum gerador de tokens cadastrado.'));
    window._geradores = lista;
  }
  $('#form-gerador').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; $('#gerador-erro').textContent = '';
    try { await api('POST', '/api/licenciador/geradores', { nome: f.nome.value, login: f.login.value, senha: f.senha.value }); f.reset(); toast('Gerador criado'); geradores(); }
    catch (err) { $('#gerador-erro').textContent = err.message; }
  };
  document.addEventListener('click', async (e) => {
    const g = (sel) => e.target.closest(sel);
    const dados = (id) => (window._geradores || []).find((x) => x.id === Number(id));
    try {
      if (g('[data-ger-ativo]')) {
        const b = g('[data-ger-ativo]'), x = dados(b.dataset.gerAtivo);
        await api('PUT', `/api/licenciador/geradores/${x.id}`, { nome: x.nome, login: x.login, ativo: !x.ativo });
        toast(x.ativo ? 'Gerador inativado (sessões encerradas)' : 'Gerador ativado'); geradores();
      } else if (g('[data-ger-senha]')) {
        const x = dados(g('[data-ger-senha]').dataset.gerSenha);
        const senha = prompt(`Nova senha para ${x.nome} (mín. 8 caracteres). Ele troca no próximo acesso:`);
        if (!senha) return;
        await api('PUT', `/api/licenciador/geradores/${x.id}`, { nome: x.nome, login: x.login, ativo: !!x.ativo, senha });
        toast('Senha redefinida');
      } else if (g('[data-ger-excluir]')) {
        const b = g('[data-ger-excluir]');
        if (!confirm(`Excluir o gerador ${b.dataset.nome}? Os tokens que ele gerou continuam válidos.`)) return;
        await api('DELETE', `/api/licenciador/geradores/${b.dataset.gerExcluir}`); toast('Gerador excluído'); geradores();
      }
    } catch (err) { toast(err.message); }
  });

  const SIT = { disponivel: '<span class="selo selo-ok">Disponível</span>', em_uso: '<span class="selo">Em uso</span>',
    vencida: '<span class="selo selo-erro">Vencida</span>', revogada: '<span class="selo selo-erro">Revogada</span>',
    outra_instalacao: '<span class="selo selo-erro">Outra instalação</span>' };
  const amarracao = (l) => [l.instalacao ? `máquina ${esc(l.instalacao)}` : '', l.serie ? `leitor ${esc(l.serie)}` : ''].filter(Boolean).join(' · ');
  async function licencas() {
    const r = await api('GET', '/api/licenciador/licencas');
    $('#lic-instalacao').innerHTML = `<tr><th>Licença</th><th>Vencimento</th><th>Situação</th><th>Dispositivo</th><th>Inserida em</th><th></th></tr>`
      + (r.licencas.map((l) => `<tr><td><code>${esc(l.id)}</code>${l.cliente ? `<div class="sub">${esc(l.cliente)}</div>` : ''}${amarracao(l) ? `<div class="sub">${amarracao(l)}</div>` : ''}</td>
          <td>${fmtD(l.vencimento)}</td><td>${SIT[l.situacao] || ''}</td><td>${esc(l.dispositivo || '—')}</td><td class="sub">${esc(l.inserido_em)}</td>
          <td class="acoes">${l.situacao === 'revogada' ? '' : `<button class="btn btn-perigo" data-revogar="${esc(l.id)}" data-disp="${esc(l.dispositivo || '')}">Revogar</button>`}</td></tr>`).join('')
      || vazioTd(6, 'Nenhum token inserido nesta instalação.'));
    $('#lic-revogadas').innerHTML = `<tr><th>Token</th><th>Cliente</th><th>Vencimento</th><th>Motivo</th><th>Revogado em</th><th></th></tr>`
      + (r.revogadas.map((v) => `<tr><td><code>${esc(v.id)}</code></td><td>${esc(v.cliente || '—')}</td><td>${fmtD(v.vencimento) || '—'}</td>
          <td>${esc(v.motivo || '—')}</td><td class="sub">${esc(v.revogado_em)}</td>
          <td class="acoes"><button class="btn btn-secundario" data-reativar="${esc(v.id)}">Desfazer</button></td></tr>`).join('')
      || vazioTd(6, 'Nenhum token revogado.'));
  }

  // ---------- SMTP ----------
  async function carregarSmtp() {
    const c = await api('GET', '/api/licenciador/smtp');
    const f = $('#form-smtp');
    for (const k of ['host', 'porta', 'seguranca', 'usuario', 'remetenteEmail', 'remetenteNome', 'urlSistema', 'manterAtivaPara']) f[k].value = c[k] ?? '';
    f.senha.value = '';
    f.senha.placeholder = c.temSenha ? '•••••••• (salva)' : 'cole a chave SMTP';
    $('#smtp-senha-dica').textContent = c.temSenha ? 'em branco = manter' : '';
    $('#smtp-estado').innerHTML = c.configurado ? '<span class="selo selo-ok">Configurado</span>' : '<span class="selo">Não configurado</span>';
    mostrarManterAtiva(c.manterAtiva);
  }
  const dataHora = (s) => s ? new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  function mostrarManterAtiva(m) {
    const el = $('#smtp-manter');
    if (!m || !m.ativo) { el.innerHTML = '<span class="selo">Envio semanal desligado</span><span>Configure o SMTP e informe o e-mail acima para manter a chave ativa.</span>'; return; }
    el.innerHTML = `<span class="selo ${m.ultimoErro && (!m.ultimoOk || m.ultimaTentativa > m.ultimoOk) ? 'selo-erro' : 'selo-ok'}">Envio semanal ativo</span>
      <span>Para <b>${esc(m.para)}</b> · último envio: <b>${m.ultimoOk ? dataHora(m.ultimoOk) : 'nenhum'}</b> · próximo: <b>${Date.parse(m.proximo) <= Date.now() ? 'em até 1 hora' : dataHora(m.proximo)}</b></span>
      ${m.ultimoErro && (!m.ultimoOk || m.ultimaTentativa > m.ultimoOk) ? `<span class="erro-txt" style="flex-basis:100%">Última tentativa falhou (${dataHora(m.ultimaTentativa)}): ${esc(m.ultimoErro)} — nova tentativa em até 6 h.</span>` : ''}
      <button class="btn btn-secundario" type="button" id="smtp-manter-agora">Enviar agora</button>`;
    $('#smtp-manter-agora').onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Enviando…';
      try { const c = await api('POST', '/api/licenciador/smtp/manter-ativa'); toast('E-mail semanal enviado'); mostrarManterAtiva(c.manterAtiva); }
      catch (err) { toast(err.message); await carregarSmtp(); }
    };
  }
  const PORTA_PADRAO = { starttls: 587, ssl: 465 };
  $('#form-smtp').seguranca.onchange = (e) => { const f = $('#form-smtp'); if (PORTA_PADRAO[e.target.value] && [587, 465, 2525].includes(Number(f.porta.value))) f.porta.value = PORTA_PADRAO[e.target.value]; };
  $('#form-smtp').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; $('#smtp-erro').textContent = '';
    try {
      await api('PUT', '/api/licenciador/smtp', { host: f.host.value, porta: Number(f.porta.value), seguranca: f.seguranca.value, usuario: f.usuario.value,
        senha: f.senha.value || undefined, remetenteEmail: f.remetenteEmail.value, remetenteNome: f.remetenteNome.value, urlSistema: f.urlSistema.value, manterAtivaPara: f.manterAtivaPara.value });
      toast('Configuração de e-mail salva'); await carregarSmtp();
    } catch (err) { $('#smtp-erro').textContent = err.message; }
  };
  $('#smtp-testar').onclick = async (e) => {
    const btn = e.currentTarget; $('#smtp-teste-erro').textContent = '';
    btn.disabled = true; btn.textContent = 'Enviando…';
    try { await api('POST', '/api/licenciador/smtp/testar', { para: $('#smtp-teste-para').value.trim() }); toast('E-mail de teste enviado'); }
    catch (err) { $('#smtp-teste-erro').textContent = err.message; }
    finally { btn.disabled = false; btn.textContent = 'Enviar teste'; }
  };

  async function revogar(dados, aviso) {
    if (!confirm(aviso)) return false;
    const r = await api('POST', '/api/licenciador/revogar', dados);
    toast(r.dispositivo ? `Token revogado. O dispositivo "${r.dispositivo}" foi desligado.` : 'Token revogado');
    await Promise.all([licencas(), historico()]);
    return true;
  }
  $('#form-revogar').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; $('#revogar-erro').textContent = '';
    const alvo = f.alvo.value.trim();
    const dados = /^CA[12]-/i.test(alvo) ? { token: alvo, motivo: f.motivo.value } : { id: alvo, motivo: f.motivo.value };
    try { if (await revogar(dados, 'Revogar este token nesta instalação?')) f.reset(); }
    catch (err) { $('#revogar-erro').textContent = err.message; }
  };

  async function iniciar() {
    const r = await fetch('/api/eu');
    if (r.status === 401) return mostrarLogin();
    let eu = await r.json();
    if (eu.trocarSenha) { $('#tela-login').hidden = true; await exigirTrocaSenha(eu); eu = await (await fetch('/api/eu')).json(); }
    principal = eu.permissoes.includes('licencas.gerar');
    if (!principal && !eu.permissoes.includes('licencas.tokens')) return mostrarLogin('Este usuário não tem acesso ao licenciamento.');
    $('#tela-login').hidden = true; $('#app').hidden = false;
    document.querySelectorAll('[data-so-licenciador]').forEach((s) => { s.hidden = !principal; });
    $('.topo h1').textContent = principal ? 'Licenciamento de dispositivos' : 'Geração de tokens';
    $('.topo .usuario').innerHTML = `${botaoTema()} ${principal || eu.permissoes.some((p) => !p.startsWith('licencas.')) ? '<a class="btn btn-terciario" href="/admin">Administração</a>' : ''} ${icone('usuario')} ${esc(eu.nome)} <button class="btn btn-terciario" id="sair">${icone('sair')} Sair</button>`;
    $('#sair').onclick = async () => { await fetch('/api/logout', { method: 'POST' }); mostrarLogin(); };
    const f = $('#form-gerar');
    if (!f.vencimento.value) { const d = new Date(); d.setFullYear(d.getFullYear() + 1); f.vencimento.value = d.toLocaleDateString('sv-SE'); }
    f.vencimento.min = new Date().toLocaleDateString('sv-SE');
    if (!principal) { await historico(); $('#historico').closest('section').querySelector('h2').textContent = 'Tokens gerados por você'; return; }
    await Promise.all([historico(), licencas(), carregarSmtp(), geradores(), carregarRedefinir(), infoLicenciamento()]);
    await carregarBackupsPasta();
  }

  /** Instalação de escola (só chave pública): não gera tokens — mostra o código para pedir ao fornecedor. */
  async function infoLicenciamento() {
    const i = await api('GET', '/api/licenciador/info');
    const f = $('#form-gerar');
    let aviso = $('#sem-gerar');
    if (!aviso) { aviso = Object.assign(document.createElement('div'), { id: 'sem-gerar', className: 'sem-gerar' }); f.before(aviso); }
    f.hidden = !i.podeGerar; aviso.hidden = i.podeGerar;
    aviso.innerHTML = `Esta é uma instalação de <b>escola</b>: ela confere tokens, mas não gera (a chave privada fica só com o fornecedor).
      Gere o token na sua instalação ou com <code>npm run licenca:token</code>.<br>Código desta instalação: <code>${esc(i.instalacao)}</code>
      <button type="button" class="btn btn-terciario" data-copiar="${esc(i.instalacao)}">Copiar</button>`;
  }

  async function carregarBackupsPasta() {
    try {
      const r = await api('GET', '/api/licenciador/backups');
      $('#pasta-bk').textContent = `(${r.pasta})`;
      $('#form-importar').backupPasta.innerHTML = r.backups.map((b) => `<option value="${esc(b.arquivo)}">${esc(b.arquivo)} · ${new Date(b.criadoEm).toLocaleString('pt-BR')}</option>`).join('')
        || '<option value="">Nenhum backup na pasta</option>';
    } catch {}
  }

  // ---------- Redefinir banco de dados ----------
  async function carregarRedefinir() {
    const r = await api('GET', '/api/licenciador/redefinir');
    $('#redef-frase').textContent = r.frase;
    const n = (v, um, varios) => `<b>${v}</b> ${v === 1 ? um : varios}`;
    $('#redef-apagar').innerHTML = [n(r.usuarios, 'usuário da escola', 'usuários da escola') + ' e perfis personalizados', n(r.turmas, 'turma', 'turmas'), n(r.alunos, 'aluno', 'alunos'),
      n(r.responsaveis, 'responsável', 'responsáveis'), n(r.funcionarios, 'funcionário', 'funcionários'), 'Vínculos e fotos',
      `Histórico: ${n(r.acessos, 'acesso', 'acessos')} e ${n(r.retiradas, 'retirada', 'retiradas')}`].map((x) => `<li>${x}</li>`).join('');
  }
  const fr = $('#form-redefinir');
  const liberarRedefinir = () => { $('#btn-redefinir').disabled = !(fr.senha.value && fr.confirmacao.value.trim().toUpperCase() === $('#redef-frase').textContent); };
  fr.senha.oninput = liberarRedefinir; fr.confirmacao.oninput = liberarRedefinir;
  fr.onsubmit = async (e) => {
    e.preventDefault(); $('#redef-erro').textContent = ''; $('#redef-res').innerHTML = '';
    if (!confirm('Redefinir o banco de dados? Usuários, turmas, alunos, responsáveis, funcionários e todo o histórico serão APAGADOS. Esta ação não pode ser desfeita (só restaurando um backup).')) return;
    const btn = $('#btn-redefinir'); btn.disabled = true; btn.textContent = 'Redefinindo…';
    try {
      const r = await api('POST', '/api/licenciador/redefinir', { senha: fr.senha.value, confirmacao: fr.confirmacao.value, removerDispositivos: fr.removerDispositivos.checked });
      fr.reset();
      const a = r.apagados;
      $('#redef-res').innerHTML = `<div class="resultado"><b>Banco de dados redefinido.</b>
        <ul><li>Usuários: ${a.usuarios}</li><li>Turmas: ${a.turmas}</li><li>Alunos: ${a.alunos}</li><li>Responsáveis: ${a.responsaveis}</li><li>Funcionários: ${a.funcionarios}</li>
        <li>Acessos: ${a.acessos} · Retiradas: ${a.retiradas}</li>${r.dispositivosRemovidos ? `<li>Dispositivos removidos: ${r.dispositivosRemovidos}</li>` : ''}</ul>
        ${r.backup ? `<div style="margin-top:6px">Backup de segurança do estado anterior: <code>${esc(r.backup)}</code></div>` : ''}
        ${r.avisoBackup ? `<div class="erro-txt" style="margin-top:6px">${esc(r.avisoBackup)}</div>` : ''}
        <div style="margin-top:6px">A escola entra agora com o usuário <b>admin</b> e a senha inicial do config.json.</div></div>`;
      toast('Banco de dados redefinido');
      await Promise.all([carregarRedefinir(), licencas()]);
    } catch (err) { $('#redef-erro').textContent = err.message; }
    finally { btn.textContent = 'Redefinir banco de dados'; liberarRedefinir(); }
  };

  const base64Utf8 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  const fi = $('#form-importar');
  fi.querySelectorAll('[name=origem]').forEach((r) => r.onchange = () => fi.querySelectorAll('[data-origem]').forEach((el) => { el.hidden = el.dataset.origem !== fi.origem.value; }));
  fi.onsubmit = async (e) => {
    e.preventDefault(); $('#importar-erro').textContent = ''; $('#importar-res').innerHTML = '';
    const daPasta = fi.origem.value === 'pasta';
    const arquivo = fi.arquivo.files[0];
    if (!daPasta && !arquivo) return ($('#importar-erro').textContent = 'Selecione o arquivo de backup');
    if (daPasta && !fi.backupPasta.value) return ($('#importar-erro').textContent = 'Nenhum backup na pasta');
    if (!confirm('Importar este backup? TODOS os dados atuais serão substituídos. Um backup de segurança será gerado antes.')) return;
    const btn = $('#btn-importar'); btn.disabled = true; btn.textContent = 'Importando…';
    try {
      const url = '/api/licenciador/importar' + (daPasta ? `?arquivo=${encodeURIComponent(fi.backupPasta.value)}` : '');
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Senha-Backup': base64Utf8(fi.senha.value) },
        body: daPasta ? undefined : await arquivo.arrayBuffer() });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || 'Falha ao importar');
      fi.reset(); fi.querySelectorAll('[data-origem]').forEach((el) => { el.hidden = el.dataset.origem !== 'arquivo'; });
      const itens = Object.entries(j.resumo || {}).filter(([t]) => ['responsaveis', 'alunos', 'turmas', 'usuarios', 'dispositivos', 'licencas', 'eventos', 'fila_retirada'].includes(t))
        .map(([t, n]) => `<li>${esc({ responsaveis: 'Responsáveis e funcionários', alunos: 'Alunos', turmas: 'Turmas', usuarios: 'Usuários', dispositivos: 'Dispositivos', licencas: 'Licenças', eventos: 'Acessos', fila_retirada: 'Retiradas' }[t])}: ${n}</li>`).join('');
      $('#importar-res').innerHTML = `<div class="resultado"><b>Backup importado.</b> Gerado em ${new Date(j.criadoEm).toLocaleString('pt-BR')}${j.escola ? ` · ${esc(j.escola)}` : ''}.
        <ul>${itens}</ul>${j.backupSeguranca ? `<div style="margin-top:6px">Backup de segurança do estado anterior: <code>${esc(j.backupSeguranca)}</code></div>` : ''}
        <div style="margin-top:6px">Todas as sessões foram encerradas. Entre novamente.</div></div>`;
      setTimeout(() => mostrarLogin('Backup importado. Entre novamente.'), 6000);
    } catch (err) { $('#importar-erro').textContent = err.message; }
    finally { btn.disabled = false; btn.textContent = 'Importar'; }
  };

  $('#form-login').onsubmit = async (e) => {
    e.preventDefault(); $('#login-erro').textContent = '';
    try { await api('POST', '/api/login', { login: $('#login-usuario').value, senha: $('#login-senha').value }); $('#login-senha').value = ''; iniciar(); }
    catch (err) { $('#login-erro').textContent = err.message; }
  };

  document.querySelectorAll('[data-meses]').forEach((b) => b.onclick = () => {
    const d = new Date(); d.setMonth(d.getMonth() + Number(b.dataset.meses)); $('#form-gerar').vencimento.value = d.toLocaleDateString('sv-SE');
  });

  $('#form-gerar').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; $('#gerar-erro').textContent = '';
    try {
      const tokens = await api('POST', '/api/licenciador/tokens', { cliente: f.cliente.value, quantidade: Number(f.quantidade.value), vencimento: f.vencimento.value,
        instalacao: f.instalacao.value, serie: f.serie.value });
      $('#gerados').innerHTML = `<h3 class="t-card-title" style="margin:var(--s-lg) 0 var(--s-xs)">${tokens.length} token(s) gerado(s), válidos até ${fmtD(tokens[0].vencimento)}${amarracao(tokens[0]) ? ' · ' + amarracao(tokens[0]) : ''}</h3>`
        + tokens.map((t) => `<div class="token"><code>${esc(t.token)}</code><button class="btn btn-secundario" data-copiar="${esc(t.token)}">Copiar</button></div>`).join('')
        + (tokens.length > 1 ? `<div style="display:flex;justify-content:flex-end;margin-top:var(--s-sm)"><button class="btn btn-primario" data-copiar="${esc(tokens.map((t) => t.token).join('\n'))}">Copiar todos</button></div>` : '');
      historico();
    } catch (err) { $('#gerar-erro').textContent = err.message; }
  };

  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copiar]'); if (b) return copiar(b.dataset.copiar);
    const rv = e.target.closest('[data-revogar]');
    if (rv) {
      const motivo = prompt(`Revogar o token ${rv.dataset.revogar}${rv.dataset.disp ? ` (em uso no dispositivo "${rv.dataset.disp}")` : ''}?\n\nMotivo (opcional):`, '');
      if (motivo === null) return;
      try { await revogar({ id: rv.dataset.revogar, motivo }, 'Confirmar a revogação? O token deixa de valer nesta instalação.'); } catch (err) { toast(err.message); }
      return;
    }
    const ra = e.target.closest('[data-reativar]');
    if (ra && confirm(`Desfazer a revogação do token ${ra.dataset.reativar}? Ele volta a valer (se ainda não venceu).`)) {
      try { await api('DELETE', `/api/licenciador/revogar/${encodeURIComponent(ra.dataset.reativar)}`); toast('Revogação desfeita'); await Promise.all([licencas(), historico()]); }
      catch (err) { toast(err.message); }
    }
  });
  iniciar();
})();
