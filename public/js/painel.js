// Comportamento da página painel.html.
(() => {
  const filaEl = document.getElementById('fila');
  const elementos = new Map(); // id -> elemento do item
  let audio = null, primeiraCarga = true;
  let eu = null, fonte = null;
  // Aberto dentro da administração (iframe): "Administração" fecha a camada; fora dela, abre /admin
  const embutido = window.parent !== window;
  // Dentro do admin: avisa cada clique para a janela do SIPRE voltar à tela cheia (se alguém saiu com Esc/F11)
  if (embutido) document.addEventListener('pointerdown', () => window.parent.postMessage('sipre:clique', location.origin), true);
  const temAdmin = () => !!eu && eu.permissoes.some((p) => !p.startsWith('painel.') && p !== 'licencas.tokens');
  const podeEntregar = () => !!eu && eu.permissoes.includes('painel.entregar');

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const iniciais = (n) => esc(String(n || '?').split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase());
  const foto = (arq, nome) => arq
    ? `<img class="foto" src="/fotos/${encodeURIComponent(arq)}" alt="${esc(nome)}" loading="lazy" data-fallback="iniciais" data-ini="${iniciais(nome)}">`
    : `<div class="foto ph">${iniciais(nome)}</div>`;
  const dataLocal = (s) => new Date(String(s).replace(' ', 'T'));
  const hhmm = (s) => dataLocal(s).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  // Situação em relação ao horário do aluno: destaca atrasado e adiantado; marca as entregas (manhã).
  const seloHorario = (f) => {
    const prev = f.horario_previsto || f.saida_prevista;
    const entrega = f.movimento === 'entrega' ? '<span class="selo-mov" title="Passagem antes do meio entre a entrada e a saída do aluno">Entrega</span>' : '';
    const titulo = prev ? ` title="${f.movimento === 'entrega' ? 'Entrada' : 'Saída'} prevista às ${esc(prev)}"` : '';
    if (f.situacao === 'atrasado') return `${entrega}<span class="selo-atraso"${titulo}>${icone('relogio')} Atrasado ${f.diferenca_min ?? f.atraso_min} min</span>`;
    if (f.situacao === 'adiantado') return `${entrega}<span class="selo-adiantado"${titulo}>${icone('relogio')} Adiantado ${-(f.diferenca_min ?? 0)} min</span>`;
    if (!f.situacao && f.atraso_min > 0) return `<span class="selo-atraso"${titulo}>${icone('relogio')} Atrasado ${f.atraso_min} min</span>`;
    return entrega;
  };

  document.getElementById('ativar').innerHTML = `${icone('som')} Ativar som`;

  async function post(url, corpo) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo || {}) });
    if (r.status === 401) { mostrarLogin('Sessão expirada. Entre novamente.'); throw new Error('Sessão expirada'); }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || 'Erro');
  }

  function bip() {
    if (!audio) return;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(880, audio.currentTime); o.frequency.setValueAtTime(1320, audio.currentTime + 0.15);
    g.gain.setValueAtTime(0.25, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.5);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.5);
  }

  function atualizarEspera() {
    const agora = Date.now();
    for (const el of elementos.values()) {
      const min = Math.max(0, Math.floor((agora - dataLocal(el.dataset.chegada)) / 60000));
      const s = el.querySelector('.espera');
      s.innerHTML = `${icone('relogio')} ${min < 1 ? 'agora' : `aguardando há ${min} min`}`;
      s.className = 'espera' + (min >= 10 ? ' longo' : min >= 5 ? ' medio' : '');
    }
    document.getElementById('relogio').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  setInterval(atualizarEspera, 15000);

  // "Já retirado hoje": quem retirou e a que horas (vale só para o dia corrente).
  const quemRetirou = (x) => x.mesmo ? `por este mesmo responsável às ${hhmm(x.em)}` : `por ${esc(x.por)}${x.parentesco ? ` (${esc(x.parentesco)})` : ''} às ${hhmm(x.em)}`;
  const assinaturaRetirado = (f) => f.criancas.map((c) => c.retirado ? `${c.id}:${c.retirado.por}:${c.retirado.em}` : '').join('|');
  // Agrupa por quem retirou: "Ana, Igor: por Carla (Mãe) às 17:01"
  const resumoRetirados = (f) => { const g = new Map(); for (const c of f.criancas.filter((c) => c.retirado)) { const k = quemRetirou(c.retirado); g.set(k, [...(g.get(k) || []), esc(c.nome.split(' ')[0])]); }
    return [...g].map(([k, nomes]) => `${nomes.join(', ')}: ${k}`).join(' · '); };
  const todosRetirados = (f) => f.criancas.length > 0 && f.jaRetirados === f.criancas.length;

  function blocoAlunos(f) {
    const n = f.criancas.length;
    if (!n) return `<div class="sem-vinculo">${icone('alerta')} Nenhum aluno vinculado a este responsável</div>`;
    let aviso = '';
    if (todosRetirados(f)) {
      const unico = n === 1 ? f.criancas[0] : null;
      aviso = `<div class="aviso-retirado" role="alert">${icone('alerta')}<div>${unico ? `${esc(unico.nome.split(' ')[0])} já foi retirado(a) hoje` : `Todos os ${n} alunos já foram retirados hoje`}
        <small>${unico ? quemRetirou(unico.retirado) : resumoRetirados(f)}</small></div></div>`;
    } else if (f.jaRetirados) {
      aviso = `<div class="aviso-retirado" role="alert">${icone('alerta')}<div>${f.jaRetirados === 1 ? '1 aluno já foi retirado' : `${f.jaRetirados} alunos já foram retirados`} hoje
        <small>${resumoRetirados(f)}. Entregue só ${n - f.jaRetirados === 1 ? 'o aluno não marcado' : 'os alunos não marcados'}.</small></div></div>`;
    }
    return `${aviso}<div class="rotulo">${f.movimento === 'entrega' ? 'Veio entregar' : 'Vai retirar'}${n > 1 ? ` <span class="qtd">· ${n} alunos</span>` : ''}</div>
      <div class="criancas${n === 1 ? ' c1' : ''}${n >= 3 ? ' lista' : ''}${n >= 9 ? ' muitos' : ''}">${f.criancas.map((c) => `
      <div class="crianca${c.retirado ? ' retirado' : ''}"${c.retirado ? ` title="Já retirado(a) ${quemRetirou(c.retirado)}"` : ''}>${foto(c.foto, c.nome)}<div class="info"><div class="nome">${esc(c.nome)}</div>${c.retirado
        ? `<div class="selo-retirado">Retirado<span class="hora"> · ${hhmm(c.retirado.em)}</span></div>` : `<div class="turma">${esc(c.turma || 'Sem turma')}</div>`}</div></div>`).join('')}</div>`;
  }

  function aplicarRetirado(el, f) {
    el.classList.toggle('ja-retirado', todosRetirados(f));
    el.classList.toggle('parcial', !!f.jaRetirados && !todosRetirados(f));
    const b = el.querySelector('.btn-entregue');
    b.innerHTML = todosRetirados(f) ? `${icone('check')} Ciente` : `${icone('check')} Entregue`;
    b.title = todosRetirados(f) ? 'Remove da fila (nenhum aluno a entregar)' : '';
  }

  function criarItem(f) {
    const el = document.createElement('section');
    el.className = 'item';
    el.dataset.chegada = f.chegada;
    el.dataset.ret = assinaturaRetirado(f);
    el.dataset.alunos = f.criancas.map((c) => c.id).join(',');
    const r = f.responsavel;
    el.innerHTML = `
      <div class="pos"></div>
      <div class="resp">${foto(r.foto, r.nome)}<div><div class="nome">${esc(r.nome)}</div>${r.parentesco ? `<div class="parentesco">${esc(r.parentesco)}</div>` : ''}</div></div>
      <div class="dir">
        <div class="tempo"><span>Chegou às <b>${hhmm(f.chegada)}</b>${f.dispositivo ? ` · ${esc(f.dispositivo)}` : ''}</span>${seloHorario(f)}<span class="espera"></span></div>
        <div class="alunos">${blocoAlunos(f)}</div>
        <div class="acoes">
          <input class="campo" type="text" maxlength="200" placeholder="Observação (opcional)" value="${esc(f.observacao || '')}">
          <button class="btn btn-primario btn-entregue"></button>
        </div>
      </div>`;
    aplicarRetirado(el, f);
    el._f = f;
    const input = el.querySelector('input');
    const salvarObs = () => { if (input.value !== (input.dataset.salvo ?? (f.observacao || ''))) { input.dataset.salvo = input.value; post(`/api/fila/${f.id}/observacao`, { observacao: input.value }).catch(() => {}); } };
    input.addEventListener('blur', salvarObs);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    el.querySelector('.btn-entregue').onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true;
      // Nenhum aluno a entregar: registra o motivo se a observação estiver vazia.
      const obs = input.value.trim() || (todosRetirados(el._f) ? 'Aluno(s) já retirado(s) anteriormente' : '');
      try { el.classList.add('saindo'); await post(`/api/fila/${f.id}/entregar`, { observacao: obs }); }
      catch (err) { el.classList.remove('saindo'); b.disabled = false; alert('Não foi possível registrar: ' + err.message); }
    };
    return el;
  }

  function renderFila(fila) {
    const ids = new Set(fila.aguardando.map((f) => f.id));
    for (const [id, el] of elementos) if (!ids.has(id)) { el.classList.add('saindo'); setTimeout(() => el.remove(), 320); elementos.delete(id); }
    let novos = 0;
    fila.aguardando.forEach((f, i) => {
      let el = elementos.get(f.id);
      if (!el) {
        el = criarItem(f); elementos.set(f.id, el);
        if (!primeiraCarga) { novos++; el.classList.add('novo'); setTimeout(() => el.classList.remove('novo'), 8000); }
      } else {
        const input = el.querySelector('input');
        if (document.activeElement !== input) { input.value = f.observacao || ''; input.dataset.salvo = input.value; }
        // Outro responsável retirou um aluno enquanto este aguardava (ou vínculos mudaram): redesenha só a lista de alunos.
        const ass = assinaturaRetirado(f), lista = f.criancas.map((c) => c.id).join(',');
        if (el.dataset.ret !== ass || el.dataset.alunos !== lista) {
          el.dataset.ret = ass; el.dataset.alunos = lista; el._f = f;
          el.querySelector('.alunos').innerHTML = blocoAlunos(f); aplicarRetirado(el, f);
        }
      }
      el.querySelector('.pos').textContent = `#${i + 1}`;
      // Mantém a ordem de chegada sem mover nós já posicionados (mover reinicia a animação).
      const alvo = filaEl.children[i];
      if (alvo !== el) filaEl.insertBefore(el, alvo || null);
    });
    const vazio = filaEl.querySelector('.vazio');
    if (!fila.aguardando.length && !vazio) filaEl.insertAdjacentHTML('beforeend', '<div class="vazio"><div class="t-headline">Ninguém aguardando</div><p>Os responsáveis aparecem aqui assim que forem reconhecidos pelo leitor facial.</p></div>');
    if (fila.aguardando.length && vazio) vazio.remove();
    const cont = document.getElementById('contador');
    if (cont.textContent !== String(fila.aguardando.length)) { cont.textContent = fila.aguardando.length; cont.classList.remove('pulo'); void cont.offsetWidth; cont.classList.add('pulo'); }
    renderEntregues(fila.entregues);
    atualizarEspera();
    if (novos) bip();
    primeiraCarga = false;
  }

  function renderEntregues(lista) {
    document.getElementById('entregues').innerHTML = lista.map((f) => `
      <div class="ent">${foto(f.responsavel.foto, f.responsavel.nome)}
        <div><div class="n">${esc(f.responsavel.nome)}</div>
          <div class="h">${esc(f.criancas.map((c) => c.nome.split(' ')[0]).join(', ') || 'Sem alunos')} · ${f.entregue_em ? hhmm(f.entregue_em) : ''}</div>
          ${f.entregue_por_nome ? `<div class="por">Confirmado por ${esc(f.entregue_por_nome)}</div>` : ''}
          ${f.observacao ? `<div class="obs">${icone('nota')}<span>${esc(f.observacao)}</span></div>` : ''}</div>
        ${podeEntregar() ? `<button class="btn btn-secundario btn-icone" data-desfazer="${f.id}" title="Voltar para a fila" aria-label="Voltar para a fila">${icone('desfazer')}</button>` : '<span></span>'}</div>`).join('')
      || '<div class="vazio-lat">Nenhuma entrega ainda.</div>';
  }

  document.getElementById('entregues').addEventListener('click', (e) => {
    const b = e.target.closest('[data-desfazer]');
    if (b && confirm('Voltar este responsável para a fila?')) post(`/api/fila/${b.dataset.desfazer}/desfazer`).catch((err) => alert(err.message));
  });

  function statusLeitor(s) {
    const ok = !!s && s.ativos > 0 && s.conectados === s.ativos;
    document.getElementById('ponto-leitor').classList.toggle('ok', ok);
    const txt = document.getElementById('txt-leitor');
    txt.textContent = !s ? 'Leitores desconectados' : !s.total ? 'Nenhum leitor cadastrado' : !s.ativos ? 'Nenhum leitor ativo' : `Leitores ${s.conectados}/${s.ativos}`;
    txt.parentElement.title = s?.dispositivos?.map((d) => `${d.nome}: ${d.conectado ? 'conectado' : d.situacao}`).join(String.fromCharCode(10)) || '';
  }

  function conectar() {
    fonte?.close();
    const es = fonte = new EventSource('/api/painel/stream');
    const ps = document.getElementById('ponto-servidor'), ts = document.getElementById('txt-servidor');
    es.onopen = () => { ps.classList.add('ok'); ts.textContent = 'Servidor conectado'; };
    es.onerror = async () => {
      ps.classList.remove('ok'); ts.textContent = 'Reconectando'; statusLeitor(null);
      // EventSource não informa o status HTTP: confere se a sessão ainda vale.
      const r = await fetch('/api/eu').catch(() => null);
      if (r && r.status === 401) { es.close(); mostrarLogin('Sessão expirada. Entre novamente.'); }
    };
    es.addEventListener('fila', (e) => renderFila(JSON.parse(e.data)));
    es.addEventListener('leitor', (e) => statusLeitor(JSON.parse(e.data)));
    es.addEventListener('identidade', (e) => aplicarMarca(JSON.parse(e.data), 'Fila de retirada'));
  }

  // Som: depois de ativado uma vez, fica lembrado neste navegador. Ao reabrir o painel o som
  // volta sozinho se o navegador permitir (Chrome/Edge: "Som: Permitir" no cadeado da barra de
  // endereço); se ele ainda exigir um clique, qualquer toque na tela (login, check) já reativa.
  const btnSom = document.getElementById('ativar');
  const lembrar = () => { try { localStorage.setItem('painel-som', '1'); } catch {} };
  const lembrado = () => { try { return localStorage.getItem('painel-som') === '1'; } catch { return false; } };
  function criarAudio() {
    if (audio) return audio;
    audio = new (window.AudioContext || window.webkitAudioContext)();
    audio.onstatechange = atualizarBotaoSom;
    return audio;
  }
  function atualizarBotaoSom() { btnSom.hidden = !!audio && audio.state === 'running'; }
  function destravarSom() {
    if (!lembrado()) return;
    criarAudio().resume().then(atualizarBotaoSom).catch(() => {});
  }
  btnSom.onclick = () => {
    lembrar();
    criarAudio().resume().then(() => { atualizarBotaoSom(); bip(); }).catch(() => {});
  };
  if (lembrado()) {
    criarAudio();
    audio.resume().catch(() => {});
    setTimeout(atualizarBotaoSom, 300);
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) document.addEventListener(ev, destravarSom, { capture: true });
  }

  fetch('/api/senha/disponivel').then((r) => r.json()).then((d) => document.querySelectorAll('[data-esqueci]').forEach((el) => { el.hidden = !d.disponivel; })).catch(() => {});
  function mostrarLogin(msg = '') {
    fonte?.close(); fonte = null; eu = null;
    document.getElementById('tela-login').hidden = false;
    document.getElementById('login-erro').textContent = msg;
    setTimeout(() => document.getElementById('login-usuario').focus(), 50);
  }

  function mostrarUsuario() {
    const voltar = embutido || temAdmin()
      ? `<button class="btn btn-secundario" id="btn-voltar-admin" title="Voltar à administração">${icone('voltar')} Administração</button>` : '';
    document.getElementById('usuario').innerHTML = `${icone('usuario')}<span>${esc(eu.nome)}</span>${voltar}
      ${embutido ? '' : `<button class="btn btn-terciario" id="btn-sair" title="Sair">${icone('sair')} Sair</button>`}`;
    const bv = document.getElementById('btn-voltar-admin');
    if (bv) bv.onclick = () => (embutido ? window.parent.postMessage('sipre:fechar-painel', location.origin) : location.assign('/admin'));
    const bs = document.getElementById('btn-sair');
    if (bs) bs.onclick = async () => { await fetch('/api/logout', { method: 'POST' }).catch(() => {}); mostrarLogin(); };
    document.body.classList.toggle('so-leitura', !podeEntregar());
  }

  async function iniciarSessao() {
    const r = await fetch('/api/eu');
    if (r.status === 401) return mostrarLogin();
    eu = await r.json();
    if (eu.trocarSenha) { document.getElementById('tela-login').hidden = true; await exigirTrocaSenha(eu); eu = await (await fetch('/api/eu')).json(); }
    if (!eu.permissoes.includes('painel.ver')) return mostrarLogin(`O perfil ${eu.perfil} não tem acesso ao painel.`);
    document.getElementById('tela-login').hidden = true;
    mostrarUsuario();
    // Recria a fila com as permissões do usuário atual
    for (const el of elementos.values()) el.remove();
    elementos.clear();
    renderFila({ aguardando: [], entregues: [] });
    primeiraCarga = true; // a primeira fila vinda do servidor não toca som nem destaca
    conectar();
  }

  document.getElementById('form-login').onsubmit = async (e) => {
    e.preventDefault();
    const erro = document.getElementById('login-erro'); erro.textContent = '';
    const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: document.getElementById('login-usuario').value, senha: document.getElementById('login-senha').value }) });
    if (!r.ok) { erro.textContent = (await r.json().catch(() => ({}))).erro || 'Falha no login'; return; }
    document.getElementById('login-senha').value = '';
    iniciarSessao();
  };

  fetch('/api/identidade').then((r) => r.json()).then((i) => aplicarMarca(i, 'Fila de retirada')).catch(() => {});
  iniciarSessao();
})();
