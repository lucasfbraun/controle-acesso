// Comportamento da página painel.html.
(() => {
  const duracao = (m) => { m = Math.abs(Math.round(Number(m) || 0)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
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
  // Situação em relação ao horário do aluno: destaca atrasado e adiantado.
  const seloHorario = (f) => {
    const prev = f.horario_previsto || f.saida_prevista;
    const titulo = prev ? ` title="${f.movimento === 'entrega' ? 'Entrada' : 'Saída'} prevista às ${esc(prev)}"` : '';
    if (f.situacao === 'atrasado') return `<span class="selo-atraso"${titulo}>${icone('relogio')} Atrasado ${duracao(f.diferenca_min ?? f.atraso_min)}</span>`;
    if (f.situacao === 'adiantado') return `<span class="selo-adiantado"${titulo}>${icone('relogio')} Adiantado ${duracao(f.diferenca_min ?? 0)}</span>`;
    if (!f.situacao && f.atraso_min > 0) return `<span class="selo-atraso"${titulo}>${icone('relogio')} Atrasado ${duracao(f.atraso_min)}</span>`;
    return '';
  };

  // Fora do horário (atrasado/adiantado): o card inteiro chama atenção (borda vermelha, faixa no topo, chacoalhada ao chegar).
  const situacaoForaHorario = (f) => f.situacao === 'atrasado' || f.situacao === 'adiantado' ? f.situacao : (!f.situacao && f.atraso_min > 0 ? 'atrasado' : '');
  const assinaturaHorario = (f) => `${situacaoForaHorario(f)}|${f.diferenca_min ?? f.atraso_min ?? ''}|${f.horario_previsto || f.saida_prevista || ''}`;
  const faixaHorario = (f) => {
    const sit = situacaoForaHorario(f);
    if (!sit) return '';
    const min = sit === 'atrasado' ? (f.diferenca_min ?? f.atraso_min) : Math.abs(f.diferenca_min ?? 0);
    const prev = f.horario_previsto || f.saida_prevista;
    const onde = f.movimento === 'entrega' ? 'entrada prevista' : 'saída prevista';
    return `<div class="faixa-horario" role="status">${icone('relogio')}<b>${sit === 'atrasado' ? 'ATRASADO' : 'ADIANTADO'} ${duracao(min)}</b>${prev ? `<span>${onde} às ${esc(prev)}</span>` : ''}</div>`;
  };

  // ---- Recados do aluno (observação da entrada, secretaria, itens para devolver) ----
  const CAT = { remedio: 'Remédio', objeto: 'Objeto', documento: 'Documento', outro: 'Outro' };
  const hojeTxt = () => new Date().toLocaleDateString('sv-SE');
  const quando = (s) => (String(s).slice(0, 10) === hojeTxt() ? hhmm(s) : `${s.slice(8, 10)}/${s.slice(5, 7)} ${hhmm(s)}`);
  const rotuloRecado = (r) => (r.tipo === 'item' ? `Devolver · ${CAT[r.categoria] || 'Item'}` : r.origem === 'entrada' ? 'Obs. da entrada' : 'Recado');
  function linhaRecado(r, f, registrado) {
    const varios = f.criancas.length > 1;
    const aluno = varios ? `<b>${r.nomes.map((n) => esc(String(n || '').split(' ')[0])).join(', ')}:</b> ` : '';
    const ids = r.ids.join(',');
    const autor = r.criado_por_nome ? ` · ${esc(r.criado_por_nome)}` : '';
    let acoes = '';
    if (registrado) acoes = podeEntregar() ? `<button type="button" class="btn btn-terciario" data-rec-remover="${ids}" title="Registrado por engano">Remover</button>` : '';
    else if (f.movimento === 'entrega') acoes = '';
    else if (podeEntregar() && r.tipo === 'item') acoes = `<button type="button" class="btn btn-secundario" data-rec="${ids}" data-acao-rec="devolvido">${icone('check')} Devolvido</button>
      <button type="button" class="btn btn-terciario" data-rec="${ids}" data-acao-rec="nao_devolvido">Não devolvido</button>`;
    else if (podeEntregar() && r.conferir) acoes = `<label class="rec-check"><input type="checkbox" data-rec="${ids}" data-acao-rec="conferido"> Li e conferi</label>`;
    return `<div class="rec rec-${r.tipo}${r.exige && f.movimento !== 'entrega' ? ' exige' : ''}">
      <span class="rec-tag">${r.tipo === 'item' ? icone('alerta') : icone('nota')} ${rotuloRecado(r)}</span>
      <div class="rec-txt">${aluno}${esc(r.texto)} <small>${quando(r.criado_em)}${autor}${!registrado && f.movimento === 'entrega' && (r.tipo === 'item' || r.conferir) ? ' · conferir na saída' : !registrado && r.conferir && r.tipo === 'aviso' ? ' · conferir na saída' : ''}</small></div>
      ${acoes ? `<div class="rec-acoes">${acoes}</div>` : ''}</div>`;
  }
  // O mesmo recado para vários alunos do card (ex.: observação da entrada dos irmãos) vira uma linha só.
  function agrupar(lista) {
    const grupos = new Map();
    for (const r of lista) {
      const k = [r.tipo, r.categoria, String(r.texto || '').trim().toLowerCase(), r.conferir, r.status, r.exige ? 1 : 0].join('|');
      const g = grupos.get(k);
      if (g) { g.ids.push(r.id); g.nomes.push(r.aluno); } else grupos.set(k, { ...r, ids: [r.id], nomes: [r.aluno] });
    }
    return [...grupos.values()];
  }
  function blocoRecados(f) {
    const recados = agrupar(f.recados || []), registrados = agrupar(f.registrados || []);
    if (!recados.length && !registrados.length) return '';
    const nPend = f.pendentes ? recados.filter((r) => r.exige).length || f.pendentes : 0;
    const pend = nPend ? `<span class="rec-pend">${nPend === 1 ? '1 para conferir' : `${nPend} para conferir`}</span>` : '';
    return `<div class="recados${f.pendentes ? ' pendente' : ''}">
      ${recados.length ? `<div class="rec-titulo">${icone('nota')} Recados ${pend}</div>${recados.map((r) => linhaRecado(r, f, false)).join('')}` : ''}
      ${registrados.length ? `<div class="rec-titulo rec-sub">Registrado nesta entrega (aparece na saída)</div>${registrados.map((r) => linhaRecado(r, f, true)).join('')}` : ''}</div>`;
  }
  const assinaturaRecados = (f) => JSON.stringify([(f.recados || []).map((r) => [r.id, r.status]), (f.registrados || []).map((r) => r.id), f.pendentes, f.criancas.length]);

  document.getElementById('ativar').innerHTML = `${icone('som')} Ativar som`;

  async function del(url) {
    const r = await fetch(url, { method: 'DELETE' });
    if (r.status === 401) { mostrarLogin('Sessão expirada. Entre novamente.'); throw new Error('Sessão expirada'); }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || 'Erro');
  }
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
      s.innerHTML = `${icone('relogio')} ${min < 1 ? 'agora' : `aguardando há ${duracao(min)}`}`;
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
        ? `<div class="selo-retirado">Retirado<span class="hora"> · ${hhmm(c.retirado.em)}</span></div>` : `<div class="turma">${esc(c.turma || 'Sem turma')}</div>${c.contraturno ? `<div class="ct-tag" title="Turma principal: ${esc(c.turma_principal || '')}">Contraturno · turma ${esc(c.turma_principal || '')}</div>` : ''}`}</div></div>`).join('')}</div>`;
  }

  function aplicarRetirado(el, f) {
    el.classList.toggle('ja-retirado', todosRetirados(f));
    el.classList.toggle('parcial', !!f.jaRetirados && !todosRetirados(f));
    el.classList.toggle('com-pendencia', !!f.pendentes);
    const b = el.querySelector('.btn-entregue');
    if (f.pendentes) {
      b.innerHTML = `${icone('alerta')} Confira os recados`; b.disabled = true;
      b.title = 'Marque "Li e conferi" ou "Devolvido/Não devolvido" em cada recado para liberar a entrega';
      return;
    }
    if (!el.classList.contains('saindo')) b.disabled = false;
    b.innerHTML = todosRetirados(f) ? `${icone('check')} Ciente` : `${icone('check')} Entregue`;
    b.title = todosRetirados(f) ? 'Remove da fila (nenhum aluno a entregar)' : '';
  }

  function criarItem(f) {
    const el = document.createElement('section');
    el.className = 'item';
    el.dataset.chegada = f.chegada;
    el.dataset.ret = assinaturaRetirado(f);
    el.dataset.alunos = f.criancas.map((c) => c.id).join(',');
    el.dataset.mov = f.movimento || '';
    el.dataset.rec = assinaturaRecados(f);
    el.dataset.sit = assinaturaHorario(f);
    const sitHorario = situacaoForaHorario(f);
    if (sitHorario) el.classList.add('fora-horario', `fh-${sitHorario}`);
    const r = f.responsavel;
    const entrega = f.movimento === 'entrega';
    // O tipo (entrega/retirada) vem do horário do aluno e aparece sempre como etiqueta; o porteiro só troca quando
    // a classificação estiver errada (saída antecipada, entrega fora de hora).
    const origemMov = f.movimento_corrigido_por ? `Corrigido por ${esc(f.movimento_corrigido_por)}` : 'Classificado automaticamente: o 1º registro do aluno no dia é a entrega; os seguintes, retirada';
    const mudar = podeEntregar() ? `<button type="button" class="mudar-mov" data-mudar-mov="${entrega ? 'retirada' : 'entrega'}"
      title="Use só se a classificação estiver errada">Trocar para ${entrega ? 'retirada' : 'entrega'}</button>` : '';
    const tipoMov = `<span class="mov-linha"><span class="selo-mov mov-${entrega ? 'entrada' : 'saida'}" title="${origemMov}">${entrega ? 'Entrega' : 'Retirada'}</span>${mudar}</span>`;
    const alunosItem = f.criancas.filter((c) => !c.retirado);
    el.innerHTML = `${faixaHorario(f)}
      <div class="pos"></div>
      <div class="resp">${foto(r.foto, r.nome)}<div><div class="nome">${esc(r.nome)}</div>${r.parentesco ? `<div class="parentesco">${esc(r.parentesco)}</div>` : ''}</div></div>
      <div class="dir">
        <div class="tempo"><span>Chegou às <b>${hhmm(f.chegada)}</b>${f.dispositivo ? ` · ${esc(f.dispositivo)}` : ''}</span>${tipoMov}${seloHorario(f)}<span class="espera"></span></div>
        <div class="alunos">${blocoAlunos(f)}</div>
        <div class="recados-card">${blocoRecados(f)}</div>
        ${entrega ? `<form class="rec-form" hidden>
          <div class="rec-form-linha"><select class="campo" name="categoria">${Object.entries(CAT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
            <input class="campo" name="texto" maxlength="300" placeholder="O que foi deixado? Ex.: Amoxicilina, 1 frasco" required></div>
          ${alunosItem.length > 1 ? `<div class="rec-form-alunos">${alunosItem.map((c) => `<label><input type="checkbox" name="alunos" value="${c.id}" checked> ${esc(c.nome.split(' ')[0])}</label>`).join('')}</div>` : ''}
          <div class="rec-form-linha"><span class="dica">Fica em aberto até ser devolvido na saída.</span><button type="button" class="btn btn-terciario" data-rec-cancelar>Cancelar</button><button class="btn btn-primario">Registrar item</button></div>
        </form>` : ''}
        <div class="acoes">
          <input class="campo" type="text" maxlength="200" placeholder="${entrega ? 'Observação da entrada (aparece na saída)' : 'Observação (opcional)'}" value="${esc(f.observacao || '')}">
          ${entrega ? `<label class="obs-conferir" title="Na saída, o conferente precisa marcar que leu antes de entregar"><input type="checkbox" ${f.obs_conferir ? 'checked' : ''}> Conferir na saída</label>
          <button type="button" class="btn btn-secundario" data-rec-novo title="Remédio, objeto ou documento deixado para devolver na saída">+ Item para devolver</button>` : ''}
          <button class="btn btn-primario btn-entregue"></button>
        </div>
      </div>`;
    aplicarRetirado(el, f);
    el._f = f;
    const input = el.querySelector('.acoes input.campo');
    const conferir = el.querySelector('.obs-conferir input');
    const salvarObs = (forcar) => {
      if (!forcar && input.value === (input.dataset.salvo ?? (f.observacao || ''))) return;
      input.dataset.salvo = input.value;
      post(`/api/fila/${f.id}/observacao`, conferir ? { observacao: input.value, conferir: conferir.checked } : { observacao: input.value }).catch(() => {});
    };
    if (conferir) conferir.onchange = () => salvarObs(true);
    const form = el.querySelector('.rec-form');
    if (form) {
      el.querySelector('[data-rec-novo]').onclick = () => { form.hidden = !form.hidden; if (!form.hidden) form.texto.focus(); };
      form.querySelector('[data-rec-cancelar]').onclick = () => { form.hidden = true; form.reset(); };
      form.onsubmit = async (e) => {
        e.preventDefault();
        const alunos = [...form.querySelectorAll('[name=alunos]:checked')].map((i) => Number(i.value));
        if (form.querySelector('[name=alunos]') && !alunos.length) return alert('Marque ao menos um aluno');
        try { await post(`/api/fila/${f.id}/recados`, { tipo: 'item', categoria: form.categoria.value, texto: form.texto.value, ...(alunos.length ? { alunos } : {}) }); form.hidden = true; form.reset(); }
        catch (err) { alert('Não foi possível registrar: ' + err.message); }
      };
    }
    input.addEventListener('blur', () => salvarObs());
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    el.querySelector('.btn-entregue').onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true;
      // Nenhum aluno a entregar: registra o motivo se a observação estiver vazia.
      const obs = input.value.trim() || (todosRetirados(el._f) ? 'Aluno(s) já retirado(s) anteriormente' : '');
      try { el.classList.add('saindo'); await post(`/api/fila/${f.id}/entregar`, { observacao: obs }); }
      catch (err) { el.classList.remove('saindo'); b.disabled = false; aplicarRetirado(el, el._f); alert('Não foi possível registrar: ' + err.message); }
    };
    return el;
  }

  function renderFila(fila) {
    const ids = new Set(fila.aguardando.map((f) => f.id));
    for (const [id, el] of elementos) if (!ids.has(id)) { el.classList.add('saindo'); setTimeout(() => el.remove(), 320); elementos.delete(id); }
    let novos = 0;
    fila.aguardando.forEach((f, i) => {
      let el = elementos.get(f.id);
      // Tipo corrigido (entrega/retirada) ou situação de horário recalculada: redesenha o card inteiro
      if (el && (el.dataset.mov !== (f.movimento || '') || el.dataset.sit !== assinaturaHorario(f))) { const novo = criarItem(f); el.replaceWith(novo); elementos.set(f.id, novo); el = novo; }
      if (!el) {
        el = criarItem(f); elementos.set(f.id, el);
        if (!primeiraCarga) { novos++; el.classList.add('novo'); setTimeout(() => el.classList.remove('novo'), 8000); }
      } else {
        el._f = f;
        const input = el.querySelector('.acoes input.campo');
        if (document.activeElement !== input) { input.value = f.observacao || ''; input.dataset.salvo = input.value; }
        const conf = el.querySelector('.obs-conferir input'); if (conf) conf.checked = !!f.obs_conferir;
        const recAss = assinaturaRecados(f);
        if (el.dataset.rec !== recAss) { el.dataset.rec = recAss; el.querySelector('.recados-card').innerHTML = blocoRecados(f); aplicarRetirado(el, f); }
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
    novos += renderNegados(fila.negados);
    renderEntregues(fila.entregues);
    renderRecadosDia(fila.recadosDia);
    renderDemo(fila.demonstracao);
    atualizarEspera();
    if (novos) bip();
    primeiraCarga = false;
  }

  // Acesso negado no leitor: aviso vermelho "Comparecer à secretaria" até alguém da portaria clicar em Ciente.
  const negadosEl = document.getElementById('negados');
  const negadosVistos = new Set();
  function renderNegados(lista = []) {
    let novos = 0;
    const ids = new Set(lista.map((n) => String(n.id)));
    for (const el of [...negadosEl.children]) if (!ids.has(el.dataset.id)) el.remove();
    lista.forEach((n, i) => {
      let el = negadosEl.querySelector(`[data-id="${n.id}"]`);
      if (!el) {
        const p = n.pessoa;
        const fotos = (n.foto_evento ? `<img class="foto" src="/eventos-fotos/${encodeURIComponent(n.foto_evento)}" alt="Foto no leitor" title="Foto tirada pelo leitor">` : '')
          + (p ? foto(p.foto, p.nome) : (n.foto_evento ? '' : '<div class="foto ph">?</div>'));
        const det = p ? [p.detalhe, p.tipo === 'funcionario' ? 'Funcionário' : '', p.inativo ? 'cadastro inativo' : '', p.alunos?.length ? `Alunos: ${p.alunos.map((a) => a.split(' ')[0]).join(', ')}` : ''].filter(Boolean).join(' · ') : 'Rosto não cadastrado no sistema';
        el = document.createElement('div');
        el.className = 'negado'; el.dataset.id = n.id; el.setAttribute('role', 'alert');
        el.innerHTML = `<div class="fotos">${fotos}</div>
          <div><div class="neg-tag">${icone('alerta')} ACESSO NEGADO · ${hhmm(n.quando)}${n.dispositivo ? ` · ${esc(n.dispositivo)}` : ''}</div>
            <div class="neg-nome">${p ? esc(p.nome) : 'Pessoa não identificada'}</div>
            <div class="neg-det">${esc(det)}${n.motivo ? ` · ${esc(n.motivo)}` : ''}</div>
            <div class="neg-msg">Comparecer à secretaria</div></div>
          ${podeEntregar() ? `<button type="button" class="btn btn-secundario" data-ciente="${n.id}" title="Some do painel; fica registrado quem deu ciência">${icone('check')} Ciente</button>` : '<span></span>'}`;
        if (!primeiraCarga && !negadosVistos.has(n.id)) novos++;
      }
      negadosVistos.add(n.id);
      if (negadosEl.children[i] !== el) negadosEl.insertBefore(el, negadosEl.children[i] || null);
    });
    negadosEl.hidden = !lista.length;
    return novos;
  }
  negadosEl.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ciente]'); if (!b) return;
    b.disabled = true;
    try { await post(`/api/fila/negados/${b.dataset.ciente}/ciente`); }
    catch (err) { b.disabled = false; alert(err.message); }
  });

  function renderEntregues(lista) {
    document.getElementById('entregues').innerHTML = lista.map((f) => `
      <div class="ent">${foto(f.responsavel.foto, f.responsavel.nome)}
        <div><div class="n">${esc(f.responsavel.nome)} <span class="selo-mov mov-${f.movimento === 'entrega' ? 'entrada' : 'saida'}">${f.movimento === 'entrega' ? 'Entrada' : 'Saída'}</span></div>
          <div class="h">${esc(f.criancas.map((c) => c.nome.split(' ')[0]).join(', ') || 'Sem alunos')} · ${f.entregue_em ? hhmm(f.entregue_em) : ''}</div>
          ${f.entregue_por_nome ? `<div class="por">Confirmado por ${esc(f.entregue_por_nome)}</div>` : ''}
          ${f.observacao ? `<div class="obs">${icone('nota')}<span>${esc(f.observacao)}</span></div>` : ''}</div>
        ${podeEntregar() ? `<button class="btn btn-secundario btn-icone" data-desfazer="${f.id}" title="Voltar para a fila" aria-label="Voltar para a fila">${icone('desfazer')}</button>` : '<span></span>'}</div>`).join('')
      || '<div class="vazio-lat">Nenhuma entrega ainda.</div>';
  }

  filaEl.addEventListener('click', async (e) => {
    const card = e.target.closest('.item'); if (!card?._f) return;
    const f = card._f;
    const mov = e.target.closest('[data-mudar-mov]');
    if (mov) {
      const para = mov.dataset.mudarMov;
      if (!confirm(para === 'retirada' ? 'Este responsável veio RETIRAR o aluno (saída antecipada)? Os recados passam a ser conferidos neste card.' : 'Este responsável veio ENTREGAR o aluno?')) return;
      return post(`/api/fila/${f.id}/movimento`, { movimento: para }).catch((err) => alert(err.message));
    }
    const rem = e.target.closest('[data-rec-remover]');
    if (rem) { if (confirm('Remover este item registrado por engano?')) Promise.all(rem.dataset.recRemover.split(',').map((id) => del(`/api/fila/${f.id}/recados/${id}`))).catch((err) => alert(err.message)); return; }
    const b = e.target.closest('button[data-acao-rec]'); if (!b) return;
    let motivo;
    if (b.dataset.acaoRec === 'nao_devolvido') {
      motivo = prompt('Por que o item não foi devolvido? (ex.: responsável preferiu deixar na escola)');
      if (motivo === null) return;
      if (!motivo.trim()) return alert('Informe o motivo.');
    }
    b.disabled = true;
    try { for (const id of b.dataset.rec.split(',')) await post(`/api/fila/${f.id}/recados/${id}/resolver`, { acao: b.dataset.acaoRec, motivo }); }
    catch (err) { b.disabled = false; alert(err.message); }
  });
  filaEl.addEventListener('change', async (e) => {
    const c = e.target.closest('input[data-acao-rec="conferido"]'); if (!c || !c.checked) return;
    const f = c.closest('.item')?._f; if (!f) return;
    c.disabled = true;
    try { for (const id of c.dataset.rec.split(',')) await post(`/api/fila/${f.id}/recados/${id}/resolver`, { acao: 'conferido' }); }
    catch (err) { c.checked = false; c.disabled = false; alert(err.message); }
  });

  // Lista do dia (só leitura): recados e itens em aberto e o que já foi resolvido hoje.
  const SIT = { aberto: 'Em aberto', conferido: 'Conferido', devolvido: 'Devolvido', nao_devolvido: 'Não devolvido', visto: 'Exibido na saída' };
  let recadosDia = { abertos: 0, pendentes: 0, lista: [] };
  function renderRecadosDia(d) {
    if (d) recadosDia = d;
    const btn = document.getElementById('btn-recados');
    btn.hidden = !recadosDia.lista.length;
    btn.classList.toggle('com-pendencia', recadosDia.pendentes > 0);
    btn.innerHTML = `${icone('nota')} Recados <span class="n">${recadosDia.abertos}</span>`;
    btn.title = `${recadosDia.abertos} em aberto${recadosDia.pendentes ? ` · ${recadosDia.pendentes} exigem conferência na saída` : ''}`;
    const dlg = document.getElementById('dlg-recados');
    if (!dlg.open) return;
    const linha = (r) => `<tr class="${r.status === 'aberto' ? 'aberto' : ''}"><td><b>${esc(r.aluno || '')}</b><div class="sub">${esc(r.turma || '')}</div></td>
      <td><span class="rec-tag tag-${r.tipo}">${rotuloRecado(r)}</span></td><td>${esc(r.texto)}<div class="sub">${quando(r.criado_em)}${r.criado_por_nome ? ' · ' + esc(r.criado_por_nome) : ''}</div></td>
      <td>${r.status === 'aberto' ? (r.exige ? '<span class="selo selo-alerta">Conferir na saída</span>' : '<span class="selo">Em aberto</span>')
        : `<span class="selo ${r.status === 'nao_devolvido' ? 'selo-erro' : 'selo-ok'}">${SIT[r.status] || r.status}</span><div class="sub">${r.resolvido_em ? hhmm(r.resolvido_em) : ''}${r.resolvido_responsavel ? ' · ' + esc(r.resolvido_responsavel) : ''}${r.motivo ? ' · ' + esc(r.motivo) : ''}</div>`}</td></tr>`;
    const abertos = recadosDia.lista.filter((r) => r.status === 'aberto'), feitos = recadosDia.lista.filter((r) => r.status !== 'aberto');
    document.getElementById('lista-recados').innerHTML = `
      <h3>Em aberto (${abertos.length})</h3>${abertos.length ? `<table class="tab-rec">${abertos.map(linha).join('')}</table>` : '<p class="dica">Nada em aberto.</p>'}
      ${feitos.length ? `<h3>Resolvidos hoje (${feitos.length})</h3><table class="tab-rec">${feitos.map(linha).join('')}</table>` : ''}`;
  }
  // ---- Modo demonstração (ligado em Admin → Diagnóstico): apaga as passagens de teste ----
  const btnDemo = document.getElementById('btn-demo'), dlgDemo = document.getElementById('dlg-demo');
  btnDemo.innerHTML = `${icone('restaurar')} Limpar demonstração`;
  function renderDemo(ativo) {
    btnDemo.hidden = !ativo || !podeEntregar();
    if (btnDemo.hidden && dlgDemo.open) dlgDemo.close();
    else if (dlgDemo.open) carregarDemo();
  }
  async function carregarDemo() {
    const anteriores = document.getElementById('demo-anteriores').checked;
    const lista = document.getElementById('lista-demo');
    try {
      const r = await fetch(`/api/fila/demonstracao${anteriores ? '?anteriores=1' : ''}`);
      if (r.status === 401) return mostrarLogin('Sessão expirada. Entre novamente.');
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro || 'Erro');
      const quando = anteriores ? 'registrada' : 'hoje';
      const tipo = (p) => (p.tipo === 'funcionario' ? `Funcionário${p.cargo ? ' · ' + esc(p.cargo) : ''}` : `Responsável${p.parentesco ? ' · ' + esc(p.parentesco) : ''}`);
      const n = (p) => [p.passagens ? `${p.passagens} no painel` : '', p.acessos ? `${p.acessos} acesso(s) no leitor` : ''].filter(Boolean).join(' · ');
      lista.innerHTML = d.pessoas.length || d.outros
        ? `<div class="demo-tudo"><span>${d.pessoas.length} pessoa(s) com passagem ${quando}${d.outros ? ` e ${d.outros} acesso(s) não identificado(s)` : ''}</span>
            <button type="button" class="btn btn-primario" data-demo-limpar="">Limpar tudo</button></div>
          <table class="tab-rec">${d.pessoas.map((p) => `<tr><td><b>${esc(p.nome)}</b><div class="sub">${tipo(p)}</div></td><td class="sub">${n(p)}</td>
            <td class="acao"><button type="button" class="btn btn-secundario" data-demo-limpar="${p.id}" data-nome="${esc(p.nome)}">Limpar</button></td></tr>`).join('')}</table>`
        : `<p class="dica">Nenhuma passagem ${quando}. Está tudo limpo.</p>`;
    } catch (err) { lista.innerHTML = `<p class="erro-txt">${esc(err.message)}</p>`; }
  }
  btnDemo.onclick = () => { dlgDemo.showModal(); carregarDemo(); };
  document.getElementById('fechar-demo').onclick = () => dlgDemo.close();
  document.getElementById('demo-anteriores').onchange = carregarDemo;
  document.getElementById('lista-demo').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-demo-limpar]'); if (!b) return;
    const anteriores = document.getElementById('demo-anteriores').checked;
    const pessoa = b.dataset.demoLimpar ? Number(b.dataset.demoLimpar) : null;
    const periodo = anteriores ? 'de todos os dias' : 'de hoje';
    if (!confirm(pessoa ? `Apagar as passagens ${periodo} de ${b.dataset.nome}?` : `Apagar TODAS as passagens ${periodo} (painel e históricos)?`)) return;
    b.disabled = true;
    try { await post('/api/fila/demonstracao/limpar', { pessoa, anteriores }); await carregarDemo(); }
    catch (err) { b.disabled = false; alert('Não foi possível limpar: ' + err.message); }
  });

  document.getElementById('btn-recados').onclick = () => { document.getElementById('dlg-recados').showModal(); renderRecadosDia(); };
  document.getElementById('fechar-recados').onclick = () => document.getElementById('dlg-recados').close();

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

  // Depois de uma atualização o servidor volta com outra versão: recarrega para usar as telas novas.
  let versaoCarregada = null;
  async function conferirVersao() {
    const r = await fetch('/api/identidade', { cache: 'no-store' }).catch(() => null);
    const v = r && r.headers.get('X-Build');
    if (!v) return;
    if (versaoCarregada === null) versaoCarregada = v;
    else if (v !== versaoCarregada) location.reload();
  }

  function conectar() {
    fonte?.close();
    const es = fonte = new EventSource('/api/painel/stream');
    const ps = document.getElementById('ponto-servidor'), ts = document.getElementById('txt-servidor');
    es.onopen = () => { ps.classList.add('ok'); ts.textContent = 'Servidor conectado'; conferirVersao(); };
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
