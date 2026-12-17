// Comportamento da página admin.html.
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let eu = null; // usuário logado { nome, login, perfil, permissoes }
  const pode = (perm) => !!eu && String(perm).split('|').some((p) => eu.permissoes.includes(p));
  let dados = { turmas: [], alunos: [], responsaveis: [], funcionarios: [], dispositivos: [] };
  let identidade = { nomeEscola: 'Retirada Escolar', corPrimaria: '#38c808', corDestaque: '#38c808', logo: null };
  let aba = 'responsaveis';
  const hojeISO = () => new Date().toLocaleDateString('sv-SE');
  // Situação em relação ao horário previsto (entrega/retirada do aluno; entrada/saída do funcionário)
  // Filtro Pontualidade do histórico de alunos (mesmas opções do servidor)
  const PONTUALIDADE_ALUNO = { fora: 'Fora do horário (qualquer)', entrega_atrasada: 'Entrega atrasada', entrega_adiantada: 'Entrega adiantada',
    retirada_adiantada: 'Retirada adiantada', retirada_atrasada: 'Retirada atrasada', no_horario: 'No horário' };
  const SO_SITUACAO = Object.fromEntries(Object.entries({ ...PONTUALIDADE_ALUNO, atrasado: 'Atrasados', adiantado: 'Adiantados' }).map(([k, v]) => [k, `só ${v.toLowerCase()}`]));
  const MOV = { entrega: 'Entrega', retirada: 'Retirada' };
  const duracao = (m) => { m = Math.abs(Math.round(Number(m) || 0)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
  const textoSituacao = (sit, dif) => sit === 'atrasado' ? `Atrasado ${duracao(dif)}` : sit === 'adiantado' ? `Adiantado ${duracao(dif)}` : sit === 'no_horario' ? 'No horário' : '';
  const seloSituacao = (sit, dif, titulo = '') => sit === 'atrasado' ? `<span class="selo selo-alerta" title="${esc(titulo)}">${textoSituacao(sit, dif)}</span>`
    : sit === 'adiantado' ? `<span class="selo selo-info" title="${esc(titulo)}">${textoSituacao(sit, dif)}</span>`
    : sit === 'no_horario' ? `<span class="sub" title="${esc(titulo)}">No horário</span>` : '';
  const previstoDe = (f) => f.horario_previsto || f.saida_prevista || '';
  const seloRetirada = (f) => {
    const prev = previstoDe(f), mov = MOV[f.movimento] || '';
    return (seloSituacao(f.situacao, f.diferenca_min, prev ? `Previsto às ${prev}` : '') || '<span class="sub">—</span>')
      + (mov ? `<div class="sub">${mov}${prev ? ' · prev. ' + esc(prev) : ''}</div>` : '');
  };
  const textoRetirada = (f) => [MOV[f.movimento], textoSituacao(f.situacao, f.diferenca_min), previstoDe(f) && `prev. ${previstoDe(f)}`].filter(Boolean).join(' · ');
  const filtros = { turmaH: '', entreguePor: '', horaInicio: '', horaFim: '', esperaMin: '', situacaoH: '', movimento: '', disp: '', dispSit: '', resp: '', func: '', tipo: '', dispositivo: '', alunos: '', alunosTurma: '', turmas: '', inicio: hojeISO(), fim: hojeISO(), busca: '', status: '', resultado: '', pontualidadeF: '', resultadoF: '', vinculoF: '', cargoF: '', funcTipo: '' };
  let historicoAtual = { ret: [], ev: [], atr: null };
  let retencaoAtual = null;
  // Recados e itens para devolver (aba Recados)
  const recFiltros = { inicio: hojeISO(), fim: hojeISO(), situacao: '', tipo: '', categoria: '', busca: '' };
  let recadosAtual = { lista: [], abertos: [], resumo: {} };
  const CAT_REC = { remedio: 'Remédio', objeto: 'Objeto', documento: 'Documento', outro: 'Outro' };
  const TIPO_REC = { aviso: 'Aviso', item: 'Item para devolver' };
  const ORIGEM_REC = { entrada: 'Observação da entrada', portaria: 'Portaria', admin: 'Secretaria' };
  const SIT_REC = { aberto: ['selo-alerta', 'Em aberto'], conferido: ['selo-ok', 'Conferido'], devolvido: ['selo-ok', 'Devolvido'], nao_devolvido: ['selo-erro', 'Não devolvido'],
    visto: ['', 'Exibido na saída'], expirado: ['', 'Expirou sem saída'], nao_conferido: ['selo-erro', 'Não conferido'], agendado: ['selo-info', 'Agendado'] };
  const dataRec = (r) => (r.data || String(r.criado_em || '').slice(0, 10)).split('-').reverse().join('/');
  const fmtDHrec = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}` : '');
  const rotuloRec = (r) => (r.tipo === 'item' ? `Devolver · ${CAT_REC[r.categoria] || 'Item'}` : r.origem === 'entrada' ? 'Obs. da entrada' : 'Recado');
  const baixaRec = (r) => [r.resolvido_em && fmtDHrec(r.resolvido_em), r.resolvido_por_nome && `por ${r.resolvido_por_nome}`,
    r.resolvido_responsavel && `responsável ${r.resolvido_responsavel}`, r.motivo && `motivo: ${r.motivo}`].filter(Boolean).join(' · ');
  const recPorId = (id) => [...recadosAtual.abertos, ...recadosAtual.lista].find((r) => r.id === id);
  function lerFiltrosRec(f) {
    recFiltros.inicio = f.inicio.value || hojeISO(); recFiltros.fim = f.fim.value || recFiltros.inicio;
    recFiltros.situacao = f.situacao.value; recFiltros.tipo = f.tipo.value; recFiltros.categoria = f.categoria.value; recFiltros.busca = f.busca.value.trim();
  }
  function tabelaRecados(lista, msg) {
    return `<table class="tabela"><tr><th>Data</th><th>Aluno</th><th>Recado</th><th>Situação</th><th></th></tr>
      ${lista.map((r) => `<tr><td><b>${esc(dataRec(r))}</b><div class="sub">Criado ${esc(fmtDHrec(r.criado_em))} · ${esc(ORIGEM_REC[r.origem] || '')}${r.criado_por_nome ? ' · ' + esc(r.criado_por_nome) : ''}</div></td>
        <td><span class="nome-linha">${esc(r.aluno || '—')}</span><div class="sub">${esc(r.turma || '')}</div></td>
        <td><span class="selo ${r.tipo === 'item' ? 'selo-alerta' : 'selo-info'}">${esc(rotuloRec(r))}</span> ${esc(r.texto)}${r.tipo === 'aviso' && r.conferir ? '<div class="sub">Conferir na saída</div>' : ''}</td>
        <td><span class="selo selo-sit ${SIT_REC[r.situacao]?.[0] || ''}">${esc(SIT_REC[r.situacao]?.[1] || r.situacao)}</span>${baixaRec(r) ? `<div class="sub">${esc(baixaRec(r))}</div>` : ''}${r.alteracoes ? `<div class="sub rec-log" title="${esc(r.alteracoes)}">Alterado: ${esc(r.alteracoes.split(/\n/).pop())}</div>` : ''}</td>
        <td class="acoes">${r.status === 'aberto' ? `<button class="btn btn-secundario" data-acao="baixa-recado" data-id="${r.id}">Dar baixa</button>
          <button class="btn btn-secundario" data-acao="edit-recado" data-id="${r.id}">Editar</button>
          <button class="btn btn-terciario" data-acao="excluir-recado" data-id="${r.id}">Excluir</button>` : ''}</td></tr>`).join('') || vazio(5, msg)}
      </table>`;
  }
  let verificacaoAtual = null;
  let dadosUsuarios = { usuarios: [], perfis: [] };
  let dadosDispositivos = { dispositivos: [], modelos: [], resumo: {} };
  let permissoesDisp = {};
  const ROTULO_PERM = { 'painel.ver': 'Ver fila', 'painel.entregar': 'Confirmar entrega', cadastros: 'Cadastros', historico: 'Histórico',
    leitor: 'Leitor', identidade: 'Identidade', usuarios: 'Usuários', dispositivos: 'Dispositivos', backup: 'Backup', diagnostico: 'Diagnóstico' };
  const MOTIVOS = { 16: 'não autorizado', 17: 'credencial cancelada', 18: 'sem permissão nesta porta', 19: 'modo de abertura incorreto' };
  const queryHistorico = () => new URLSearchParams({ inicio: filtros.inicio, fim: filtros.fim, busca: filtros.busca, dispositivo: filtros.dispositivo || '',
    turma: filtros.turmaH || '', horaInicio: filtros.horaInicio || '', horaFim: filtros.horaFim || '' }).toString();
  const queryFunc = () => new URLSearchParams({ inicio: filtros.inicio, fim: filtros.fim, busca: filtros.busca, dispositivo: filtros.dispositivo || '',
    atrasados: filtros.pontualidadeF === 'ocorrencia' ? '1' : '', pontualidade: filtros.pontualidadeF === 'ocorrencia' ? '' : filtros.pontualidadeF || '', vinculo: filtros.vinculoF, cargo: filtros.cargoF }).toString();
  const PONTUALIDADE_FUNC = { ocorrencia: 'Com ocorrência', fora: 'Fora do horário (qualquer)', entrada_atrasada: 'Entrada atrasada', entrada_adiantada: 'Entrada adiantada', saida_adiantada: 'Saída adiantada', saida_atrasada: 'Saída atrasada', no_horario: 'No horário' };
  const VINCULO = { interno: 'Interno', prestador: 'Prestador de serviço' };
  // Cartão de resumo que filtra a tabela (clique liga/desliga)
  const cartaoFiltro = (rotulo, n, campo, valor, oque) => { const ativo = filtros[campo] === valor;
    return `<div class="cartao cartao-filtro${ativo ? ' ativo' : ''}" role="button" tabindex="0" data-acao="filtrar-pont" data-campo="${campo}" data-valor="${valor}"
      title="${ativo ? 'Clique para mostrar todos' : 'Clique para ver ' + oque}"><div class="t-eyebrow">${rotulo}</div><div class="num">${n}</div><div class="dica-filtro">${ativo ? 'Filtrando · mostrar todos' : 'Ver ' + oque}</div></div>`; };
  const tipoAcessosAlunos = () => filtros.tipo || 'nao_funcionario'; // aba de alunos: responsáveis e não identificados (sem funcionários)
  let historicoFunc = { fr: null, ev: [] };
  const hhmmTxt = (h) => h || '—';
  const faixaHorario = (ent, sai, saiPadrao) => {
    const s = sai ? esc(sai) : saiPadrao ? `${esc(saiPadrao)} <span class="sub">(turma)</span>` : '';
    if (!ent && !s) return '<span class="sub">—</span>';
    if (!ent) return `<span class="sub">saída</span> ${s}`;
    if (!s) return `<span class="sub">entrada</span> ${esc(ent)}`;
    return `${esc(ent)} – ${s}`;
  };
  const queryRetiradas = () => `${queryHistorico()}&status=${filtros.status}&entreguePor=${encodeURIComponent(filtros.entreguePor || '')}&esperaMin=${filtros.esperaMin || ''}${filtros.situacaoH ? '&situacao=' + filtros.situacaoH : ''}${filtros.movimento ? '&movimento=' + filtros.movimento : ''}`;

  // Filtro instantâneo das tabelas (busca por texto e, em alunos, por turma)
  function filtrarTabela(id) {
    const tab = document.getElementById(id); if (!tab) return;
    const norm = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ª/g, 'a').replace(/º|°/g, 'o').toLowerCase();
    const termo = norm(($(`[data-busca="${id}"]`)?.value || '').trim());
    const turma = $(`[data-busca-turma="${id}"]`)?.value ?? '';
    const sit = $(`[data-busca-sit="${id}"]`)?.value ?? '';
    let visiveis = 0;
    tab.querySelectorAll('tr[data-txt]').forEach((tr) => {
      const ok = (!termo || termo.split(/\s+/).every((p) => norm(tr.dataset.txt).includes(p))) && (!turma || (tr.dataset.turma || '').split(' ').includes(turma)) && (!sit || tr.dataset.sit === sit);
      tr.hidden = !ok; if (ok) visiveis++;
    });
    const sem = tab.querySelector('.sem-resultado');
    if (sem) sem.hidden = visiveis > 0 || !tab.querySelector('tr[data-txt]');
  }

  // -------- Relatório de atrasos (Histórico) --------
  function blocoAtrasos(a) {
    const r = a.resumo;
    const fmt = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '');
    return `<div class="secao" id="secao-atrasos">
      <div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Atrasos de responsáveis</h3>
        <button class="btn btn-secundario" data-exportar="atrasos" data-formato="xlsx">${icone('planilha')} Excel</button>
        <button class="btn btn-secundario" data-exportar="atrasos" data-formato="pdf">${icone('documento')} PDF</button></div>
      <p class="dica" style="margin:0 0 var(--s-sm)">Só retiradas. Atraso = chegada depois do horário de saída do aluno (cadastro do aluno) mais a tolerância do aluno (Turmas → Tolerância de horário dos alunos). Considera o período e os filtros acima.</p>
      <div class="resumo">
        <div class="cartao"><div class="t-eyebrow">Retiradas com horário</div><div class="num">${r.avaliadas}</div></div>
        <div class="cartao"><div class="t-eyebrow">Com atraso</div><div class="num">${r.atrasadas}</div></div>
        <div class="cartao"><div class="t-eyebrow">Percentual</div><div class="num">${r.percentual}%</div></div>
        <div class="cartao"><div class="t-eyebrow">Atraso médio</div><div class="num">${r.mediaMin == null ? '—' : r.mediaMin + ' min'}</div></div>
      </div>
      <div class="atrasos-grade">
        <table class="tabela"><tr><th>Responsável</th><th>Atrasos</th><th class="esconde-m">Médio</th><th class="esconde-m">Maior</th><th>Último</th></tr>
        ${a.responsaveis.slice(0, 50).map((x) => `<tr><td><span class="nome-linha">${esc(x.responsavel)}</span> <span class="sub">${esc(x.parentesco || '')}</span><div class="sub">${esc(x.alunos || '')}</div></td>
          <td><span class="selo selo-alerta">${x.vezes} de ${x.retiradas}</span></td><td class="esconde-m">${x.media} min</td><td class="esconde-m">${x.maior} min</td><td>${esc(fmt(x.ultima))}</td></tr>`).join('') || vazio(5, 'Nenhum atraso no período.')}
        </table>
        <table class="tabela"><tr><th>Aluno</th><th>Dias com atraso</th><th class="esconde-m">Médio</th><th class="esconde-m">Maior</th></tr>
        ${a.alunos.slice(0, 50).map((x) => `<tr><td><span class="nome-linha">${esc(x.aluno)}</span><div class="sub">${esc(x.turma || 'Sem turma')}</div></td>
          <td>${x.vezes}</td><td class="esconde-m">${x.media} min</td><td class="esconde-m">${x.maior} min</td></tr>`).join('') || vazio(4, 'Nenhum aluno esperou além do horário.')}
        </table>
      </div>
    </div>`;
  }

  // -------- Exportação --------
  async function baixarExcel(tipo) {
    const qs = tipo === 'retiradas' ? queryRetiradas()
      : tipo === 'atrasos' ? `${queryHistorico()}&entreguePor=${encodeURIComponent(filtros.entreguePor || '')}`
      : tipo === 'frequencia' ? queryFunc()
      : tipo === 'acessos-func' ? `${queryFunc().replace(/&atrasados=1?/, '')}&resultado=${filtros.resultadoF}&tipo=funcionario`
      : `${queryHistorico()}&resultado=${filtros.resultado}&tipo=${tipoAcessosAlunos()}`;
    const rel = tipo === 'acessos-func' ? 'acessos' : tipo;
    const r = await fetch(tipo === 'recados' ? `/api/recados/exportar.xlsx?${new URLSearchParams(recFiltros)}` : `/api/relatorio/${rel}.xlsx?${qs}`, { credentials: 'same-origin' });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || 'Falha ao gerar planilha');
    const nome = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || `${tipo}.xlsx`;
    const url = URL.createObjectURL(await r.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: nome });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // PDF: relatório formatado em nova janela + diálogo de impressão ("Salvar como PDF").
  function gerarPdf(tipo) {
    const w = window.open('', '_blank');
    if (!w) return toast('Permita pop-ups para gerar o PDF');
    const fmtD = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
    let periodo = filtros.inicio === filtros.fim ? fmtD(filtros.inicio) : `${fmtD(filtros.inicio)} a ${fmtD(filtros.fim)}`;
    const marca = identidade.logo ? `<img src="${location.origin}/marca/${encodeURIComponent(identidade.logo)}" alt="">` : `<strong>${esc(identidade.nomeEscola)}</strong>`;
    let titulo, cab, linhas, resumo = '';
    if (tipo === 'recados') {
      const { lista, resumo: rs } = recadosAtual;
      titulo = recFiltros.situacao === 'aberto' ? 'Recados em aberto' : recFiltros.situacao === 'agendado' ? 'Recados agendados' : 'Relatório de recados e itens para devolver';
      periodo = recFiltros.situacao === 'aberto' ? 'em aberto agora' : recFiltros.situacao === 'agendado' ? 'datas futuras' : recFiltros.inicio === recFiltros.fim ? fmtD(recFiltros.inicio) : `${fmtD(recFiltros.inicio)} a ${fmtD(recFiltros.fim)}`;
      resumo = `<div class="resumo">${[['Recados', rs.total], ['Em aberto', rs.aberto], ['Conferidos', rs.conferido], ['Devolvidos', rs.devolvido], ['Não devolvidos', rs.nao_devolvido], ['Exibidos na saída', rs.visto], ['Sem saída / não conferidos', (rs.expirado || 0) + (rs.nao_conferido || 0)], ['Agendados', rs.agendado]]
        .map(([t, n]) => `<div><span>${t}</span><b>${n ?? 0}</b></div>`).join('')}</div>`;
      cab = ['Data', 'Criado em', 'Aluno (turma)', 'Tipo', 'Recado', 'Origem', 'Situação', 'Baixa', 'Alterações'];
      linhas = lista.map((r) => [dataRec(r), `${fmtDHrec(r.criado_em)}${r.criado_por_nome ? ' · ' + r.criado_por_nome : ''}`, `${r.aluno || '—'}${r.turma ? ' (' + r.turma + ')' : ''}`, rotuloRec(r),
        `${r.texto}${r.tipo === 'aviso' && r.conferir ? ' (conferir na saída)' : ''}`, ORIGEM_REC[r.origem] || '', SIT_REC[r.situacao]?.[1] || r.situacao, baixaRec(r), r.alteracoes || '']);
    } else if (tipo === 'retiradas') {
      const ret = historicoAtual.ret, ent = ret.filter((f) => f.status === 'entregue');
      const media = ent.length ? Math.round(ent.reduce((s, f) => s + (f.espera_min || 0), 0) / ent.length) : null;
      titulo = 'Relatório de retiradas';
      resumo = `<div class="resumo"><div><span>Retiradas</span><b>${ret.length}</b></div><div><span>Entregues</span><b>${ent.length}</b></div><div><span>Aguardando</span><b>${ret.length - ent.length}</b></div><div><span>Espera média</span><b>${media === null ? '—' : media + ' min'}</b></div>${[['entrega', 'atrasado', 'Entregas atrasadas'], ['entrega', 'adiantado', 'Entregas adiantadas'], ['retirada', 'adiantado', 'Retiradas adiantadas'], ['retirada', 'atrasado', 'Retiradas atrasadas']].map(([m, si, t]) => `<div><span>${t}</span><b>${ret.filter((f) => (f.movimento || 'retirada') === m && (f.situacao || (f.atraso_min > 0 ? 'atrasado' : '')) === si).length}</b></div>`).join('')}</div>`;
      cab = ['Data', 'Chegada', 'Responsável', 'Alunos (turma)', 'Leitor', 'Situação', 'Entregue por', 'Espera', 'Pontualidade', 'Observação', 'Recados/itens'];
      linhas = ret.map((f) => [fmtD(f.chegada), f.chegada.slice(11, 16), `${f.responsavel}${f.parentesco ? ' (' + f.parentesco + ')' : ''}`, f.alunos || '—', f.dispositivo || '—',
        f.status === 'entregue' ? `Entregue ${(f.entregue_em || '').slice(11, 16)}` : 'Aguardando', f.entregue_por_nome || '', `${f.espera_min ?? ''} min`,
        textoRetirada(f), f.observacao || '', f.recados || '']);
    } else if (tipo === 'atrasos') {
      const a = historicoAtual.atr || { resumo: {}, responsaveis: [] };
      titulo = 'Relatório de atrasos de responsáveis';
      resumo = `<div class="resumo"><div><span>Retiradas com horário</span><b>${a.resumo.avaliadas ?? 0}</b></div><div><span>Com atraso</span><b>${a.resumo.atrasadas ?? 0}</b></div>
        <div><span>Percentual</span><b>${a.resumo.percentual ?? 0}%</b></div><div><span>Atraso médio</span><b>${a.resumo.mediaMin == null ? '—' : a.resumo.mediaMin + ' min'}</b></div></div>`;
      cab = ['Responsável', 'Alunos (turma)', 'Atrasos', 'Retiradas', 'Atraso médio', 'Maior atraso', 'Último atraso'];
      linhas = a.responsaveis.map((x) => [`${x.responsavel}${x.parentesco ? ' (' + x.parentesco + ')' : ''}`, x.alunos || '—', x.vezes, x.retiradas, `${x.media} min`, `${x.maior} min`, fmtD(x.ultima)]);
    } else if (tipo === 'frequencia') {
      const fr = historicoFunc.fr || { resumo: {}, dias: [] };
      titulo = 'Frequência de funcionários';
      resumo = `<div class="resumo"><div><span>Funcionários</span><b>${fr.resumo.funcionarios ?? 0}</b></div><div><span>Dias registrados</span><b>${fr.resumo.registros ?? 0}</b></div>
        <div><span>Entradas atrasadas</span><b>${fr.resumo.atrasos ?? 0}</b></div><div><span>Entradas adiantadas</span><b>${fr.resumo.adiantados ?? 0}</b></div><div><span>Saídas adiantadas</span><b>${fr.resumo.antecipadas ?? 0}</b></div><div><span>Saídas atrasadas</span><b>${fr.resumo.saidasAtrasadas ?? 0}</b></div><div><span>Sem entrada</span><b>${fr.resumo.semEntrada ?? 0}</b></div><div><span>Sem saída</span><b>${fr.resumo.semSaida ?? 0}</b></div></div>`;
      cab = ['Data', 'Funcionário', 'Tipo', 'Cargo', 'Entrada prevista', 'Entrada', 'Saída prevista', 'Saída', 'Passagens', 'Situação'];
      linhas = fr.dias.map((d) => [fmtD(d.dia), d.funcionario, VINCULO[d.vinculo] || '', d.cargo || '', hhmmTxt(d.horario_entrada), d.entrada || '—', hhmmTxt(d.horario_saida), d.saida || '—', d.passagens, d.situacao]);
    } else if (tipo === 'acessos-func') {
      titulo = 'Acessos de funcionários no leitor facial';
      cab = ['Data', 'Hora', 'Funcionário', 'Tipo', 'Cargo', 'Resultado', 'Leitor'];
      linhas = historicoFunc.ev.map((e) => [fmtD(e.quando), e.quando.slice(11, 19), e.responsavel || (e.user_id ? 'ID ' + e.user_id : ''), VINCULO[e.vinculo] || '', e.cargo || '',
        e.liberado ? 'Liberado' : `Negado${MOTIVOS[e.erro] ? ' · ' + MOTIVOS[e.erro] : ''}`, e.dispositivo || (e.origem === 'simulador' ? 'Simulação' : '—')]);
    } else {
      titulo = 'Relatório de acessos no leitor facial';
      cab = ['Data', 'Hora', 'Pessoa', 'Tipo', 'Resultado', 'Leitor'];
      linhas = historicoAtual.ev.map((e) => [fmtD(e.quando), e.quando.slice(11, 19), e.responsavel || (e.user_id ? 'ID ' + e.user_id : 'Não identificado'), { responsavel: 'Responsável', funcionario: 'Funcionário' }[e.tipo_pessoa] || '—',
        e.liberado ? 'Liberado' : `Negado${MOTIVOS[e.erro] ? ' · ' + MOTIVOS[e.erro] : ''}`, e.dispositivo || (e.origem === 'simulador' ? 'Simulação' : '—')]);
    }
    const nomeLeitorFiltro = filtros.dispositivo ? (dados.dispositivos.find((d) => String(d.id) === String(filtros.dispositivo))?.nome || '') : '';
    const filtrosTxt = tipo === 'recados' ? [recFiltros.situacao && SIT_REC[recFiltros.situacao]?.[1], recFiltros.tipo && TIPO_REC[recFiltros.tipo], recFiltros.categoria && CAT_REC[recFiltros.categoria], recFiltros.busca && `busca "${recFiltros.busca}"`].filter(Boolean).join(' · ') : [nomeLeitorFiltro && `leitor ${nomeLeitorFiltro}`,
      filtros.turmaH && `turma ${$('#form-filtros')?.turmaH.selectedOptions[0]?.textContent || ''}`,
      tipo === 'retiradas' && filtros.entreguePor && (filtros.entreguePor === '__ninguem__' ? 'sem entrega confirmada' : `entregue por ${filtros.entreguePor}`),
      (filtros.horaInicio || filtros.horaFim) && `horário ${filtros.horaInicio || '00:00'}–${filtros.horaFim || '23:59'}`,
      tipo === 'retiradas' && filtros.esperaMin && `espera ≥ ${filtros.esperaMin} min`, tipo === 'retiradas' && filtros.situacaoH && SO_SITUACAO[filtros.situacaoH], tipo === 'retiradas' && filtros.movimento && (filtros.movimento === 'entrega' ? 'só entregas' : 'só retiradas'), tipo === 'acessos' && filtros.tipo && `tipo: ${{ responsavel: 'responsáveis', funcionario: 'funcionários', nao_identificado: 'não identificados' }[filtros.tipo]}`, tipo === 'frequencia' && filtros.pontualidadeF && `só ${PONTUALIDADE_FUNC[filtros.pontualidadeF].toLowerCase()}`, (tipo === 'frequencia' || tipo === 'acessos-func') && filtros.vinculoF && (filtros.vinculoF === 'interno' ? 'só internos' : 'só prestadores de serviço'), (tipo === 'frequencia' || tipo === 'acessos-func') && filtros.cargoF && `cargo ${filtros.cargoF}`, tipo === 'acessos-func' && filtros.resultadoF && `resultado: ${filtros.resultadoF}`, filtros.busca && `busca "${filtros.busca}"`, tipo === 'retiradas' && filtros.status && `situação: ${filtros.status}`, tipo === 'acessos' && filtros.resultado && `resultado: ${filtros.resultado}`].filter(Boolean).join(' · ');
    w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)} ${esc(periodo)}</title><style>
      @page { size: A4 ${tipo === 'acessos' || tipo === 'acessos-func' ? 'portrait' : 'landscape'}; margin: 14mm; }
      * { box-sizing: border-box; } body { font-family: "Inter","Segoe UI",system-ui,sans-serif; color: #111; margin: 0; font-size: 11px; }
      header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #d3cec6; padding-bottom: 10px; margin-bottom: 14px; }
      header img { height: 34px; } header strong { font-size: 16px; font-weight: 600; }
      h1 { font-size: 18px; font-weight: 600; margin: 0 0 2px; letter-spacing: -.3px; } .meta { color: #626260; font-size: 11px; }
      .resumo { display: flex; gap: 10px; margin: 12px 0; } .resumo div { flex: 1; border: 1px solid #d3cec6; border-radius: 8px; padding: 8px 10px; }
      .resumo span { display: block; color: #626260; font-size: 10px; } .resumo b { font-size: 16px; font-weight: 600; }
      table { width: 100%; border-collapse: collapse; } th { text-align: left; font-weight: 600; font-size: 10px; color: #626260; background: #ebe7e1; padding: 6px; }
      td { padding: 5px 6px; border-bottom: 1px solid #ebe7e1; vertical-align: top; } tr { break-inside: avoid; }
      footer { margin-top: 12px; color: #9c9fa5; font-size: 9px; display: flex; justify-content: space-between; }
      .lgpd { margin-top: 14px; padding: 8px 10px; border: 1px solid #d3cec6; border-radius: 6px; font-size: 10px; color: #626260; }
    </style></head><body>
      <header><div>${marca}</div><div class="meta">Gerado em ${new Date().toLocaleString('pt-BR')}</div></header>
      <h1>${esc(titulo)}</h1><div class="meta">Período: ${esc(periodo)}${filtrosTxt ? ' · ' + esc(filtrosTxt) : ''} · ${linhas.length} registro(s)</div>
      ${resumo}
      <table><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>
      ${linhas.map((l) => `<tr>${l.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cab.length}">Nenhum registro no período.</td></tr>`}
      </tbody></table>
      ${retencaoAtual ? `<p class="lgpd">${esc(retencaoAtual.texto)}</p>` : ''}
      <footer><span>${esc(identidade.nomeEscola)}</span><span>Use "Salvar como PDF" no destino da impressão</span></footer>
    </body></html>`);
    w.document.close();
    w.focus();
    let impresso = false;
    const imprimir = () => { if (!impresso) { impresso = true; w.print(); } };
    if (w.document.readyState === 'complete') setTimeout(imprimir, 300); else w.addEventListener('load', () => setTimeout(imprimir, 200));
    setTimeout(imprimir, 3000); // reserva, se o evento load não chegar
  }

  {
    const dlg = document.getElementById('dlg');
    const fecharNativo = dlg.close.bind(dlg);
    dlg.close = (...a) => {
      if (!dlg.open || dlg.classList.contains('fechando')) return;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return fecharNativo(...a);
      dlg.classList.add('fechando');
      setTimeout(() => { dlg.classList.remove('fechando'); fecharNativo(...a); }, 170);
    };
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); dlg.close(); });
  }
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), 3200); }

  let versaoCarregada = null;
  async function api(metodo, url, corpo) {
    const r = await fetch(url, { method: metodo, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: corpo ? JSON.stringify(corpo) : undefined });
    // Servidor atualizado enquanto esta tela estava aberta: recarrega para usar as telas novas.
    const v = r.headers.get('X-Build');
    // Com uma janela de cadastro aberta, espera ela fechar (para não perder o que está sendo digitado).
    if (v) { if (versaoCarregada === null) versaoCarregada = v; else if (v !== versaoCarregada && !document.querySelector('dialog[open]')) { location.reload(); return new Promise(() => {}); } }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && url !== '/api/login') { mostrarLogin(); throw new Error('Sessão expirada. Entre novamente.'); }
    if (r.status === 403 && j.codigo === 'trocar_senha') { await exigirTrocaSenha(eu); return api(metodo, url, corpo); }
    if (!r.ok) throw new Error(j.erro || 'Erro ' + r.status);
    return j;
  }

  let timers = [];
  // "Esqueceu a senha?" só aparece quando o envio de e-mail está configurado (licenciador → SMTP).
  fetch('/api/senha/disponivel').then((r) => r.json()).then((d) => document.querySelectorAll('[data-esqueci]').forEach((el) => { el.hidden = !d.disponivel; })).catch(() => {});
  function mostrarLogin(msg = '') {
    timers.forEach(clearInterval); timers = [];
    eu = null; $('#app').hidden = true; $('#login').hidden = false; $('#login-erro').textContent = msg;
    setTimeout(() => $('#login-usuario').focus(), 50);
  }
  async function sair() { await fetch('/api/logout', { method: 'POST' }).catch(() => {}); $('#senha').value = ''; mostrarLogin(); }

  $('#form-login-adm').onsubmit = async (e) => {
    e.preventDefault(); $('#login-erro').textContent = '';
    try {
      await api('POST', '/api/login', { login: $('#login-usuario').value, senha: $('#senha').value });
      $('#senha').value = '';
      await iniciar();
    } catch (err) { $('#login-erro').textContent = err.message; }
  };

  // -------- Foto: recorta 3:4 e comprime < 95KB (limite do leitor: 100KB) --------
  async function processarImagem(fonte, { largura = 480, altura = 640, maxBytes = 95 * 1024 } = {}) {
    const cv = document.createElement('canvas'); cv.width = largura; cv.height = altura;
    const ctx = cv.getContext('2d');
    const sw = fonte.videoWidth || fonte.naturalWidth || fonte.width, sh = fonte.videoHeight || fonte.naturalHeight || fonte.height;
    const alvo = largura / altura; let cw = sw, ch = sh;
    if (sw / sh > alvo) cw = sh * alvo; else ch = sw / alvo;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, largura, altura);
    ctx.drawImage(fonte, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, largura, altura);
    for (let q = 0.9; q >= 0.4; q -= 0.08) {
      const url = cv.toDataURL('image/jpeg', q);
      if ((url.length - 23) * 0.75 <= maxBytes) return url;
    }
    return cv.toDataURL('image/jpeg', 0.35);
  }
  const arquivoParaImg = (file) => new Promise((ok, falha) => { const img = new Image(); img.onload = () => ok(img); img.onerror = falha; img.src = URL.createObjectURL(file); });
  const LIMITE_KB = 100;
  const bytesDataUrl = (url) => Math.ceil((url.length - url.indexOf(',') - 1) * 0.75);
  /**
   * Ajusta imagem da identidade para no máximo 100 KB.
   * tipo 'logo': mantém transparência (PNG/WEBP), reduz dimensões se preciso; SVG só é aceito se já couber.
   * tipo 'fundo': JPEG, até 1920×1080, reduz qualidade e depois dimensões.
   */
  async function ajustarImagem(arq, tipo) {
    const max = LIMITE_KB * 1024;
    if (arq.type === 'image/svg+xml') {
      if (tipo !== 'logo') throw new Error('Use JPG, PNG ou WEBP para o fundo.');
      if (arq.size > max) throw new Error(`SVG com ${Math.ceil(arq.size / 1024)} KB: o limite é 100 KB. Otimize o arquivo ou envie um PNG.`);
      return arquivoParaDataUrl(arq);
    }
    if (arq.size <= max && tipo === 'logo' && arq.type === 'image/png') return arquivoParaDataUrl(arq);
    const img = await arquivoParaImg(arq);
    let [w, h] = [img.naturalWidth, img.naturalHeight];
    const [mw, mh] = tipo === 'fundo' ? [1920, 1080] : [1200, 600];
    const esc = Math.min(1, mw / w, mh / h); w = Math.round(w * esc); h = Math.round(h * esc);
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
    for (let tentativa = 0; tentativa < 8; tentativa++) {
      cv.width = w; cv.height = h; ctx.clearRect(0, 0, w, h);
      if (tipo === 'fundo') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
      ctx.drawImage(img, 0, 0, w, h);
      if (tipo === 'fundo') {
        for (let q = 0.85; q >= 0.4; q -= 0.09) { const u = cv.toDataURL('image/jpeg', q); if (bytesDataUrl(u) <= max) return u; }
      } else {
        const png = cv.toDataURL('image/png'); if (bytesDataUrl(png) <= max) return png;
        for (let q = 0.92; q >= 0.6; q -= 0.08) { const u = cv.toDataURL('image/webp', q); if (u.startsWith('data:image/webp') && bytesDataUrl(u) <= max) return u; }
      }
      w = Math.round(w * 0.8); h = Math.round(h * 0.8);
    }
    throw new Error('Não foi possível reduzir a imagem para 100 KB. Use um arquivo mais simples.');
  }
  const arquivoParaDataUrl = (file) => new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = falha; r.readAsDataURL(file); });

  function montarFoto(container, fotoAtual, opts) {
    let escolhida = null, stream = null;
    container.innerHTML = `<div class="fotobox"><img ${fotoAtual ? `src="/fotos/${encodeURIComponent(fotoAtual)}"` : ''} alt=""><video autoplay playsinline hidden></video>
      <div class="bts"><label class="btn btn-secundario">${icone('upload')} Escolher arquivo<input type="file" accept="image/jpeg,image/png,image/webp" hidden></label>
      <button type="button" class="btn btn-secundario" data-cam>${icone('camera')} Usar câmera</button><button type="button" class="btn btn-primario" data-capt hidden>Capturar</button>
      <span class="dica">${opts?.dica || 'JPG, PNG ou WEBP. Comprimida automaticamente para até 100 KB.'}</span></div></div>`;
    const img = $('img', container), video = $('video', container);
    const aviso = $('.dica', container);
    $('input', container).onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      aviso.textContent = 'Processando foto…';
      try {
        escolhida = await processarImagem(await arquivoParaImg(f), opts);
        img.src = escolhida;
        aviso.textContent = 'Foto pronta. Clique em Salvar para gravar.';
      } catch {
        escolhida = null;
        aviso.innerHTML = `<span style="color:var(--erro)">Não foi possível abrir "${esc(f.name)}". Use JPG, PNG ou WEBP (fotos HEIC do iPhone precisam ser convertidas).</span>`;
      }
      e.target.value = '';
    };
    $('[data-cam]', container).onclick = async () => {
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } }); }
      catch { return toast('Câmera indisponível (use http://localhost ou HTTPS)'); }
      video.srcObject = stream; video.hidden = false; img.hidden = true; $('[data-capt]', container).hidden = false;
    };
    $('[data-capt]', container).onclick = async () => {
      if (!video.videoWidth) return toast('Câmera ainda iniciando, tente de novo');
      escolhida = await processarImagem(video, opts); img.src = escolhida; parar();
      aviso.textContent = 'Foto capturada. Clique em Salvar para gravar.';
    };
    function parar() { stream?.getTracks().forEach((t) => t.stop()); stream = null; video.hidden = true; img.hidden = false; $('[data-capt]', container).hidden = true; }
    return { valor: () => escolhida, parar };
  }

  // -------- Dados --------
  async function carregar() {
    if (!pode('cadastros')) return;
    const [turmas, alunos, responsaveis, funcionarios, disp] = await Promise.all([api('GET', '/api/turmas'), api('GET', '/api/alunos'),
      api('GET', '/api/responsaveis'), api('GET', '/api/funcionarios'), api('GET', '/api/dispositivos')]);
    dados = { turmas, alunos, responsaveis, funcionarios, dispositivos: disp.dispositivos };
  }

  async function status() {
    try {
      const s = await fetch('/api/status').then((r) => r.json());
      const l = s.leitor;
      $('#status').innerHTML = `<span title="${esc(l.dispositivos.map((d) => `${d.nome}: ${d.conectado ? 'conectado' : d.situacao}`).join('\n'))}"><span class="ponto ${l.ativos && l.conectados === l.ativos ? 'ok' : ''}"></span>${l.total ? `Leitores ${l.conectados}/${l.ativos}` : 'Nenhum leitor'}</span>
        <span class="extra">${s.pendentes ? `${s.pendentes} para sincronizar` : 'Sincronizado'}</span>
        <span class="extra">${s.paineis} painel(is)</span>
        ${pode('licencas.gerar') ? `<a class="btn btn-terciario" href="/licenciador" title="Gerar tokens de licença">Licenciamento</a>` : ''}
        <button class="btn btn-terciario" data-acao="minha-conta" title="Minha conta: ${esc(eu?.nome || '')}">${icone('usuario')} <span class="nome-usuario">${esc(eu?.nome || '')}</span></button>
        <button class="btn btn-terciario btn-icone" data-acao="sair" title="Sair" aria-label="Sair">${icone('sair')}</button>`;
    } catch { $('#status').innerHTML = '<span><span class="ponto"></span>Servidor offline</span>'; }
  }

  const foto = (arq) => arq ? `<img class="mini" src="/fotos/${encodeURIComponent(arq)}" alt="" data-fallback="mini">` : '<span class="mini"></span>';
  const syncTag = (r) => ({ sem_foto: '<span class="selo" title="Só vai ao leitor depois que a foto do rosto for cadastrada">Aguardando foto</span>', ok: '<span class="selo selo-ok">No leitor</span>', erro: `<span class="selo selo-erro" title="${esc(r.sync_erro)}">Erro</span><div class="sub" style="color:var(--erro);max-width:260px">${esc((r.sync_erro || '').replace(/^[^:]+: Foto não aceita: /, 'Foto recusada: ').replace(/\. Use foto.*$/, ''))}</div>`, pendente: '<span class="selo selo-alerta">Pendente</span>' }[r.sync_status] || '');
  const acessoTxt = (p) => !p.dispositivos ? '<span class="sub">Todos</span>'
    : p.dispositivos.map((id) => dados.dispositivos.find((d) => d.id === id)?.nome).filter(Boolean).map((n) => `<span class="selo">${esc(n)}</span>`).join(' ') || '<span class="sub">Nenhum</span>';
  const botaoAtivo = (p, rota) => `<button class="btn btn-secundario" data-acao="alternar-ativo" data-rota="${rota}" data-id="${p.id}" data-ativo="${p.ativo ? 0 : 1}"
    title="${p.ativo ? 'Inativar: o leitor passa a negar o acesso' : 'Reativar o acesso no leitor'}">${p.ativo ? 'Inativar' : 'Ativar'}</button>`;
  const vazio = (n, msg) => `<tr><td colspan="${n}" class="vazio-td">${msg}</td></tr>`;

  // -------- Telas --------
  const telas = {
    responsaveis() {
      const aluno = (id) => dados.alunos.find((a) => a.id === id);
      const lista = dados.responsaveis;
      return `<div class="barra"><h2>Responsáveis</h2><input class="campo" type="search" data-busca="tab-resp" placeholder="Buscar responsável ou aluno" value="${esc(filtros.resp)}">
        <button class="btn btn-primario" data-acao="novo-resp">Novo responsável</button></div>
        <table class="tabela" id="tab-resp"><tr><th></th><th>Nome</th><th class="esconde-m">Parentesco</th><th>Alunos</th><th class="esconde-m">Dispositivos</th><th>Leitor</th><th></th></tr>
        ${lista.map((r) => `<tr data-txt="${esc([r.nome, r.parentesco, r.documento, r.telefone, ...r.alunos.flatMap((id) => [aluno(id)?.nome, aluno(id)?.turma])].join(' ').toLowerCase())}"><td>${foto(r.foto)}</td><td><div class="nome-linha">${esc(r.nome)}${r.ativo ? '' : ' <span class="selo selo-erro">Inativo</span>'}${seloFoto(r)}${seloTermo(r)}</div><div class="sub">${esc(r.telefone || '')}</div></td>
          <td class="esconde-m">${esc(r.parentesco || '')}</td>
          <td>${r.alunos.map((id) => { const a = aluno(id); return a ? `<span class="selo">${esc(a.nome)}${a.turma ? ' · ' + esc(a.turma) : ''}</span>` : ''; }).join('') || '<span class="sub">Nenhum</span>'}</td>
          <td class="esconde-m">${acessoTxt(r)}</td>
          <td>${syncTag(r)}</td>
          <td class="acoes"><button class="btn btn-secundario btn-icone" data-acao="simular" data-id="${r.id}" title="Simular reconhecimento no painel" aria-label="Testar">${icone('testar')}</button>
            <button class="btn btn-secundario btn-icone" data-acao="sync" data-id="${r.id}" title="Reenviar ao leitor" aria-label="Reenviar">${icone('sincronizar')}</button>
            ${botaoAtivo(r, 'responsaveis')}
            <button class="btn btn-secundario" data-acao="edit-resp" data-id="${r.id}">Editar</button></td></tr>`).join('') || vazio(7, 'Nenhum responsável cadastrado.')}
        <tr class="sem-resultado" hidden><td colspan="7" class="vazio-td">Nenhum responsável encontrado.</td></tr>
        </table>`;
    },
    async funcionarios() {
      const h = await api('GET', '/api/horarios');
      return `<form class="cartao secao horarios-saida form-tolerancia" data-campo="toleranciaFuncionarioMin">
          <div><h3 class="t-card-title" style="margin:0">Tolerância de horário dos funcionários</h3>
            <p class="dica" style="margin:4px 0 0">Os horários de entrada e saída ficam no cadastro de cada <b>funcionário</b>. A tolerância vale para a entrada e a saída no histórico de funcionários: com horário 07:30 e 10 min, antes de 07:20 é <b>adiantado</b>, de 07:20 a 07:40 <b>no horário</b> e depois de 07:40 <b>atrasado</b>.</p></div>
          <div class="horarios-campos">
            <label class="l">Tolerância (min)<input class="campo" type="number" min="0" max="120" step="1" required name="toleranciaFuncionarioMin" value="${esc(h.toleranciaFuncionarioMin)}"></label>
            <button class="btn btn-primario">Salvar tolerância</button>
          </div>
          <div class="erro-txt" data-erro></div>
        </form>
        <div class="barra"><h2>Funcionários</h2><input class="campo" type="search" data-busca="tab-func" placeholder="Buscar nome, cargo ou documento" value="${esc(filtros.func)}">
        <select class="campo" data-busca-sit="tab-func" style="max-width:220px"><option value="">Todos os tipos</option>${Object.entries(VINCULO).map(([v, t]) => `<option value="${v}" ${filtros.funcTipo === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <button class="btn btn-primario" data-acao="novo-func">Novo funcionário</button></div>
        <p class="dica" style="margin:-4px 0 var(--s-md)">Funcionários são cadastrados nos leitores para liberar o acesso, mas não entram na fila de retirada.</p>
        <table class="tabela" id="tab-func"><tr><th></th><th>Nome</th><th>Tipo</th><th>Cargo</th><th>Horário</th><th class="esconde-m">Dispositivos</th><th>Leitor</th><th></th></tr>
        ${dados.funcionarios.map((r) => `<tr data-txt="${esc([r.nome, r.cargo, r.documento, r.telefone, VINCULO[r.vinculo]].join(' ').toLowerCase())}" data-sit="${esc(r.vinculo || '')}"><td>${foto(r.foto)}</td>
          <td><div class="nome-linha">${esc(r.nome)}${r.ativo ? '' : ' <span class="selo selo-erro">Inativo</span>'}${seloFoto(r)}${seloTermo(r)}</div><div class="sub">${esc(r.telefone || '')}</div></td>
          <td>${r.vinculo ? `<span class="selo${r.vinculo === 'prestador' ? ' selo-info' : ''}">${esc(VINCULO[r.vinculo])}</span>` : '<span class="sub">—</span>'}</td><td>${esc(r.cargo || '—')}</td><td>${faixaHorario(r.horario_entrada, r.horario_saida)}</td><td class="esconde-m">${acessoTxt(r)}</td><td>${syncTag(r)}</td>
          <td class="acoes"><button class="btn btn-secundario btn-icone" data-acao="sync" data-rota="funcionarios" data-id="${r.id}" title="Reenviar aos leitores" aria-label="Reenviar">${icone('sincronizar')}</button>
            ${botaoAtivo(r, 'funcionarios')}
            <button class="btn btn-secundario" data-acao="edit-func" data-id="${r.id}">Editar</button></td></tr>`).join('') || vazio(8, 'Nenhum funcionário cadastrado.')}
        <tr class="sem-resultado" hidden><td colspan="8" class="vazio-td">Nenhum funcionário encontrado.</td></tr>
        </table>`;
    },
    alunos() {
      const resps = (a) => dados.responsaveis.filter((r) => r.alunos.includes(a.id));
      return `<div class="barra"><h2>Alunos</h2>
          <input class="campo" type="search" data-busca="tab-alunos" placeholder="Buscar aluno ou responsável" value="${esc(filtros.alunos)}">
          <select class="campo" data-busca-turma="tab-alunos" style="max-width:200px"><option value="">Todas as turmas</option><option value="0" ${filtros.alunosTurma === '0' ? 'selected' : ''}>Sem turma</option>
            ${dados.turmas.map((t) => `<option value="${t.id}" ${filtros.alunosTurma === String(t.id) ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select>
          <button class="btn btn-primario" data-acao="novo-aluno">Novo aluno</button></div>
        <table class="tabela" id="tab-alunos"><tr><th></th><th>Nome</th><th>Turma</th><th>Horário</th><th>Responsáveis</th><th></th></tr>
        ${dados.alunos.map((a) => `<tr data-txt="${esc([a.nome, a.cpf, a.turma, a.contraturno_turma, ...resps(a).map((r) => r.nome)].join(' ').toLowerCase())}" data-turma="${a.turma_id || 0}${a.contraturno_turma_id ? ' ' + a.contraturno_turma_id : ''}">
          <td>${foto(a.foto)}</td><td class="nome-linha">${esc(a.nome)}${a.itens_abertos ? ` <span class="selo selo-alerta" title="Itens para devolver em aberto (aba Recados)">${a.itens_abertos === 1 ? '1 item a devolver' : a.itens_abertos + ' itens a devolver'}</span>` : ''}</td><td>${esc(a.turma || '—')}${a.contraturno_turma ? `<div class="sub">Contraturno: ${esc(a.contraturno_turma)} (${esc(diasTxt(a.contraturno_dias))})</div>` : ''}</td><td>${faixaHorario(a.horario_entrada, a.horario_saida)}</td>
          <td>${resps(a).map((r) => `<span class="selo">${esc(r.nome)}</span>`).join('') || '<span class="sub">Nenhum</span>'}</td>
          <td class="acoes"><button class="btn btn-secundario" data-acao="edit-aluno" data-id="${a.id}">Editar</button></td></tr>`).join('') || vazio(6, 'Nenhum aluno cadastrado.')}
        <tr class="sem-resultado" hidden><td colspan="6" class="vazio-td">Nenhum aluno encontrado.</td></tr>
        </table>`;
    },
    async turmas() {
      const h = await api('GET', '/api/horarios');
      return `<form class="cartao secao horarios-saida form-tolerancia" data-campo="toleranciaAlunoMin">
          <div><h3 class="t-card-title" style="margin:0">Tolerância de horário dos alunos</h3>
            <p class="dica" style="margin:4px 0 0">Os horários de entrada e saída ficam no cadastro de cada <b>aluno</b>. A tolerância vale para a entrega e a retirada (painel e histórico de alunos): com horário 07:30 e 10 min, antes de 07:20 é <b>adiantado</b>, de 07:20 a 07:40 <b>no horário</b> e depois de 07:40 <b>atrasado</b>. A tolerância dos funcionários fica na aba <b>Funcionários</b>.</p></div>
          <div class="horarios-campos">
            <label class="l">Tolerância (min)<input class="campo" type="number" min="0" max="120" step="1" required name="toleranciaAlunoMin" value="${esc(h.toleranciaAlunoMin)}"></label>
            <button class="btn btn-primario">Salvar tolerância</button>
          </div>
          <div class="erro-txt" data-erro></div>
        </form>
        <div class="barra"><h2>Turmas</h2>
          <input class="campo" type="search" data-busca="tab-turmas" placeholder="Buscar turma ou período" value="${esc(filtros.turmas)}">
          <button class="btn btn-primario" data-acao="nova-turma">Nova turma</button></div>
        <table class="tabela" id="tab-turmas"><tr><th>Turma / sala</th><th>Período</th><th>Alunos</th><th></th></tr>
        ${dados.turmas.map((t) => `<tr data-txt="${esc([t.nome, t.periodo].join(' ').toLowerCase())}"><td class="nome-linha">${esc(t.nome)}</td><td>${esc(t.periodo || '')}</td>
          <td>${t.total_alunos}${t.total_contraturno ? ` <span class="sub">+ ${t.total_contraturno} no contraturno</span>` : ''}</td>
          <td class="acoes"><button class="btn btn-secundario" data-acao="alunos-turma" data-id="${t.id}">Ver alunos</button> <button class="btn btn-secundario" data-acao="edit-turma" data-id="${t.id}">Editar</button></td></tr>`).join('') || vazio(4, 'Nenhuma turma cadastrada.')}
        <tr class="sem-resultado" hidden><td colspan="4" class="vazio-td">Nenhuma turma encontrada.</td></tr>
        </table>`;
    },
    async recados() {
      const [hist, ab, ag] = await Promise.all([api('GET', `/api/recados?${new URLSearchParams(recFiltros)}`), api('GET', '/api/recados?situacao=aberto'), api('GET', '/api/recados?situacao=agendado')]);
      retencaoAtual = await api('GET', '/api/retencao').catch(() => null);
      recadosAtual = { ...hist, abertos: [...ab.lista, ...ag.lista] };
      const rs = ab.resumo, h = hist.resumo;
      const sel = (nome, mapa, todos) => `<select class="campo" name="${nome}"><option value="">${todos}</option>${Object.entries(mapa).map(([v, t]) => `<option value="${v}" ${recFiltros[nome] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
      const soAbertos = recFiltros.situacao === 'aberto' || recFiltros.situacao === 'agendado';
      return `<div class="barra"><h2>Recados e itens para devolver</h2><button class="btn btn-primario" data-acao="novo-recado">Novo recado</button></div>
        <p class="dica" style="margin:-4px 0 var(--s-md)">O recado fica no <b>aluno</b>: aparece no card de qualquer responsável autorizado que vier buscá-lo. Cada recado tem uma <b>data</b> (hoje, ou um dia futuro):
          o aviso aparece só nesse dia; o item para devolver aparece a partir desse dia e fica em aberto até a baixa. Antes do dia, o recado fica em <b>Agendados</b>.
          Itens e avisos marcados com "conferir na saída" bloqueiam o botão Entregue do painel até o porteiro conferir.</p>
        <div class="resumo">
          <div class="cartao"><div class="t-eyebrow">Em aberto agora</div><div class="num">${rs.abertosAgora}</div></div>
          <div class="cartao"><div class="t-eyebrow">Itens para devolver</div><div class="num">${rs.itensAbertos}</div></div>
          <div class="cartao"><div class="t-eyebrow">Itens de dias anteriores</div><div class="num"${rs.itensAntigos ? ' style="color:var(--alerta)"' : ''}>${rs.itensAntigos}</div></div>
          <div class="cartao"><div class="t-eyebrow">Agendados</div><div class="num">${rs.agendadosAgora ?? 0}</div></div>
        </div>
        <div class="secao"><div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Em aberto agora</h3></div>
          ${tabelaRecados(ab.lista, 'Nenhum recado em aberto.')}</div>
        ${ag.lista.length ? `<div class="secao"><div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Agendados (aparecem no painel na data marcada)</h3></div>
          ${tabelaRecados(ag.lista, '')}</div>` : ''}
        <div class="secao"><div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Histórico</h3>
            <button class="btn btn-secundario" data-exportar="recados" data-formato="xlsx">${icone('planilha')} Excel</button>
            <button class="btn btn-secundario" data-exportar="recados" data-formato="pdf">${icone('documento')} PDF</button></div>
          <form class="cartao filtros" id="form-recados">
            <label class="l">Data do recado: de<input class="campo" type="date" name="inicio" value="${recFiltros.inicio}" ${soAbertos ? 'disabled' : ''}></label>
            <label class="l">Até<input class="campo" type="date" name="fim" value="${recFiltros.fim}" ${soAbertos ? 'disabled' : ''}></label>
            <div class="atalhos"><span class="dica">Atalhos</span><div>
              <button type="button" class="btn btn-terciario" data-periodo="hoje">Hoje</button>
              <button type="button" class="btn btn-terciario" data-periodo="7">7 dias</button>
              <button type="button" class="btn btn-terciario" data-periodo="mes">Este mês</button></div></div>
            <label class="l">Situação${sel('situacao', Object.fromEntries(Object.entries(SIT_REC).map(([k, v]) => [k, k === 'aberto' ? 'Em aberto agora (qualquer data)' : k === 'agendado' ? 'Agendados (datas futuras)' : v[1]])), 'Todas')}</label>
            <label class="l">Tipo${sel('tipo', TIPO_REC, 'Todos')}</label>
            <label class="l">Categoria${sel('categoria', CAT_REC, 'Todas')}</label>
            <label class="l busca">Buscar<input class="campo" type="search" name="busca" placeholder="Aluno, turma, texto, quem registrou ou deu baixa, responsável, motivo…" value="${esc(recFiltros.busca)}"></label>
            <button class="btn btn-primario">Filtrar</button>
            <button type="button" class="btn btn-terciario" data-acao="limpar-recados">Limpar filtros</button>
          </form>
          <div class="resumo">
            <div class="cartao"><div class="t-eyebrow">Recados</div><div class="num">${h.total}</div></div>
            <div class="cartao"><div class="t-eyebrow">Conferidos</div><div class="num">${h.conferido}</div></div>
            <div class="cartao"><div class="t-eyebrow">Devolvidos</div><div class="num">${h.devolvido}</div></div>
            <div class="cartao"><div class="t-eyebrow">Não devolvidos</div><div class="num">${h.nao_devolvido}</div></div>
            <div class="cartao"><div class="t-eyebrow">Exibidos na saída</div><div class="num">${h.visto}</div></div>
            <div class="cartao"><div class="t-eyebrow">Sem saída / não conferidos</div><div class="num">${h.expirado + h.nao_conferido}</div></div>
          </div>
          ${tabelaRecados(hist.lista, soAbertos ? 'Nenhum recado em aberto.' : 'Nenhum recado no período.')}</div>
        ${retencaoAtual ? `<p class="dica">${esc(retencaoAtual.texto)}</p>` : ''}`;
    },
    async eventos() {
      const qs = queryHistorico();
      const [ret, ev] = await Promise.all([
        api('GET', `/api/retiradas?${queryRetiradas()}`),
        api('GET', `/api/eventos?${qs}&resultado=${filtros.resultado}&tipo=${tipoAcessosAlunos()}&limite=5000`),
      ]);
      const [opcoes, atr] = await Promise.all([api('GET', '/api/historico/opcoes'),
        api('GET', `/api/atrasos?${qs}&entreguePor=${encodeURIComponent(filtros.entreguePor || '')}`).catch(() => null)]);
      const leitores = opcoes.leitores;
      retencaoAtual = await api('GET', '/api/retencao').catch(() => null);
      historicoAtual = { ret, ev, atr };
      // Pontualidade por movimento (registros antigos sem situação: retirada atrasada se tinha atraso)
      const contar = (mov, sit) => ret.filter((f) => (f.movimento || 'retirada') === mov && (f.situacao || (f.atraso_min > 0 ? 'atrasado' : '')) === sit).length;
      const entregues = ret.filter((f) => f.status === 'entregue');
      const media = entregues.length ? Math.round(entregues.reduce((s, f) => s + (f.espera_min || 0), 0) / entregues.length) : null;
      const fmtD = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
      const multiDia = filtros.inicio !== filtros.fim;
      const antesDoLimite = retencaoAtual && filtros.inicio < retencaoAtual.limiteHistorico;
      return `<div class="barra"><h2>Histórico de alunos e responsáveis</h2></div>
        ${retencaoAtual ? `<div class="aviso-lgpd">${icone('alerta')}<div><b>Política de retenção (LGPD).</b> ${esc(retencaoAtual.texto.replace(/^Política de retenção \(LGPD\): (.)/, (m, c) => c.toUpperCase()))}
          ${antesDoLimite ? `<div style="color:var(--alerta);margin-top:4px">O período escolhido começa antes de ${retencaoAtual.limiteHistorico.split('-').reverse().join('/')}: registros anteriores a essa data já foram eliminados.</div>` : ''}</div></div>` : ''}
        <form class="cartao filtros" id="form-filtros">
          <label class="l">De<input class="campo" type="date" name="inicio" value="${filtros.inicio}"></label>
          <label class="l">Até<input class="campo" type="date" name="fim" value="${filtros.fim}"></label>
          <div class="atalhos"><span class="dica">Atalhos</span><div>
            <button type="button" class="btn btn-terciario" data-periodo="hoje">Hoje</button>
            <button type="button" class="btn btn-terciario" data-periodo="7">7 dias</button>
            <button type="button" class="btn btn-terciario" data-periodo="mes">Este mês</button></div></div>
          <label class="l">Leitor<select class="campo" name="dispositivo"><option value="">Todos</option>
            ${leitores.map((d) => `<option value="${d.id}" ${String(filtros.dispositivo) === String(d.id) ? 'selected' : ''}>${esc(d.nome)}</option>`).join('')}</select></label>
          <label class="l">Pontualidade<select class="campo" name="situacaoH"><option value="">Todos</option>
                ${Object.entries({ ...PONTUALIDADE_ALUNO, ...(['atrasado', 'adiantado'].includes(filtros.situacaoH) ? { [filtros.situacaoH]: filtros.situacaoH === 'atrasado' ? 'Atrasados' : 'Adiantados' } : {}) }).map(([v, t]) => `<option value="${v}" ${filtros.situacaoH === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="l busca">Buscar<input class="campo" type="search" name="busca" placeholder="Responsável, aluno, turma, documento, quem entregou, observação…" value="${esc(filtros.busca)}"></label>
          <button class="btn btn-primario">Filtrar</button>
          <details class="mais-filtros" ${filtros.turmaH || filtros.entreguePor || filtros.horaInicio || filtros.horaFim || filtros.esperaMin || filtros.movimento ? 'open' : ''}>
            <summary>Mais filtros</summary>
            <div class="mais-filtros-campos">
              <label class="l">Turma<select class="campo" name="turmaH"><option value="">Todas</option>
                ${opcoes.turmas.map((t) => `<option value="${t.id}" ${String(filtros.turmaH) === String(t.id) ? 'selected' : ''}>${esc(t.nome)}${t.periodo ? ' (' + esc(t.periodo) + ')' : ''}</option>`).join('')}</select></label>
              <label class="l">Entregue por<select class="campo" name="entreguePor"><option value="">Qualquer pessoa</option>
                <option value="__ninguem__" ${filtros.entreguePor === '__ninguem__' ? 'selected' : ''}>Sem entrega confirmada</option>
                ${opcoes.entregadores.map((n) => `<option ${filtros.entreguePor === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
              <label class="l">Horário de<input class="campo" type="time" name="horaInicio" value="${esc(filtros.horaInicio)}"></label>
              <label class="l">até<input class="campo" type="time" name="horaFim" value="${esc(filtros.horaFim)}"></label>
              <label class="l">Espera mínima (min)<input class="campo" type="number" min="0" name="esperaMin" value="${esc(filtros.esperaMin)}" placeholder="0"></label>
              <label class="l">Movimento<select class="campo" name="movimento"><option value="">Entregas e retiradas</option>
                <option value="entrega" ${filtros.movimento === 'entrega' ? 'selected' : ''}>Só entregas</option>
                <option value="retirada" ${filtros.movimento === 'retirada' ? 'selected' : ''}>Só retiradas</option></select></label>
              <button type="button" class="btn btn-terciario" data-acao="limpar-filtros">Limpar filtros</button>
            </div>
            <p class="dica" style="margin:var(--s-xs) 0 0">Busca: acentos e maiúsculas são ignorados; várias palavras precisam aparecer (em qualquer campo); use aspas para frase exata, ex.: <code>"maria souza"</code>.
              Turma e horário também filtram os acessos.</p>
          </details>
        </form>

        <div class="secao">
          <div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Retiradas</h3>
            <select class="campo" id="f-status" style="max-width:170px"><option value="">Todas</option>
              <option value="entregue" ${filtros.status === 'entregue' ? 'selected' : ''}>Entregues</option>
              <option value="aguardando" ${filtros.status === 'aguardando' ? 'selected' : ''}>Aguardando</option></select>
            <button class="btn btn-secundario" data-exportar="retiradas" data-formato="xlsx">${icone('planilha')} Excel</button>
            <button class="btn btn-secundario" data-exportar="retiradas" data-formato="pdf">${icone('documento')} PDF</button></div>
          <div class="resumo">
            <div class="cartao"><div class="t-eyebrow">Retiradas</div><div class="num">${ret.length}</div></div>
            <div class="cartao"><div class="t-eyebrow">Entregues</div><div class="num">${entregues.length}</div></div>
            <div class="cartao"><div class="t-eyebrow">Aguardando</div><div class="num">${ret.length - entregues.length}</div></div>
            <div class="cartao"><div class="t-eyebrow">Espera média</div><div class="num">${media === null ? '—' : media + ' min'}</div></div>
          </div>
          <div class="resumo resumo-pont">
            ${cartaoFiltro('Entregas atrasadas', contar('entrega', 'atrasado'), 'situacaoH', 'entrega_atrasada', 'só as entregas atrasadas')}
            ${cartaoFiltro('Entregas adiantadas', contar('entrega', 'adiantado'), 'situacaoH', 'entrega_adiantada', 'só as entregas adiantadas')}
            ${cartaoFiltro('Retiradas adiantadas', contar('retirada', 'adiantado'), 'situacaoH', 'retirada_adiantada', 'só as retiradas adiantadas')}
            ${cartaoFiltro('Retiradas atrasadas', contar('retirada', 'atrasado'), 'situacaoH', 'retirada_atrasada', 'só as retiradas atrasadas')}
          </div>
          <table class="tabela tabela-hist"><tr>${multiDia ? '<th>Data</th>' : ''}<th>Chegada</th><th>Responsável</th><th>Alunos</th><th class="esconde-m">Leitor</th><th>Situação</th><th class="esconde-m">Entregue por</th><th class="esconde-m">Espera</th><th>Pontualidade</th><th>Observação</th><th class="col-rec">Recados/itens</th></tr>
          ${ret.map((f) => `<tr>${multiDia ? `<td>${fmtD(f.chegada)}</td>` : ''}<td>${esc(f.chegada.slice(11, 16))}</td>
            <td><span class="nome-linha">${esc(f.responsavel)}</span> <span class="sub">${esc(f.parentesco || '')}</span></td>
            <td>${esc(f.alunos || '—')}</td>
            <td class="esconde-m">${esc(f.dispositivo || '—')}</td>
            <td>${f.status === 'entregue' ? `<span class="selo selo-ok">Entregue ${esc((f.entregue_em || '').slice(11, 16))}</span>` : '<span class="selo selo-alerta">Aguardando</span>'}</td>
            <td class="esconde-m">${esc(f.entregue_por_nome || '')}</td>
            <td class="esconde-m nw">${f.espera_min ?? ''} min</td>
            <td>${seloRetirada(f)}</td>
            <td>${esc(f.observacao || '')}</td>
            <td>${f.recados ? f.recados.split('; ').map((x) => `<div class="rec-hist">${esc(x)}</div>`).join('') : ''}</td></tr>`).join('') || vazio(multiDia ? 11 : 10, 'Nenhuma retirada no período.')}
          </table>
        </div>
        ${atr ? blocoAtrasos(atr) : ''}

        <div class="secao">
          <div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Acessos de responsáveis no leitor</h3>
            <select class="campo" id="f-tipo" style="max-width:230px"><option value="">Responsáveis e não identificados</option>
              <option value="responsavel" ${filtros.tipo === 'responsavel' ? 'selected' : ''}>Só responsáveis</option>
              <option value="nao_identificado" ${filtros.tipo === 'nao_identificado' ? 'selected' : ''}>Não identificados</option></select>
            <select class="campo" id="f-resultado" style="max-width:170px"><option value="">Todos</option>
              <option value="liberado" ${filtros.resultado === 'liberado' ? 'selected' : ''}>Liberados</option>
              <option value="negado" ${filtros.resultado === 'negado' ? 'selected' : ''}>Negados</option></select>
            <button class="btn btn-secundario" data-exportar="acessos" data-formato="xlsx">${icone('planilha')} Excel</button>
            <button class="btn btn-secundario" data-exportar="acessos" data-formato="pdf">${icone('documento')} PDF</button>
            ${pode('leitor') ? '<button class="btn btn-terciario" data-acao="recuperar">Buscar nos dispositivos</button>' : ''}</div>
          <table class="tabela"><tr><th>Data/hora</th><th>Pessoa</th><th>Tipo</th><th>Resultado</th><th class="esconde-m">Leitor</th></tr>
          ${ev.map((e) => `<tr><td>${esc(fmtD(e.quando))} ${esc(e.quando.slice(11, 19))}</td><td>${esc(e.responsavel || (e.user_id ? 'ID ' + e.user_id : 'Não identificado'))}${e.cargo ? `<div class="sub">${esc(e.cargo)}</div>` : ''}</td>
            <td>${e.tipo_pessoa === 'funcionario' ? '<span class="selo">Funcionário</span>' : e.tipo_pessoa === 'responsavel' ? '<span class="selo">Responsável</span>' : '<span class="sub">—</span>'}</td>
            <td>${e.liberado ? '<span class="selo selo-ok">Liberado</span>' : `<span class="selo selo-erro">Negado${MOTIVOS[e.erro] ? ' · ' + MOTIVOS[e.erro] : e.erro ? ' (' + e.erro + ')' : ''}</span>`}</td>
            <td class="esconde-m">${esc(e.dispositivo || (e.origem === 'simulador' ? 'Simulação' : '—'))}</td></tr>`).join('') || vazio(5, 'Nenhum acesso no período.')}
          </table>
          ${ev.length >= 5000 ? '<p class="dica" style="color:var(--alerta)">Mostrando os 5000 mais recentes (limite da tela e das exportações). Refine o período ou os filtros.</p>' : ''}
        </div>`;
    },
    async histfunc() {
      const qf = queryFunc();
      const [fr, ev, opcoes] = await Promise.all([
        api('GET', `/api/frequencia?${qf}`),
        api('GET', `/api/eventos?${qf.replace(/&atrasados=1?/, '')}&resultado=${filtros.resultadoF}&tipo=funcionario&limite=5000`),
        api('GET', '/api/historico/opcoes'),
      ]);
      retencaoAtual = await api('GET', '/api/retencao').catch(() => null);
      historicoFunc = { fr, ev };
      const r = fr.resumo;
      const fmtD = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
      const selo = (d) => d.ocorrencia ? `<span class="selo selo-alerta">${esc(d.situacao)}</span>`
        : d.situacao_entrada === 'adiantado' || d.situacao_saida === 'atrasado' ? `<span class="selo selo-info">${esc(d.situacao)}</span>`
        : d.situacao === 'No horário' ? '<span class="selo selo-ok">No horário</span>' : d.em_expediente ? '<span class="selo">Em expediente</span>' : `<span class="sub">${esc(d.situacao)}</span>`;
      return `<div class="barra"><h2>Histórico de funcionários</h2></div>
        ${retencaoAtual ? `<div class="aviso-lgpd">${icone('alerta')}<div><b>Política de retenção (LGPD).</b> ${esc(retencaoAtual.texto.replace(/^Política de retenção \(LGPD\): (.)/, (m, c) => c.toUpperCase()))}</div></div>` : ''}
        <form class="cartao filtros" id="form-func">
          <label class="l">De<input class="campo" type="date" name="inicio" value="${filtros.inicio}"></label>
          <label class="l">Até<input class="campo" type="date" name="fim" value="${filtros.fim}"></label>
          <div class="atalhos"><span class="dica">Atalhos</span><div>
            <button type="button" class="btn btn-terciario" data-periodo="hoje">Hoje</button>
            <button type="button" class="btn btn-terciario" data-periodo="7">7 dias</button>
            <button type="button" class="btn btn-terciario" data-periodo="mes">Este mês</button></div></div>
          <label class="l">Leitor<select class="campo" name="dispositivo"><option value="">Todos</option>
            ${opcoes.leitores.map((d) => `<option value="${d.id}" ${String(filtros.dispositivo) === String(d.id) ? 'selected' : ''}>${esc(d.nome)}</option>`).join('')}</select></label>
          <label class="l">Tipo<select class="campo" name="vinculo"><option value="">Todos</option>${Object.entries(VINCULO).map(([v, t]) => `<option value="${v}" ${filtros.vinculoF === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="l">Cargo<select class="campo" name="cargo"><option value="">Todos</option>${[...new Set([...opcoes.cargos, filtros.cargoF].filter(Boolean))].map((c) => `<option ${filtros.cargoF === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
          <label class="l">Pontualidade<select class="campo" name="pontualidade"><option value="">Todos</option>${Object.entries(PONTUALIDADE_FUNC).map(([v, t]) => `<option value="${v}" ${filtros.pontualidadeF === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="l busca">Buscar<input class="campo" type="search" name="busca" placeholder="Funcionário, cargo, documento…" value="${esc(filtros.busca)}"></label>
          <button class="btn btn-primario">Filtrar</button>
        </form>

        <div class="secao">
          <div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Frequência</h3>
            <button class="btn btn-secundario" data-exportar="frequencia" data-formato="xlsx">${icone('planilha')} Excel</button>
            <button class="btn btn-secundario" data-exportar="frequencia" data-formato="pdf">${icone('documento')} PDF</button></div>
          <p class="dica" style="margin:0 0 var(--s-sm)">O meio da jornada separa as batidas: a 1ª antes do meio é a entrada, a última depois do meio é a saída e as do meio são intervalo. Comparadas ao horário do cadastro com a tolerância do funcionário (${fr.toleranciaFuncionarioMin ?? fr.toleranciaEntradaMin} min, na entrada e na saída; Funcionários → Tolerância de horário dos funcionários).</p>
          <div class="resumo">
            <div class="cartao"><div class="t-eyebrow">Funcionários</div><div class="num">${r.funcionarios}</div></div>
            <div class="cartao"><div class="t-eyebrow">Dias registrados</div><div class="num">${r.registros}</div></div>
            <div class="cartao"><div class="t-eyebrow">Sem entrada</div><div class="num">${r.semEntrada ?? 0}</div></div>
            <div class="cartao"><div class="t-eyebrow">Sem saída</div><div class="num">${r.semSaida}</div></div>
          </div>
          <div class="resumo resumo-pont">
            ${cartaoFiltro('Entradas atrasadas', r.atrasos, 'pontualidadeF', 'entrada_atrasada', 'só as entradas atrasadas')}
            ${cartaoFiltro('Entradas adiantadas', r.adiantados ?? 0, 'pontualidadeF', 'entrada_adiantada', 'só as entradas adiantadas')}
            ${cartaoFiltro('Saídas adiantadas', r.antecipadas, 'pontualidadeF', 'saida_adiantada', 'só as saídas adiantadas')}
            ${cartaoFiltro('Saídas atrasadas', r.saidasAtrasadas ?? 0, 'pontualidadeF', 'saida_atrasada', 'só as saídas atrasadas')}
          </div>
          <table class="tabela"><tr><th>Data</th><th>Funcionário</th><th>Entrada</th><th>Saída</th><th class="esconde-m">Passagens</th><th>Situação</th></tr>
          ${fr.dias.map((d) => `<tr><td>${fmtD(d.dia)}</td>
            <td><span class="nome-linha">${esc(d.funcionario)}</span>${d.cargo || d.vinculo ? `<div class="sub">${esc([d.cargo, VINCULO[d.vinculo]].filter(Boolean).join(' · '))}</div>` : ''}</td>
            <td>${d.entrada ? esc(d.entrada) : '—'}${d.horario_entrada ? ` <span class="sub">prev. ${esc(d.horario_entrada)}</span>` : ''}${d.situacao_entrada && d.situacao_entrada !== 'no_horario' ? `<div>${seloSituacao(d.situacao_entrada, d.dif_entrada_min)}</div>` : ''}</td>
            <td>${d.saida ? esc(d.saida) : '—'}${d.horario_saida ? ` <span class="sub">prev. ${esc(d.horario_saida)}</span>` : ''}${d.situacao_saida && d.situacao_saida !== 'no_horario' ? `<div>${seloSituacao(d.situacao_saida, d.dif_saida_min)}</div>` : ''}</td>
            <td class="esconde-m">${d.passagens}${d.intervalo?.length ? `<div class="sub" title="Batidas no meio da jornada">intervalo ${esc(d.intervalo.join(' '))}</div>` : ''}</td><td>${selo(d)}</td></tr>`).join('') || vazio(6, filtros.pontualidadeF ? 'Nenhum registro com esse filtro no período.' : 'Nenhuma passagem de funcionário no período.')}
          </table>
        </div>

        <div class="secao">
          <div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Passagens no leitor</h3>
            <select class="campo" id="f-resultado-func" style="max-width:170px"><option value="">Todos</option>
              <option value="liberado" ${filtros.resultadoF === 'liberado' ? 'selected' : ''}>Liberados</option>
              <option value="negado" ${filtros.resultadoF === 'negado' ? 'selected' : ''}>Negados</option></select>
            <button class="btn btn-secundario" data-exportar="acessos-func" data-formato="xlsx">${icone('planilha')} Excel</button>
            <button class="btn btn-secundario" data-exportar="acessos-func" data-formato="pdf">${icone('documento')} PDF</button>
            ${pode('leitor') ? '<button class="btn btn-terciario" data-acao="recuperar">Buscar nos dispositivos</button>' : ''}</div>
          <table class="tabela"><tr><th>Data/hora</th><th>Funcionário</th><th>Resultado</th><th class="esconde-m">Leitor</th></tr>
          ${ev.map((e) => `<tr><td>${esc(fmtD(e.quando))} ${esc(e.quando.slice(11, 19))}</td><td>${esc(e.responsavel || (e.user_id ? 'ID ' + e.user_id : ''))}${e.cargo || e.vinculo ? `<div class="sub">${esc([e.cargo, VINCULO[e.vinculo]].filter(Boolean).join(' · '))}</div>` : ''}</td>
            <td>${e.liberado ? '<span class="selo selo-ok">Liberado</span>' : `<span class="selo selo-erro">Negado${MOTIVOS[e.erro] ? ' · ' + MOTIVOS[e.erro] : e.erro ? ' (' + e.erro + ')' : ''}</span>`}</td>
            <td class="esconde-m">${esc(e.dispositivo || (e.origem === 'simulador' ? 'Simulação' : '—'))}</td></tr>`).join('') || vazio(4, 'Nenhuma passagem no período.')}
          </table>
          ${ev.length >= 5000 ? '<p class="dica" style="color:var(--alerta)">Mostrando as 5000 mais recentes. Refine o período ou os filtros.</p>' : ''}
        </div>`;
    },
    async leitor() {
      const gerencia = pode('dispositivos');
      const [{ dispositivos, licencas: res }, lic, modelos] = await Promise.all([
        api('GET', '/api/dispositivos'),
        gerencia ? api('GET', '/api/licencas') : Promise.resolve({ licencas: [] }),
        gerencia ? api('GET', '/api/modelos') : Promise.resolve([]),
      ]);
      dadosDispositivos = { dispositivos, modelos, resumo: res };
      const SIT = { conectado: '<span class="selo selo-ok">Conectado</span>', desconectado: '<span class="selo selo-erro">Desconectado</span>',
        pausado: '<span class="selo">Pausado</span>', licenca_vencida: '<span class="selo selo-erro">Licença inativa</span>', reiniciando: '<span class="selo selo-alerta">Reiniciando…</span>', resetando: '<span class="selo selo-alerta">Reset de fábrica…</span>' };
      const SITL = { disponivel: '<span class="selo selo-ok">Disponível</span>', em_uso: '<span class="selo">Em uso</span>', inativa: '<span class="selo selo-erro">Inativa</span>',
        vencida: '<span class="selo selo-erro">Vencida</span>', revogada: '<span class="selo selo-erro">Revogada</span>' };
      // O admin não mostra vencimentos nem datas das licenças (nem para o licenciador): só se a licença está ativa.
      // Vencimentos e datas ficam em /licenciador.
      return `<div class="barra"><h2>Dispositivos</h2>
          <input class="campo" type="search" data-busca="tab-disp" placeholder="Buscar nome, local, modelo, IP ou S/N" value="${esc(filtros.disp)}">
          <select class="campo" data-busca-sit="tab-disp" style="max-width:190px">
            ${[['', 'Todas as situações'], ['conectado', 'Conectados'], ['desconectado', 'Desconectados'], ['pausado', 'Pausados'], ['licenca_vencida', 'Licença inativa']]
              .map(([v, t]) => `<option value="${v}" ${filtros.dispSit === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
          ${gerencia ? `<button class="btn btn-secundario" data-acao="inserir-token">Inserir token</button>
          <button class="btn btn-primario" data-acao="novo-dispositivo" ${res.disponiveis ? '' : 'disabled title="Sem licenças disponíveis. Insira um token."'}>Novo dispositivo</button>` : ''}</div>
        <div class="resumo" style="grid-template-columns: repeat(3, 1fr)">
          <div class="cartao"><div class="t-eyebrow">Licenças liberadas</div><div class="num">${res.total}</div></div>
          <div class="cartao"><div class="t-eyebrow">Em uso</div><div class="num">${res.emUso}</div></div>
          <div class="cartao"><div class="t-eyebrow">Disponíveis</div><div class="num" style="${res.disponiveis ? '' : 'color:var(--ink-subtle)'}">${res.disponiveis}</div></div>        </div>
        ${res.inativas ? `<p class="dica" style="color:var(--erro);margin:0 0 var(--s-md)">${res.inativas} licença(s) inativa(s). Dispositivos com licença inativa param de enviar reconhecimentos para a fila — contate o fornecedor.</p>` : ''}
        <table class="tabela" id="tab-disp"><tr><th>Dispositivo</th><th>Modelo</th><th class="esconde-m">Endereço</th><th>Situação</th><th class="esconde-m">Último contato</th><th></th></tr>
        ${dispositivos.map((d) => `<tr data-txt="${esc([d.nome, d.local, d.modelo, d.ip, d.serial, d.firmware].join(' ').toLowerCase())}" data-sit="${d.situacao}"><td><div class="nome-linha">${esc(d.nome)}</div><div class="sub">${esc(d.local || '')}${d.serial ? ` · S/N ${esc(d.serial)}` : ''}</div></td>
          <td>${esc(d.modelo)}<div class="sub">${esc(d.firmware || '')}</div></td>
          <td class="esconde-m">${esc(d.ip)}${d.porta !== 80 ? ':' + d.porta : ''}</td>
          <td>${SIT[d.situacao] || ''}${d.erro && d.situacao === 'desconectado' ? `<div class="sub" title="${esc(d.erro)}">${esc(d.erro.slice(0, 40))}</div>` : ''}</td>
          <td class="esconde-m sub">${d.ultimoContato ? new Date(d.ultimoContato).toLocaleTimeString('pt-BR') : '—'}</td>
          <td class="acoes">
            ${d.situacao === 'licenca_vencida' && gerencia ? `<button class="btn btn-primario" data-acao="renovar" data-id="${d.id}" ${res.disponiveis ? '' : 'disabled title="Insira um token novo"'}>Renovar licença</button>` : ''}
            ${pode('leitor') || gerencia ? `<details class="menu-acoes"><summary class="btn btn-secundario">Ações</summary>
              <div class="menu-acoes-lista">
                <button type="button" data-acao="saude-disp" data-id="${d.id}">${icone('saude')} Saúde do leitor</button>
                ${pode('leitor') && d.situacao === 'conectado' ? `
                <button type="button" data-acao="camera-disp" data-id="${d.id}" data-nome="${esc(d.nome)}">${icone('camera')} Câmera ao vivo</button>
                <button type="button" data-acao="hora" data-id="${d.id}">${icone('relogio')} Atualizar hora</button>
                <button type="button" data-acao="recuperar" data-id="${d.id}">${icone('sincronizar')} Buscar acessos</button>
                <button type="button" data-acao="reenviar-disp" data-id="${d.id}" data-nome="${esc(d.nome)}">${icone('upload')} Reenviar todos os cadastros</button>
                <button type="button" class="perigo" data-acao="reiniciar-disp" data-id="${d.id}" data-nome="${esc(d.nome)}">${icone('energia')} Reiniciar dispositivo</button>
                ${pode('licencas.gerar') || pode('licencas.suporte') ? `<button type="button" class="perigo" data-acao="reset-disp" data-id="${d.id}">${icone('restaurar')} Reset de fábrica…</button>` : ''}` : ''}
              </div></details>` : ''}
            ${gerencia ? `<button class="btn btn-secundario" data-acao="edit-dispositivo" data-id="${d.id}">Editar</button>` : ''}</td></tr>`).join('')
          || vazio(6, res.disponiveis ? 'Nenhum dispositivo cadastrado. Clique em "Novo dispositivo".' : 'Nenhum dispositivo cadastrado. Insira um token de licença para começar.')}
        <tr class="sem-resultado" hidden><td colspan="6" class="vazio-td">Nenhum dispositivo encontrado.</td></tr>
        </table>
        ${gerencia ? `<div class="secao"><div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Licenças</h3></div>
        <table class="tabela"><tr><th>Licença</th><th>Situação</th><th>Dispositivo</th><th></th></tr>
        ${lic.licencas.map((l) => `<tr><td><code>${esc(l.id)}</code>${l.cliente ? `<div class="sub">${esc(l.cliente)}</div>` : ''}</td>
          <td>${SITL[l.situacao] || ''}</td><td>${esc(l.dispositivo || '—')}</td>
          <td class="acoes">${l.situacao !== 'em_uso' ? `<button class="btn btn-perigo" data-acao="remover-licenca" data-id="${esc(l.id)}">Remover</button>` : ''}</td></tr>`).join('')
          || vazio(6, 'Nenhum token inserido. Solicite tokens de licença ao fornecedor.')}
        </table></div>` : ''}`;
    },
    async usuarios() {
      const [usuarios, perfis] = await Promise.all([api('GET', '/api/usuarios'), api('GET', '/api/perfis')]);
      dadosUsuarios = { usuarios, perfis };
      const nomePerm = (k) => permissoesDisp[k] || k;
      return `<div class="barra"><h2>Usuários</h2>
          <input class="campo" type="search" data-busca="tab-usuarios" placeholder="Buscar nome, login, e-mail ou perfil" value="${esc(filtros.usuarios || '')}">
          <button class="btn btn-primario" data-acao="novo-usuario">Novo usuário</button></div>
        <table class="tabela" id="tab-usuarios"><tr><th>Nome</th><th>Login</th><th class="esconde-m">E-mail</th><th>Perfil</th><th>Situação</th><th class="esconde-m">Último acesso</th><th></th></tr>
        ${usuarios.map((u) => `<tr data-txt="${esc([u.nome, u.login, u.email, u.perfil].join(' ').toLowerCase())}">
          <td class="nome-linha">${esc(u.nome)}${u.id === eu.id ? ' <span class="selo">Você</span>' : ''}</td><td>${esc(u.login)}</td><td class="esconde-m sub">${esc(u.email || '—')}</td><td><span class="selo">${esc(u.perfil)}</span></td>
          <td>${u.ativo ? '<span class="selo selo-ok">Ativo</span>' : '<span class="selo selo-erro">Inativo</span>'}</td>
          <td class="esconde-m sub">${esc(u.ultimo_acesso || 'Nunca')}</td>
          <td class="acoes"><button class="btn btn-secundario" data-acao="edit-usuario" data-id="${u.id}">Editar</button></td></tr>`).join('')}
        <tr class="sem-resultado" hidden><td colspan="7" class="vazio-td">Nenhum usuário encontrado.</td></tr>
        </table>

        <div class="secao"><div class="barra"><h2>Perfis de acesso</h2><button class="btn btn-primario" data-acao="novo-perfil">Novo perfil</button></div>
        <table class="tabela"><tr><th>Perfil</th><th>Permissões</th><th>Usuários</th><th></th></tr>
        ${perfis.map((p) => `<tr><td class="nome-linha">${esc(p.nome)}</td>
          <td>${p.permissoes.map((k) => `<span class="selo" title="${esc(nomePerm(k))}">${esc(ROTULO_PERM[k] || k)}</span>`).join(' ') || '<span class="sub">Nenhuma</span>'}</td>
          <td>${p.total_usuarios}</td>
          <td class="acoes"><button class="btn btn-secundario" data-acao="edit-perfil" data-id="${p.id}">Editar</button></td></tr>`).join('')}
        </table></div>`;
    },
    async backup() {
      const [{ config: c, backups }, ret] = await Promise.all([api('GET', '/api/backup'), api('GET', '/api/retencao')]);
      const quando = (s) => s ? new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
      const kb = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB';
      const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
      return `<div class="barra"><h2>Backup</h2>
          <button class="btn btn-primario" data-acao="backup-agora" ${c.configurado ? '' : 'disabled'} title="Gera um backup imediatamente na pasta configurada">Executar agora</button></div>
        ${c.configurado ? '' : `<div class="cartao" style="border-color:var(--erro);margin-bottom:var(--s-md)"><b>Backup não configurado nesta instalação.</b>
          <div class="sub">No servidor, execute <code>npm run backup:configurar -- &lt;senha&gt;</code> e reinicie a aplicação.</div></div>`}
        <div class="resumo" style="grid-template-columns:repeat(3,1fr)">
          <div class="cartao"><div class="t-eyebrow">Último backup</div><div class="num" style="font-size:20px">${quando(c.ultimo)}</div>
            ${c.ultimoErro ? `<div class="sub" style="color:var(--erro)">${esc(c.ultimoErro)}</div>` : ''}</div>
          <div class="cartao"><div class="t-eyebrow">Próximo backup</div><div class="num" style="font-size:20px">${c.ativo ? quando(c.proximo) : 'Automático desligado'}</div></div>
          <div class="cartao"><div class="t-eyebrow">Backups na pasta</div><div class="num" style="font-size:20px">${backups.length}</div><div class="sub">mantendo os ${c.manter} mais recentes</div></div>
        </div>
        <form class="cartao" id="form-backup" style="display:grid;gap:var(--s-md)">
          <label style="display:flex;gap:8px;align-items:center;font-size:15px;font-weight: 600"><input type="checkbox" name="ativo" ${c.ativo ? 'checked' : ''}> Backup automático</label>
          <div class="linha">
            <label class="l">Periodicidade<select class="campo" name="periodicidade">
              <option value="diario" ${c.periodicidade === 'diario' ? 'selected' : ''}>Diário</option>
              <option value="semanal" ${c.periodicidade === 'semanal' ? 'selected' : ''}>Semanal</option>
              <option value="intervalo" ${c.periodicidade === 'intervalo' ? 'selected' : ''}>A cada N horas</option></select></label>
            <div class="linha" style="gap:var(--s-sm)">
              <label class="l" data-mostrar="diario semanal">Horário<input class="campo" type="time" name="hora" value="${c.hora}"></label>
              <label class="l" data-mostrar="semanal">Dia<select class="campo" name="diaSemana">${DIAS.map((d, i) => `<option value="${i}" ${c.diaSemana === i ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
              <label class="l" data-mostrar="intervalo">A cada (horas)<input class="campo" type="number" min="1" max="168" name="intervaloHoras" value="${c.intervaloHoras}"></label>
            </div>
          </div>
          <div class="l">Pasta de destino <span class="dica">nesta máquina (servidor)</span>
            <div style="display:flex;gap:var(--s-xs);flex-wrap:wrap"><input class="campo" name="pasta" value="${esc(c.pasta)}" style="flex:1;min-width:260px;font-family:var(--fonte-mono);font-size:14px">
              <button type="button" class="btn btn-secundario" data-acao="escolher-pasta">Escolher pasta</button>
              <button type="button" class="btn btn-terciario" data-acao="verificar-pasta">Verificar</button></div>
            <span class="dica" id="pasta-res">Use um disco diferente do sistema ou uma pasta sincronizada (ex.: pendrive, HD externo, OneDrive) para proteger contra falhas do computador.</span></div>
          <label class="l" style="max-width:260px">Manter os últimos<input class="campo" type="number" min="1" max="365" name="manter" value="${c.manter}"><span class="dica">backups mais antigos são apagados</span></label>
          <p class="dica" style="margin:0">Os backups são criptografados. Só podem ser abertos com a senha de descriptografia, pelo licenciador.</p>
          <div class="erro-txt" id="backup-erro"></div>
          <div style="display:flex;justify-content:flex-end;gap:var(--s-xs)">
            <button type="button" class="btn btn-secundario" data-acao="backup-agora" ${c.configurado ? '' : 'disabled'}>Executar agora</button>
            <button class="btn btn-primario">Salvar configuração</button></div>
        </form>
        <form class="cartao secao" id="form-retencao" style="display:grid;gap:var(--s-md)">
          <h3 class="t-card-title" style="margin:0">Retenção de dados (LGPD)</h3>
          <p class="dica" style="margin:0">A LGPD exige guardar dados pessoais só pelo tempo necessário para a finalidade (art. 6º, III) e eliminá-los depois (arts. 15 e 16).
            Os registros mais antigos que os prazos abaixo são apagados automaticamente, e a política aparece no Histórico e nos relatórios.</p>
          <div class="linha">
            <label class="l">Acessos e retiradas (meses)<input class="campo" type="number" min="1" max="60" name="mesesHistorico" value="${ret.mesesHistorico}"><span class="dica">Padrão: 12 meses</span></label>
            <label class="l">Fotos registradas pelos leitores (dias)<input class="campo" type="number" min="1" max="365" name="diasFotosEventos" value="${ret.diasFotosEventos}"><span class="dica">Padrão: 30 dias</span></label>
          </div>
          <p class="dica" style="margin:0">Última limpeza: ${ret.ultimaExecucao ? new Date(ret.ultimaExecucao).toLocaleString('pt-BR') : '—'}${ret.ultimoResultado ? ` · eliminados ${ret.ultimoResultado.eventos} acesso(s), ${ret.ultimoResultado.retiradas} retirada(s), ${ret.ultimoResultado.fotos} foto(s)` : ''}.
            Os backups seguem a quantidade configurada acima; cópias antigas são apagadas pela retenção de backups.</p>
          <div class="erro-txt" id="retencao-erro"></div>
          <div style="display:flex;justify-content:flex-end"><button class="btn btn-primario">Salvar prazos</button></div>
        </form>
        <div class="secao"><div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Backups na pasta</h3></div>
        <table class="tabela"><tr><th>Arquivo</th><th>Data</th><th>Tamanho</th><th></th></tr>
        ${backups.map((b) => `<tr><td><code style="font-size:13px">${esc(b.arquivo)}</code></td><td>${quando(b.criadoEm)}</td><td>${kb(b.tamanho)}</td>
          <td class="acoes"><button class="btn btn-secundario" data-acao="baixar-backup" data-arquivo="${esc(b.arquivo)}">Baixar</button></td></tr>`).join('')
          || vazio(4, 'Nenhum backup nesta pasta ainda.')}
        </table></div>`;
    },
    async diagnostico() {
      const [d, at, demo] = await Promise.all([api('GET', '/api/diagnostico'), api('GET', '/api/atualizacao').catch(() => null), api('GET', '/api/demonstracao').catch(() => null)]);
      const u = d.ultimo;
      const quando = (s) => s ? new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
      const SEL = { ok: '<span class="selo selo-ok">OK</span>', alerta: '<span class="selo selo-alerta">Atenção</span>', erro: '<span class="selo selo-erro">Problema</span>',
        passou: '<span class="selo selo-ok">Passou</span>', falhou: '<span class="selo selo-erro">Falhou</span>', sem_teste: '<span class="selo">Sem teste</span>',
        pulado: '<span class="selo selo-alerta">Pulado</span>', manual: '<span class="selo" title="Validada manualmente (veja docs/FUNCIONALIDADES.md)">Validação manual</span>' };
      const cobertas = d.funcionalidades.filter((f) => f.testes > 0).length;
      const modulos = [...new Set(d.funcionalidades.map((f) => f.modulo))];
      const v = verificacaoAtual;
      return `<div class="barra"><h2>Diagnóstico</h2>
          <button class="btn btn-secundario" data-acao="verificar-sistema">Verificar sistema</button>
          <button class="btn btn-primario" data-acao="executar-testes" ${d.emExecucao ? 'disabled' : ''}>${d.emExecucao ? 'Testes em execução…' : 'Executar testes'}</button></div>
        <p class="dica" style="margin:-4px 0 var(--s-md)"><b>Verificar sistema</b> confere o ambiente em uso (banco, leitores, licenças, backup, senhas, LGPD, serviço) sem alterar nada.
          <b>Executar testes</b> roda a bateria automatizada em um servidor isolado, com dados temporários — não mexe nos dados reais nem nos leitores.</p>
        ${at ? blocoAtualizacao(at) : ''}
        ${demo ? `<div class="secao cartao" style="margin-bottom:var(--s-md)"><div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Modo demonstração (showroom) ${demo.ativo ? '<span class="selo selo-alerta">Ligado</span>' : '<span class="selo">Desligado</span>'}</h3>
            <button class="btn ${demo.ativo ? 'btn-primario' : 'btn-secundario'}" data-acao="demo-alternar" data-ativo="${demo.ativo ? '1' : ''}">${demo.ativo ? 'Desligar' : 'Ligar'}</button></div>
          <p class="dica" style="margin:0">Ligado, o painel de retirada mostra o botão <b>Limpar demonstração</b>, que apaga as passagens (entradas e saídas) do painel e dos históricos de alunos e funcionários, por pessoa ou todas, para a próxima demonstração começar do zero. Os cadastros não mudam.
            <b>Use só em equipamento de demonstração: na escola, mantenha desligado</b> (o histórico apagado não volta).</p></div>` : ''}
        <div class="resumo">
          <div class="cartao"><div class="t-eyebrow">Funcionalidades mapeadas</div><div class="num">${d.funcionalidades.length}</div><div class="sub">${cobertas} cobertas por testes</div></div>
          <div class="cartao"><div class="t-eyebrow">Últimos testes</div><div class="num" style="${u && u.falhou ? 'color:var(--erro)' : ''}">${u ? `${u.passou}/${u.total}` : '—'}</div>
            <div class="sub">${u ? `${quando(u.executadoEm)} · ${(u.duracaoMs / 1000).toFixed(0)} s` : 'Ainda não executados'}</div></div>
          <div class="cartao"><div class="t-eyebrow">Verificação do sistema</div><div class="num" style="font-size:22px">${v ? `${v.resumo.ok} OK` : '—'}</div>
            <div class="sub">${v ? `${v.resumo.alerta} atenção · ${v.resumo.erro} problema(s)` : 'Clique em Verificar sistema'}</div></div>
          <div class="cartao"><div class="t-eyebrow">Falhas nos testes</div><div class="num" style="${u && u.falhou ? 'color:var(--erro)' : ''}">${u ? u.falhou : '—'}</div></div>
        </div>
        ${v ? `<div class="secao"><div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Verificação do sistema</h3><span class="sub">${quando(v.executadoEm)}</span></div>
          <table class="tabela"><tr><th>Situação</th><th>Item</th><th>Detalhe</th><th class="esconde-m">Funcionalidade</th></tr>
          ${[...v.itens].sort((a, b) => ({ erro: 0, alerta: 1, ok: 2 }[a.status] - { erro: 0, alerta: 1, ok: 2 }[b.status])).map((i) => `<tr><td>${SEL[i.status]}</td><td class="nome-linha">${esc(i.nome)}</td><td class="sub">${esc(i.detalhe)}</td><td class="esconde-m"><code>${esc(i.funcionalidade)}</code></td></tr>`).join('')}
          </table></div>` : ''}
        ${u && u.falhou ? `<div class="secao"><div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0;color:var(--erro)">Testes que falharam</h3></div>
          <table class="tabela"><tr><th>Teste</th><th>Erro</th></tr>${u.testes.filter((t) => !t.ok && !t.todo).map((t) => `<tr><td class="nome-linha">${esc(t.nome)}</td><td class="sub">${esc(t.erro || '')}</td></tr>`).join('')}</table></div>` : ''}
        ${u && (!u.total || u.execucaoComErro) ? `<div class="secao cartao" style="border-color:var(--erro)"><b>${u.tempoEsgotado ? 'Os testes passaram do tempo limite e foram encerrados.' : !u.total ? 'Os testes não puderam ser executados.' : `A execução terminou com erro (código ${u.codigoSaida}) — algum arquivo de teste pode não ter rodado.`}</b><pre style="white-space:pre-wrap;font-size:12px">${esc(u.saidaResumida || '')}</pre></div>` : ''}
        <div class="secao"><div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Mapa de funcionalidades</h3>
          <input class="campo" type="search" data-busca="tab-func-mapa" placeholder="Buscar funcionalidade" value="${esc(filtros.mapa || '')}"></div>
          <table class="tabela" id="tab-func-mapa"><tr><th>Código</th><th>Funcionalidade</th><th class="esconde-m">Onde</th><th class="esconde-m">Permissão</th><th>Testes</th><th>Resultado</th></tr>
          ${modulos.map((m) => `<tr><td colspan="6" style="background:var(--canvas);font-weight: 600;font-size:13px;color:var(--ink-muted)">${esc(m)}</td></tr>`
            + d.funcionalidades.filter((f) => f.modulo === m).map((f) => `<tr data-txt="${esc([f.id, f.nome, f.descricao, f.onde, f.modulo].join(' ').toLowerCase())}">
              <td><code>${f.id}</code></td><td><div class="nome-linha">${esc(f.nome)}</div><div class="sub">${esc(f.descricao)}</div></td>
              <td class="esconde-m sub">${esc(f.onde)}</td><td class="esconde-m"><code style="font-size:12px">${esc(f.permissao)}</code></td>
              <td>${f.testes}</td><td>${u ? SEL[f.status] : '<span class="sub">Não executado</span>'}</td></tr>`).join('')).join('')}
          <tr class="sem-resultado" hidden><td colspan="6" class="vazio-td">Nenhuma funcionalidade encontrada.</td></tr>
          </table></div>
        ${u && u.total ? `<details class="secao"><summary class="t-card-title" style="cursor:pointer">Todos os testes da última execução (${u.total})</summary>
          <table class="tabela" style="margin-top:var(--s-sm)"><tr><th>Teste</th><th>Resultado</th><th>Tempo</th></tr>
          ${u.testes.map((t) => `<tr><td style="padding-left:${12 + (t.nivel || 0) * 4}px">${esc(t.nome)}</td><td>${t.pulado ? SEL.pulado : t.ok ? SEL.passou : SEL.falhou}</td><td class="sub">${t.duracaoMs ?? '—'} ms</td></tr>`).join('')}</table></details>` : ''}`;
    },
    identidade() {
      const i = identidade;
      return `<div class="barra"><h2>Identidade visual</h2></div>
        <div class="ident">
          <form class="cartao" id="form-ident">
            <label class="l">Nome da escola<input class="campo" name="nomeEscola" maxlength="80" value="${esc(i.nomeEscola)}"><span class="dica">Exibido no lugar da logo quando nenhuma for enviada, e no título das páginas.</span></label>
            <div class="l">Logo
              <div class="logo-area" id="logo-area">${i.logo ? `<img src="/marca/${encodeURIComponent(i.logo)}" alt="">` : '<span class="dica">Nenhuma logo enviada</span>'}</div>
              <div style="display:flex;gap:var(--s-xs);flex-wrap:wrap">
                <label class="btn btn-secundario">${icone('upload')} Enviar logo<input type="file" id="logo-arq" accept="image/png,image/svg+xml,image/jpeg,image/webp" hidden></label>
                <button type="button" class="btn btn-perigo" id="logo-remover" ${i.logo ? '' : 'hidden'}>Remover logo</button>
              </div>
              <ul class="especs">
                <li><b>Formato recomendado:</b> SVG ou PNG com fundo transparente</li>
                <li><b>Proporção:</b> horizontal, cerca de 4:1 (ex.: 800 × 200 px). Logos quadradas também funcionam</li>
                <li><b>Tamanho mínimo:</b> 400 × 100 px, para ficar nítida na TV</li>
                <li><b>Arquivo:</b> até 100 KB (PNG/JPG maiores são reduzidos automaticamente). Use uma versão legível sobre fundo claro (#f4f6f3)</li>
                <li>Exibida com 48 px de altura no painel e 36 px no admin</li>
              </ul>
            </div>
            <div class="linha">
              <label class="l">Cor primária<div class="cor"><input type="color" name="corPrimaria" value="${i.corPrimaria}"><input class="campo" data-hex="corPrimaria" value="${i.corPrimaria}" maxlength="7"></div><span class="dica">Botões e etiqueta da turma.</span></label>
              <label class="l">Cor de destaque<div class="cor"><input type="color" name="corDestaque" value="${i.corDestaque}"><input class="campo" data-hex="corDestaque" value="${i.corDestaque}" maxlength="7"></div><span class="dica">Contador da fila e chegada nova.</span></label>
            </div>

            <div class="sep-secao"><h3 class="t-card-title" style="margin:0">Menu da administração</h3><span class="dica">Cor da fonte das abas e cor ao passar o mouse (também usada na aba aberta). Escolha uma para cada modo; deixe em branco para usar a cor padrão.</span></div>
            <div class="mi-io"><span class="dica">Leve as cores do menu (modo claro e escuro, gerais e de cada item) para outra instalação:</span>
              <button type="button" class="btn btn-secundario" id="mi-exportar">${icone('documento')} Exportar cores (JSON)</button>
              <label class="btn btn-secundario">${icone('upload')} Importar cores (JSON)<input type="file" id="mi-importar" accept="application/json,.json" hidden></label></div>
            ${[['Claro', 'Modo claro'], ['Escuro', 'Modo escuro']].map(([m, rot]) => `<div class="linha">
              ${[['menuCor' + m, 'Fonte', rot], ['menuHover' + m, 'Passar o mouse', rot]].map(([k, t, r]) => `<label class="l">${t} · ${r}<div class="cor"><input type="color" name="${k}" value="${i[k] || CORES_MENU_PADRAO[k]}"><input class="campo" data-hex="${k}" value="${i[k] || ''}" maxlength="7" placeholder="padrão ${CORES_MENU_PADRAO[k]}"></div></label>`).join('')}
            </div>`).join('')}
            <div class="l">Cores por item do menu <span class="dica">Fonte e fundo de cada aba, normal e ao passar o mouse (também a aba aberta). Sem cor de mouse = a cor normal do item; sem cor nenhuma = cor geral acima. Clique no quadrado para escolher; × volta ao padrão.</span>
              <div class="mi-topo"><div class="mi-modos"><button type="button" data-mi-modo="claro" class="ativo">Modo claro</button><button type="button" data-mi-modo="escuro">Modo escuro</button></div>
                <button type="button" class="btn btn-terciario" id="mi-copiar">Copiar do modo escuro</button></div>
              <div id="mi-editor"></div>
            </div>

            <div class="sep-secao"><h3 class="t-card-title" style="margin:0">Tela de login</h3><span class="dica">Vale para o login da administração e do painel da TV.</span></div>
            <div class="linha">
              <label class="l">Título<input class="campo" name="loginTitulo" maxlength="80" value="${esc(i.loginTitulo || '')}" placeholder="Bem-vindo"></label>
              <label class="l">Cor de fundo<div class="cor"><input type="color" name="loginCorFundo" value="${i.loginCorFundo}"><input class="campo" data-hex="loginCorFundo" value="${i.loginCorFundo}" maxlength="7"></div></label>
            </div>
            <label class="l">Mensagem <span class="dica">opcional</span><input class="campo" name="loginMensagem" maxlength="240" value="${esc(i.loginMensagem || '')}" placeholder="Ex.: Use o usuário fornecido pela secretaria."></label>
            <div class="linha">
              <div class="l">Logo do login <span class="dica">se vazio, usa a logo principal</span>
                <div class="logo-area pequena" id="llogo-area">${i.loginLogo ? `<img src="/marca/${encodeURIComponent(i.loginLogo)}" alt="">` : '<span class="dica">Usando a logo principal</span>'}</div>
                <div style="display:flex;gap:var(--s-xs);flex-wrap:wrap">
                  <label class="btn btn-secundario">${icone('upload')} Enviar<input type="file" id="llogo-arq" accept="image/png,image/svg+xml,image/jpeg,image/webp" hidden></label>
                  <button type="button" class="btn btn-perigo" id="llogo-remover" ${i.loginLogo ? '' : 'hidden'}>Remover</button>
                </div>
                <ul class="especs"><li>SVG ou PNG transparente, até 100 KB (PNG maior é reduzido automaticamente)</li><li>Horizontal até 4:1 ou quadrada, mín. 300 px de largura</li><li>Exibida com até 72 px de altura</li></ul>
              </div>
              <div class="l">Imagem de fundo <span class="dica">opcional</span>
                <div class="logo-area pequena" id="lfundo-area">${i.loginFundo ? `<img src="/marca/${encodeURIComponent(i.loginFundo)}" alt="" style="max-height:100%;width:100%;object-fit:cover;border-radius:6px">` : '<span class="dica">Sem imagem, usa a cor de fundo</span>'}</div>
                <div style="display:flex;gap:var(--s-xs);flex-wrap:wrap">
                  <label class="btn btn-secundario">${icone('upload')} Enviar<input type="file" id="lfundo-arq" accept="image/jpeg,image/png,image/webp" hidden></label>
                  <button type="button" class="btn btn-perigo" id="lfundo-remover" ${i.loginFundo ? '' : 'hidden'}>Remover</button>
                </div>
                <ul class="especs"><li>JPG ou WEBP, 1920 × 1080 px (16:9)</li><li>Até 100 KB: imagens maiores são comprimidas automaticamente</li><li>Prefira imagens suaves: o cartão de login fica por cima, no centro</li></ul>
              </div>
            </div>
            <div class="erro-txt" id="ident-erro"></div>
            <div style="display:flex;gap:var(--s-xs);justify-content:flex-end">
              <button type="button" class="btn btn-terciario" id="ident-padrao">Restaurar cores padrão</button>
              <button class="btn btn-primario">Salvar identidade</button>
            </div>
          </form>
          <div>
            <div class="t-eyebrow" style="margin-bottom:var(--s-xs)">Prévia do menu da administração</div>
            <div class="previa-menu" id="previa-menu"></div>
            <div class="t-eyebrow" style="margin:var(--s-lg) 0 var(--s-xs)">Prévia do painel</div>
            <div class="previa" id="previa"></div>
            <div class="t-eyebrow" style="margin:var(--s-lg) 0 var(--s-xs)">Prévia da tela de login</div>
            <div class="previa previa-login" id="previa-login"></div>
          </div>
        </div>`;
    },
  };

  // Identidade: estado do formulário e prévia ao vivo
  let identForm = null;
  // Padrões das cores do menu (iguais a --ink-muted/--ink de tema.css) e fundo de cada modo, para o aviso de contraste.
  const CORES_MENU_PADRAO = { menuCorClaro: '#6e6e73', menuHoverClaro: '#1d1d1f', menuCorEscuro: '#a1a1a6', menuHoverEscuro: '#f5f5f7' };
  const FUNDO_MENU = { Claro: '#e9ebe8', Escuro: '#252527' };
  const luminancia = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrasteEntre = (a, b) => { const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  // Cores por item do menu: propriedade → [rótulo, variável CSS usada em admin.css]
  const PROPS_ITEM = [['cor', 'Fonte', '--mi-cor'], ['fundo', 'Fundo', '--mi-fundo'], ['corHover', 'Fonte (mouse)', '--mi-cor-h'], ['fundoHover', 'Fundo (mouse)', '--mi-fundo-h']];
  let miModo = 'claro';
  const itensMenu = () => [...document.querySelectorAll('#abas button[data-aba]')].map((b) => [b.dataset.aba, b.textContent.trim()]);
  const corItem = (aba, modo, p) => identForm?.menuItens?.[aba]?.[modo]?.[p] || null;
  /** Cores que o item terá no modo M ('Claro'/'Escuro'): as próprias ou as gerais. fundo null = fundo do menu. */
  function coresEfetivas(aba, M) {
    const modo = M.toLowerCase();
    const fundo = corItem(aba, modo, 'fundo');
    return { cor: corItem(aba, modo, 'cor') || identForm['menuCor' + M] || CORES_MENU_PADRAO['menuCor' + M], fundo,
      corHover: corItem(aba, modo, 'corHover') || corItem(aba, modo, 'cor') || identForm['menuHover' + M] || CORES_MENU_PADRAO['menuHover' + M], fundoHover: corItem(aba, modo, 'fundoHover') || fundo };
  }
  function definirCorItem(aba, p, valor) {
    const m = identForm.menuItens;
    if (valor) { ((m[aba] ??= {})[miModo] ??= {})[p] = valor; return; }
    if (!m[aba]?.[miModo]) return;
    delete m[aba][miModo][p];
    if (!Object.keys(m[aba][miModo]).length) delete m[aba][miModo];
    if (!Object.keys(m[aba]).length) delete m[aba];
  }
  function editorItens() {
    const el = $('#mi-editor'); if (!el || !identForm) return;
    const M = miModo === 'claro' ? 'Claro' : 'Escuro';
    document.querySelectorAll('[data-mi-modo]').forEach((b) => b.classList.toggle('ativo', b.dataset.miModo === miModo));
    $('#mi-copiar').textContent = `Copiar do modo ${miModo === 'claro' ? 'escuro' : 'claro'}`;
    el.innerHTML = `<table class="mi-tabela"><thead><tr><th>Item</th>${PROPS_ITEM.map(([, t]) => `<th>${t}</th>`).join('')}<th></th></tr></thead><tbody>${itensMenu().map(([aba, rot]) => {
      const ef = coresEfetivas(aba, M);
      const mostra = { cor: ef.cor, fundo: ef.fundo || FUNDO_MENU[M], corHover: ef.corHover, fundoHover: ef.fundoHover || FUNDO_MENU[M] };
      return `<tr data-mi="${esc(aba)}"><td>${esc(rot)}</td>${PROPS_ITEM.map(([p, t]) => { const v = corItem(aba, miModo, p);
        return `<td><span class="mi-cel${v ? '' : ' vazio'}"><input type="color" data-mi-prop="${p}" value="${v || mostra[p]}" title="${t} · ${esc(rot)}${v ? '' : ' (padrão)'}"><button type="button" data-mi-x="${p}" title="Voltar ao padrão" ${v ? '' : 'hidden'}>×</button></span></td>`; }).join('')}
        <td><button type="button" data-mi-limpar title="Tirar todas as cores deste item neste modo" ${identForm.menuItens[aba]?.[miModo] ? '' : 'hidden'}>Limpar</button></td></tr>`;
    }).join('')}</tbody></table>`;
  }
  function previaMenu() {
    const el = $('#previa-menu'); if (!el || !identForm) return;
    el.innerHTML = ['Claro', 'Escuro'].map((M) => {
      const modo = M.toLowerCase(), ruins = [];
      const texto = identForm['menuCor' + M] || CORES_MENU_PADRAO['menuCor' + M], hover = identForm['menuHover' + M] || CORES_MENU_PADRAO['menuHover' + M];
      const abas = itensMenu().map(([aba, rot]) => {
        const ef = coresEfetivas(aba, M);
        if (contrasteEntre(ef.cor, ef.fundo || FUNDO_MENU[M]) < 3 || contrasteEntre(ef.corHover, ef.fundoHover || FUNDO_MENU[M]) < 3) ruins.push(rot);
        const vars = PROPS_ITEM.filter(([p]) => corItem(aba, modo, p)).map(([p, , v]) => `${v}:${corItem(aba, modo, p)}`).join(';');
        return `<span class="${aba === 'identidade' ? 'pm-ativo' : ''}" style="${vars}">${esc(rot)}</span>`;
      }).join('');
      return `<div class="pm pm-${modo}" style="--pm-texto:${texto};--pm-hover:${hover}"><span class="pm-rotulo">Modo ${modo} · passe o mouse nos itens</span>
        <div class="pm-abas">${abas}</div>
        ${ruins.length ? `<span class="pm-aviso">Pouco contraste (difícil de ler): ${esc(ruins.join(', '))}.</span>` : ''}</div>`;
    }).join('');
  }

  // Cores do menu em JSON (exportar desta instalação, importar em outra). Só o menu da administração.
  const FORMATO_MENU = 'sipre-cores-menu';
  const ABA_OK = /^[a-z][a-z0-9-]{0,30}$/, HEX_OK = /^#[0-9a-f]{6}$/i;
  function exportarCoresMenu() {
    const dados = { formato: FORMATO_MENU, versao: 1, exportadoEm: new Date().toISOString(),
      ...Object.fromEntries(Object.keys(CORES_MENU_PADRAO).map((k) => [k, identForm[k] || null])), menuItens: identForm.menuItens };
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' })),
      download: `cores-menu-${hojeISO()}.json` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Cores do menu exportadas (o que está na tela, inclusive o que ainda não foi salvo).');
  }
  /** Lê e valida o JSON; devolve as cores e os itens que não existem neste menu (ignorados). */
  function lerCoresMenu(texto) {
    let d; try { d = JSON.parse(texto); } catch { throw new Error('O arquivo não é um JSON válido.'); }
    if (!d || d.formato !== FORMATO_MENU) throw new Error('Este arquivo não é uma exportação das cores do menu (Identidade visual → Exportar cores).');
    const cor = (v, onde) => { if (v === null || v === undefined || v === '') return null; if (typeof v !== 'string' || !HEX_OK.test(v)) throw new Error(`Cor inválida em ${onde}: ${String(v).slice(0, 20)}`); return v.toLowerCase(); };
    const gerais = Object.fromEntries(Object.keys(CORES_MENU_PADRAO).map((k) => [k, cor(d[k], k)]));
    if (d.menuItens !== undefined && (typeof d.menuItens !== 'object' || d.menuItens === null || Array.isArray(d.menuItens))) throw new Error('Cores por item inválidas.');
    const existentes = new Set(itensMenu().map(([aba]) => aba)), itens = {}, ignorados = [];
    for (const [aba, modos] of Object.entries(d.menuItens || {})) {
      if (!ABA_OK.test(aba) || !existentes.has(aba)) { ignorados.push(String(aba).slice(0, 30)); continue; }
      const item = {};
      for (const modo of ['claro', 'escuro']) {
        const c = {};
        for (const [p] of PROPS_ITEM) { const v = cor(modos?.[modo]?.[p], `${aba} · ${modo}`); if (v) c[p] = v; }
        if (Object.keys(c).length) item[modo] = c;
      }
      if (Object.keys(item).length) itens[aba] = item;
    }
    return { gerais, itens, ignorados };
  }

  function montarIdentidade() {
    const f = $('#form-ident'); if (!f) return;
    identForm = { ...identidade, logoNovo: null, removerLogo: false, loginLogoNovo: null, removerLoginLogo: false, loginFundoNovo: null, removerLoginFundo: false };
    identForm.menuItens = JSON.parse(JSON.stringify(identidade.menuItens || {}));
    const previa = () => {
      const contraste = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); const L = 0.2126 * r + 0.7152 * g + 0.0722 * b; return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.05) ? '#fff' : '#111'; };
      const logoSrc = identForm.logoNovo || (!identForm.removerLogo && identidade.logo ? '/marca/' + encodeURIComponent(identidade.logo) : null);
      $('#previa').innerHTML = `<div class="p-topo"><div class="marca">${logoSrc ? `<img src="${logoSrc}" alt="">` : `<span class="nome-escola">${esc(f.nomeEscola.value || 'Escola')}</span>`}</div>
          <span style="font-weight: 600">Fila de retirada</span><span class="p-pill" style="background:${identForm.corDestaque};color:${contraste(identForm.corDestaque)}">3</span></div>
        <div class="p-corpo"><div class="p-item" style="border-color:${identForm.corDestaque}">
          <div style="display:flex;justify-content:space-between;align-items:center"><span class="nome-linha">Maria Souza</span><span class="sub">Chegou às 17:02</span></div>
          <div><span class="p-pill" style="background:${identForm.corPrimaria};color:${contraste(identForm.corPrimaria)}">2º Ano B</span></div>
          <div style="display:flex;justify-content:flex-end"><span class="btn" style="background:${identForm.corPrimaria};color:${contraste(identForm.corPrimaria)}">${icone('check')} Entregue</span></div>
        </div></div>`;
      // Prévia do login
      const src = (novo, remover, atual) => novo || (!remover && atual ? '/marca/' + encodeURIComponent(atual) : null);
      const llogo = src(identForm.loginLogoNovo, identForm.removerLoginLogo, identidade.loginLogo) || logoSrc;
      const lfundo = src(identForm.loginFundoNovo, identForm.removerLoginFundo, identidade.loginFundo);
      const pl = $('#previa-login');
      pl.style.backgroundColor = identForm.loginCorFundo;
      pl.style.backgroundImage = lfundo ? `url("${lfundo}")` : 'none';
      pl.innerHTML = `<div class="pl-cartao">${llogo ? `<img src="${llogo}" alt="">` : `<span class="nome-linha">${esc(f.nomeEscola.value || 'Escola')}</span>`}
        <div class="nome-linha" style="font-size:15px">${esc(f.loginTitulo.value || 'Bem-vindo')}</div>
        ${f.loginMensagem.value ? `<div class="sub" style="font-size:11px">${esc(f.loginMensagem.value)}</div>` : ''}
        <div class="pl-campo"></div><div class="pl-campo"></div><div class="pl-botao" style="background:${identForm.corPrimaria}"></div></div>`;
    };
    const syncCor = (nome, valor) => {
      if (nome in CORES_MENU_PADRAO && valor === '') { identForm[nome] = null; f[nome].value = CORES_MENU_PADRAO[nome]; $(`[data-hex=${nome}]`, f).value = ''; previaMenu(); editorItens(); return; }
      if (!/^#[0-9a-f]{6}$/i.test(valor)) return;
      identForm[nome] = valor.toLowerCase();
      f[nome].value = identForm[nome]; $(`[data-hex=${nome}]`, f).value = identForm[nome];
      previa(); previaMenu(); if (nome in CORES_MENU_PADRAO) editorItens();
    };
    for (const nome of ['corPrimaria', 'corDestaque', 'loginCorFundo', ...Object.keys(CORES_MENU_PADRAO)]) {
      f[nome].oninput = () => syncCor(nome, f[nome].value);
      $(`[data-hex=${nome}]`, f).oninput = (e) => syncCor(nome, e.target.value.trim());
    }
    f.nomeEscola.oninput = previa; f.loginTitulo.oninput = previa; f.loginMensagem.oninput = previa;
    // Upload genérico de imagem da identidade (logo do login, fundo)
    const configurarUpload = (prefixo, chaveNovo, chaveRemover, tipo, vazio, estiloImg = '') => {
      $(`#${prefixo}-arq`).onchange = async (e) => {
        const arq = e.target.files[0]; if (!arq) return;
        try { identForm[chaveNovo] = await ajustarImagem(arq, tipo); }
        catch (err) { $('#ident-erro').textContent = err.message || `Não foi possível abrir "${arq.name}".`; e.target.value = ''; return; }
        identForm[chaveRemover] = false;
        $('#ident-erro').textContent = arq.size > LIMITE_KB * 1024 ? `Imagem ajustada de ${Math.ceil(arq.size / 1024)} KB para ${Math.ceil(bytesDataUrl(identForm[chaveNovo]) / 1024)} KB (limite 100 KB).` : '';
        $(`#${prefixo}-area`).innerHTML = `<img src="${identForm[chaveNovo]}" alt="" style="${estiloImg}">`; $(`#${prefixo}-remover`).hidden = false; previa();
        e.target.value = '';
      };
      $(`#${prefixo}-remover`).onclick = () => { identForm[chaveNovo] = null; identForm[chaveRemover] = true; $(`#${prefixo}-area`).innerHTML = `<span class="dica">${vazio}</span>`; $(`#${prefixo}-remover`).hidden = true; previa(); };
    };
    configurarUpload('llogo', 'loginLogoNovo', 'removerLoginLogo', 'logo', 'Usando a logo principal');
    configurarUpload('lfundo', 'loginFundoNovo', 'removerLoginFundo', 'fundo', 'Sem imagem, usa a cor de fundo', 'max-height:100%;width:100%;object-fit:cover;border-radius:6px');
    $('#logo-arq').onchange = async (e) => {
      const arq = e.target.files[0]; if (!arq) return;
      try { identForm.logoNovo = await ajustarImagem(arq, 'logo'); } catch (err) { $('#ident-erro').textContent = err.message; e.target.value = ''; return; }
      identForm.removerLogo = false; e.target.value = '';
      const img = await arquivoParaImg(arq);
      $('#ident-erro').textContent = img.naturalWidth && img.naturalWidth < 400 && !arq.type.includes('svg') ? `Aviso: logo com ${img.naturalWidth} px de largura pode ficar borrada na TV (recomendado ≥ 400 px).` : '';
      $('#logo-area').innerHTML = `<img src="${identForm.logoNovo}" alt="">`; $('#logo-remover').hidden = false; previa();
    };
    $('#logo-remover').onclick = () => { identForm.logoNovo = null; identForm.removerLogo = true; $('#logo-area').innerHTML = '<span class="dica">Nenhuma logo enviada</span>'; $('#logo-remover').hidden = true; previa(); };
    $('#ident-padrao').onclick = () => { syncCor('corPrimaria', '#38c808'); syncCor('corDestaque', '#38c808'); syncCor('loginCorFundo', '#f4f6f3'); for (const k of Object.keys(CORES_MENU_PADRAO)) syncCor(k, ''); identForm.menuItens = {}; editorItens(); previaMenu(); };
    f.onsubmit = async (e) => {
      e.preventDefault(); $('#ident-erro').textContent = '';
      try {
        identidade = await api('PUT', '/api/identidade', { nomeEscola: f.nomeEscola.value, corPrimaria: identForm.corPrimaria, corDestaque: identForm.corDestaque,
          logo: identForm.logoNovo || undefined, removerLogo: identForm.removerLogo,
          loginTitulo: f.loginTitulo.value, loginMensagem: f.loginMensagem.value, loginCorFundo: identForm.loginCorFundo,
          ...Object.fromEntries(Object.keys(CORES_MENU_PADRAO).map((k) => [k, identForm[k] || ''])), menuItens: identForm.menuItens,
          loginLogoNovo: identForm.loginLogoNovo || undefined, removerLoginLogo: identForm.removerLoginLogo,
          loginFundoNovo: identForm.loginFundoNovo || undefined, removerLoginFundo: identForm.removerLoginFundo });
        aplicarMarca(identidade, 'Administração'); toast('Identidade salva. Os painéis abertos já foram atualizados.'); render();
      } catch (err) { $('#ident-erro').textContent = err.message; }
    };
    // Editor de cores por item: escolher (sem redesenhar, para não fechar o seletor), × volta ao padrão, Limpar, modo e copiar
    const editor = $('#mi-editor');
    editor.oninput = (e) => {
      const i = e.target.closest('[data-mi-prop]'); if (!i) return;
      definirCorItem(i.closest('[data-mi]').dataset.mi, i.dataset.miProp, i.value.toLowerCase());
      i.parentElement.classList.remove('vazio'); i.parentElement.querySelector('[data-mi-x]').hidden = false;
      i.closest('tr').querySelector('[data-mi-limpar]').hidden = false; previaMenu();
    };
    editor.onclick = (e) => {
      const tr = e.target.closest('[data-mi]'); if (!tr) return;
      const x = e.target.closest('[data-mi-x]');
      if (x) definirCorItem(tr.dataset.mi, x.dataset.miX, null);
      else if (e.target.closest('[data-mi-limpar]')) for (const [p] of PROPS_ITEM) definirCorItem(tr.dataset.mi, p, null);
      else return;
      editorItens(); previaMenu();
    };
    document.querySelectorAll('[data-mi-modo]').forEach((b) => { b.onclick = () => { miModo = b.dataset.miModo; editorItens(); }; });
    $('#mi-copiar').onclick = () => {
      const outro = miModo === 'claro' ? 'escuro' : 'claro';
      for (const [aba, m] of Object.entries(identForm.menuItens)) {
        if (m[outro]) m[miModo] = { ...m[outro] }; else delete m[miModo];
        if (!Object.keys(m).length) delete identForm.menuItens[aba];
      }
      editorItens(); previaMenu();
    };
    $('#mi-exportar').onclick = exportarCoresMenu;
    $('#mi-importar').onchange = async (e) => {
      const arq = e.target.files[0]; e.target.value = ''; if (!arq) return;
      $('#ident-erro').textContent = '';
      try {
        if (arq.size > 200 * 1024) throw new Error('Arquivo grande demais para ser uma exportação das cores do menu.');
        const { gerais, itens, ignorados } = lerCoresMenu(await arq.text());
        if (!confirm('Substituir as cores do menu (modo claro e escuro, gerais e de cada item) pelas do arquivo? Nada é gravado até você clicar em Salvar.')) return;
        for (const [k, v] of Object.entries(gerais)) syncCor(k, v || '');
        identForm.menuItens = itens; editorItens(); previaMenu();
        toast(`Cores do menu importadas de "${arq.name}". Confira a prévia e clique em Salvar.`);
        if (ignorados.length) $('#ident-erro').textContent = `Itens do arquivo que não existem neste menu foram ignorados: ${ignorados.join(', ')}.`;
      } catch (err) { $('#ident-erro').textContent = err.message; }
    };
    miModo = 'claro'; editorItens();
    previa(); previaMenu();
  }

  let abaRenderizada = null;
  /** Move o indicador do controle segmentado até a aba ativa. */
  function moverIndicador(semTransicao) {
    const nav = $('#abas'), ativa = nav?.querySelector('button.ativo:not([hidden])'), ind = nav?.querySelector('.indicador');
    if (!ind) return;
    if (!ativa) { ind.style.width = '0'; return; }
    nav.classList.toggle('sem-transicao', !!semTransicao);
    ind.style.width = ativa.offsetWidth + 'px';
    ind.style.transform = `translateX(${ativa.offsetLeft}px)`;
    if (semTransicao) requestAnimationFrame(() => nav.classList.remove('sem-transicao'));
    ativa.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: semTransicao ? 'auto' : 'smooth' });
  }
  window.addEventListener('resize', () => moverIndicador(true));
  /** Números dos cartões de resumo contam até o valor (somente ao entrar na aba). */
  function contarNumeros(raiz) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    raiz.querySelectorAll('.resumo .num').forEach((el) => {
      const m = /^(\d+)(.*)$/.exec(el.textContent.trim());
      if (!m || Number(m[1]) < 2) return;
      const alvo = Number(m[1]), resto = m[2], t0 = performance.now(), dur = 520;
      const passo = (t) => { const p = Math.min(1, (t - t0) / dur); el.textContent = Math.round(alvo * (1 - Math.pow(1 - p, 3))) + resto; if (p < 1) requestAnimationFrame(passo); };
      requestAnimationFrame(passo);
    });
  }

  async function render() {
    document.querySelectorAll('#abas button').forEach((b) => { b.hidden = !pode(b.dataset.perm); b.classList.toggle('ativo', b.dataset.aba === aba); });
    if (!aba) { $('#conteudo').innerHTML = `<div class="cartao"><h3 class="t-card-title" style="margin:0 0 8px">Sem acesso à administração</h3>
      <p class="muted" style="margin:0">Seu perfil (${esc(eu?.perfil)}) não tem permissões nesta área.${pode('painel.ver') ? ' Use o <a href="#" data-acao="abrir-painel">painel de retirada</a>.' : ''}</p></div>`; return; }
    const trocouAba = abaRenderizada !== aba;
    moverIndicador(abaRenderizada === null);
    try { $('#conteudo').innerHTML = await telas[aba](); } catch (e) { $('#conteudo').innerHTML = `<p class="erro-txt">${esc(e.message)}</p>`; }
    marcarObrigatorios($('#conteudo'));
    if (trocouAba) {
      // Entrada suave do conteúdo e das primeiras linhas das tabelas — só quando a aba muda (atualizações automáticas não piscam).
      const c = $('#conteudo');
      c.classList.remove('entrar'); void c.offsetWidth; c.classList.add('entrar');
      c.querySelectorAll('.tabela > tbody').forEach((tb) => tb.classList.add('escalonar'));
      contarNumeros(c);
      abaRenderizada = aba;
    }
    if (aba === 'identidade') montarIdentidade();
    const fr = $('#form-retencao');
    if (fr) fr.onsubmit = async (e) => {
      e.preventDefault(); $('#retencao-erro').textContent = '';
      try { const r = await api('PUT', '/api/retencao', { mesesHistorico: Number(fr.mesesHistorico.value), diasFotosEventos: Number(fr.diasFotosEventos.value) });
        toast(`Prazos salvos. Limpeza executada: ${r.ultimoResultado.eventos + r.ultimoResultado.retiradas} registro(s) eliminado(s).`); render(); }
      catch (err) { $('#retencao-erro').textContent = err.message; }
    };
    document.querySelectorAll('form.form-tolerancia').forEach((fh) => {
      fh.onsubmit = async (e) => {
        e.preventDefault(); const erro = $('[data-erro]', fh); erro.textContent = '';
        try {
          const campo = fh.dataset.campo;
          await api('PUT', '/api/horarios', { [campo]: fh[campo].value });
          toast('Tolerância salva'); await carregar(); render();
        } catch (err) { erro.textContent = err.message; }
      };
    });
    const fb = $('#form-backup');
    if (fb) {
      const mostrar = () => fb.querySelectorAll('[data-mostrar]').forEach((el) => { el.hidden = !el.dataset.mostrar.split(' ').includes(fb.periodicidade.value); });
      fb.periodicidade.onchange = mostrar; mostrar();
      fb.onsubmit = async (e) => {
        e.preventDefault(); $('#backup-erro').textContent = '';
        try {
          await api('PUT', '/api/backup', { ativo: fb.ativo.checked, periodicidade: fb.periodicidade.value, hora: fb.hora.value, diaSemana: Number(fb.diaSemana.value),
            intervaloHoras: Number(fb.intervaloHoras.value), pasta: fb.pasta.value, manter: Number(fb.manter.value) });
          toast('Configuração de backup salva'); render();
        } catch (err) { $('#backup-erro').textContent = err.message; }
      };
    }
    // Buscas instantâneas (responsáveis, alunos, turmas)
    const chave = { 'tab-func-mapa': 'mapa', 'tab-disp': 'disp', 'tab-resp': 'resp', 'tab-func': 'func', 'tab-alunos': 'alunos', 'tab-turmas': 'turmas', 'tab-usuarios': 'usuarios' };
    document.querySelectorAll('[data-busca]').forEach((inp) => {
      const id = inp.dataset.busca;
      inp.oninput = () => { filtros[chave[id]] = inp.value; filtrarTabela(id); };
      filtrarTabela(id);
    });
    const selSit = $('[data-busca-sit]');
    if (selSit) selSit.onchange = () => { filtros[selSit.dataset.buscaSit === 'tab-func' ? 'funcTipo' : 'dispSit'] = selSit.value; filtrarTabela(selSit.dataset.buscaSit); };
    const selTurma = $('[data-busca-turma]');
    if (selTurma) selTurma.onchange = () => { filtros.alunosTurma = selTurma.value; filtrarTabela(selTurma.dataset.buscaTurma); };

    // Histórico: período, atalhos, situação/resultado
    const ff = $('#form-filtros');
    if (ff) {
      const lerMais = () => { filtros.turmaH = ff.turmaH.value; filtros.entreguePor = ff.entreguePor.value; filtros.horaInicio = ff.horaInicio.value; filtros.horaFim = ff.horaFim.value; filtros.esperaMin = ff.esperaMin.value; filtros.situacaoH = ff.situacaoH.value; filtros.movimento = ff.movimento.value; };
      ff.onsubmit = (e) => { e.preventDefault(); filtros.inicio = ff.inicio.value || hojeISO(); filtros.fim = ff.fim.value || filtros.inicio; filtros.busca = ff.busca.value.trim(); filtros.dispositivo = ff.dispositivo.value; lerMais(); render(); };
      for (const n of ['turmaH', 'entreguePor', 'situacaoH', 'movimento']) ff[n].onchange = () => ff.requestSubmit();
      ff.dispositivo.onchange = () => ff.requestSubmit();
      ff.querySelectorAll('[data-periodo]').forEach((b) => b.onclick = () => {
        const hoje = new Date(); const iso = (d) => d.toLocaleDateString('sv-SE');
        filtros.fim = iso(hoje);
        filtros.inicio = b.dataset.periodo === 'hoje' ? iso(hoje)
          : b.dataset.periodo === '7' ? iso(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 6))
          : iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
        filtros.busca = ff.busca.value.trim(); filtros.dispositivo = ff.dispositivo.value; lerMais(); render();
      });
      $('#f-tipo').onchange = (e) => { filtros.tipo = e.target.value; render(); };
      $('#f-status').onchange = (e) => { filtros.status = e.target.value; render(); };
      $('#f-resultado').onchange = (e) => { filtros.resultado = e.target.value; render(); };
    }
    const frc = $('#form-recados');
    if (frc) {
      frc.onsubmit = (e) => { e.preventDefault(); lerFiltrosRec(frc); render(); };
      for (const n of ['situacao', 'tipo', 'categoria']) frc[n].onchange = () => frc.requestSubmit();
      frc.querySelectorAll('[data-periodo]').forEach((b) => b.onclick = () => {
        lerFiltrosRec(frc);
        const hoje = new Date(); const iso = (d) => d.toLocaleDateString('sv-SE');
        recFiltros.fim = iso(hoje);
        recFiltros.inicio = b.dataset.periodo === 'hoje' ? iso(hoje)
          : b.dataset.periodo === '7' ? iso(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 6))
          : iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
        if (recFiltros.situacao === 'aberto') recFiltros.situacao = '';
        render();
      });
    }
    const fu = $('#form-func');
    if (fu) {
      const ler = () => { filtros.inicio = fu.inicio.value || hojeISO(); filtros.fim = fu.fim.value || filtros.inicio; filtros.busca = fu.busca.value.trim();
        filtros.dispositivo = fu.dispositivo.value; filtros.pontualidadeF = fu.pontualidade.value; filtros.vinculoF = fu.vinculo.value; filtros.cargoF = fu.cargo.value; };
      fu.onsubmit = (e) => { e.preventDefault(); ler(); render(); };
      fu.dispositivo.onchange = () => fu.requestSubmit();
      fu.pontualidade.onchange = () => fu.requestSubmit();
      fu.vinculo.onchange = () => fu.requestSubmit();
      fu.cargo.onchange = () => fu.requestSubmit();
      fu.querySelectorAll('[data-periodo]').forEach((b) => b.onclick = () => {
        ler();
        const hoje = new Date(); const iso = (d) => d.toLocaleDateString('sv-SE');
        filtros.fim = iso(hoje);
        filtros.inicio = b.dataset.periodo === 'hoje' ? iso(hoje)
          : b.dataset.periodo === '7' ? iso(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 6))
          : iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
        render();
      });
      $('#f-resultado-func').onchange = (e) => { filtros.resultadoF = e.target.value; render(); };
    }
  }

  // -------- Formulários --------
  /** Marca com * os campos obrigatórios (rótulo .l com campo required, ou data-obrig) e põe a legenda "* obrigatório" no formulário. */
  function marcarObrigatorios(raizEl) {
    if (!raizEl) return;
    const forms = raizEl.matches?.('form') ? [raizEl] : [...raizEl.querySelectorAll('form')];
    for (const form of forms) {
      let algum = false;
      form.querySelectorAll('label.l, div.l').forEach((l) => {
        if (!l.hasAttribute('data-obrig') && !l.querySelector('input[required], select[required], textarea[required]')) return;
        algum = true;
        if (l.querySelector(':scope > .rotulo-obrig, :scope > .obrig')) return;
        const txt = [...l.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
        const s = document.createElement('span'); s.className = 'obrig'; s.textContent = '*'; s.title = 'Obrigatório';
        if (!txt) { l.prepend(s); return; }
        // texto + asterisco no mesmo elemento (o rótulo é grid: cada filho vira uma linha)
        const rot = document.createElement('span'); rot.className = 'rotulo-obrig';
        txt.replaceWith(rot); rot.append(txt, s);
      });
      if (algum && !form.querySelector('.legenda-obrig') && !form.matches('.form-tolerancia')) {
        const p = document.createElement('p'); p.className = 'legenda-obrig dica'; p.innerHTML = '<span class="obrig">*</span> obrigatório · os demais campos são opcionais';
        const h = form.querySelector(':scope > h3, :scope > .dlg-topo > h3'); h ? h.after(p) : form.prepend(p);
      }
    }
  }

  /**
   * Janela de formulário: título fixo no topo, só os campos rolam e o rodapé (Cancelar/Salvar) fica sempre visível.
   * Se o html tiver <div class="dlg-colunas">, a janela fica larga (duas colunas no computador, uma no celular).
   */
  function abrirDialogo(html, aoSalvar, aoMontar) {
    const dlg = $('#dlg'), form = $('#dlg-form');
    const m = html.match(/^\s*(<h3>[\s\S]*?<\/h3>)([\s\S]*)$/);
    form.innerHTML = (m ? `<div class="dlg-topo">${m[1]}</div><div class="dlg-corpo">${m[2]}</div>` : `<div class="dlg-corpo">${html}</div>`)
      + `<div class="erro-txt" id="f-erro"></div><div class="rodape"><span style="margin-right:auto" id="f-extra"></span>
      <button type="button" class="btn btn-secundario" data-fechar>Cancelar</button><button class="btn btn-primario" id="f-salvar">Salvar</button></div>`;
    const ctx = aoMontar?.(form) || {};
    marcarObrigatorios(form);
    const fechar = () => { ctx.foto?.parar(); dlg.close(); };
    $('[data-fechar]', form).onclick = fechar;
    form.onsubmit = async (e) => {
      e.preventDefault(); $('#f-salvar').disabled = true; $('#f-erro').textContent = '';
      try { await aoSalvar(form, ctx); fechar(); await carregar(); render(); status(); }
      catch (err) { $('#f-erro').textContent = err.message; }
      finally { $('#f-salvar').disabled = false; }
    };
    dlg.showModal();
  }

  // ---------- Atualização do sistema (pacote .sipre assinado pelo fornecedor) ----------
  const SIT_ATUALIZACAO = { pendente: ['selo-alerta', 'Aplicando…'], aplicada: ['selo-ok', 'Aplicada'], revertida: ['selo-erro', 'Revertida'], recusada: ['selo-erro', 'Recusada'] };
  /** Novidades da versão em uso e, recolhidas, as das versões anteriores. */
  function novidadesVersao(at) {
    const lista = at.novidades || []; if (!lista.length) return '';
    const dataBR = (d) => d.split('-').reverse().join('/');
    const bloco = (n) => `<div class="nov-versao"><b>Versão ${esc(n.versao)}</b> <span class="sub">${esc(dataBR(n.data))}</span><ul>${n.itens.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`;
    const atual = lista.find((n) => n.versao === at.versao) || lista[0];
    const antes = lista.filter((n) => n !== atual);
    return `<details class="novidades" open><summary>Novidades desta versão</summary>${bloco(atual)}
      ${antes.length ? `<details class="novidades-antigas"><summary>Versões anteriores</summary>${antes.map(bloco).join('')}</details>` : ''}</details>`;
  }
  function blocoAtualizacao(at) {
    const fmt = (s) => (s ? new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
    const u = at.ultima, s = u && SIT_ATUALIZACAO[at.pendente ? 'pendente' : u.situacao];
    return `<div class="secao cartao bloco-atualizacao"><div class="barra"><h3 class="t-card-title" style="margin:0 auto 0 0">Versão e atualização</h3>
        <label class="btn btn-secundario${at.pendente ? ' desabilitado' : ''}">${icone('upload')} Atualizar sistema<input type="file" id="arq-atualizacao" accept=".sipre" hidden ${at.pendente ? 'disabled' : ''}></label></div>
      <p style="margin:0">Versão instalada <b>${esc(at.versao || '—')}</b>${at.build ? ` <span class="sub">· build ${esc(fmt(at.build))}</span>` : ' <span class="sub" title="Rodando direto do código (servidor de teste), sem pacote instalado">· código-fonte, sem build (servidor de teste)</span>'}</p>
      ${novidadesVersao(at)}
      ${u ? `<p style="margin:var(--s-xs) 0 0">Última atualização: <span class="selo ${s[0]}">${s[1]}</span> ${esc(u.versao || '')} ${u.build ? '· build ' + esc(fmt(u.build)) : ''} <span class="sub">${esc(fmt(u.em || u.recebidoEm))}</span>${u.erro ? `<br><span class="sub">${esc(u.erro)}</span>` : ''}</p>` : ''}
      <p class="dica" style="margin:var(--s-xs) 0 0">Só são aceitos pacotes <code>.sipre</code> <b>assinados pelo fornecedor</b> e mais novos que o instalado. Cadastros, fotos, histórico e configurações são mantidos;
        se o sistema não voltar depois da troca, a versão anterior é restaurada sozinha.${at.automatica ? '' : ' <b>Nesta instalação a aplicação automática não está disponível</b> (só no Linux, instalado pelo instalar.sh).'}</p></div>`;
  }
  async function enviarAtualizacao(input) {
    const arq = input.files[0]; input.value = '';
    if (!arq || !confirm(`Aplicar a atualização "${arq.name}"?\n\nO sistema fica fora do ar por cerca de 1 minuto (o painel reconecta sozinho).`)) return;
    const r = await fetch('/api/atualizacao', { method: 'POST', body: arq, credentials: 'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.erro || 'Falha ao enviar a atualização'); return; }
    toast(`Pacote ${j.versao} conferido. Aplicando…`);
    await render();
    for (let i = 0; i < 100; i++) { // até ~5 min; o servidor reinicia no meio (falhas de rede são esperadas)
      await new Promise((ok) => setTimeout(ok, 3000));
      try {
        const e = await (await fetch('/api/atualizacao', { credentials: 'same-origin' })).json();
        if (!e.pendente && e.ultima && e.ultima.situacao !== 'pendente') {
          if (e.ultima.situacao === 'aplicada') { toast(`Atualização ${e.ultima.versao} aplicada`); setTimeout(() => location.reload(), 1200); }
          else { toast(`Atualização ${e.ultima.situacao}: ${e.ultima.erro || ''}`); render(); }
          return;
        }
      } catch {}
    }
    toast('A atualização está demorando. Confira em Diagnóstico daqui a pouco.');
  }
  document.addEventListener('change', (e) => { if (e.target.id === 'arq-atualizacao') enviarAtualizacao(e.target); });

  /** Janela só de leitura (sem Salvar). aoFechar: chamado quando a janela fecha. */
  function abrirInfo(html, aoFechar) {
    const dlg = $('#dlg'), form = $('#dlg-form');
    form.innerHTML = html + '<div class="rodape"><button type="button" class="btn btn-primario" data-fechar>Fechar</button></div>';
    form.onsubmit = (e) => e.preventDefault();
    $('[data-fechar]', form).onclick = () => dlg.close();
    if (aoFechar) dlg.addEventListener('close', aoFechar, { once: true });
    dlg.showModal();
    // Abre no topo (o foco automático iria para o botão Fechar, no fim da janela)
    const titulo = form.querySelector('h3'); if (titulo) { titulo.tabIndex = -1; titulo.focus({ preventScroll: true }); }
    dlg.scrollTop = 0; form.scrollTop = 0;
    return form;
  }

  async function mostrarSaude(id) {
    const s = await api('GET', `/api/dispositivos/${id}/saude`);
    const NIVEL = { ok: 'selo-ok', info: '', atencao: 'selo-alerta', erro: 'selo-erro' };
    const ROT = { ok: 'OK', info: 'Info', atencao: 'Atenção', erro: 'Problema' };
    const n = (v) => (v == null ? '—' : v);
    const quando = (v) => (v ? new Date(String(v).replace(' ', 'T')).toLocaleString('pt-BR') : '—');
    const dif = s.relogio ? Math.abs(s.relogio.diferencaSeg) : null;
    abrirInfo(`<h3>Saúde do leitor — ${esc(s.nome)}</h3>
      <div class="saude-alertas">${s.alertas.map((a) => `<div class="saude-alerta"><span class="selo ${NIVEL[a.nivel]}">${ROT[a.nivel]}</span><span>${esc(a.texto)}</span></div>`).join('')}</div>
      <div class="saude-grade">
        <div class="cartao"><div class="t-eyebrow">Pessoas no leitor</div><div class="num">${n(s.leitor?.usuarios)}</div><div class="sub">sistema: ${s.sistema.pessoas} (${s.sistema.enviadas} enviadas)</div></div>
        <div class="cartao"><div class="t-eyebrow">Faces no leitor</div><div class="num">${n(s.leitor?.faces)}</div><div class="sub">${s.sistema.comFoto} com foto no sistema</div></div>
        <div class="cartao"><div class="t-eyebrow">Envios</div><div class="num">${s.sistema.comErro + s.sistema.pendentes}</div><div class="sub">${s.sistema.comErro} com erro · ${s.sistema.pendentes} pendente(s)</div></div>
        <div class="cartao"><div class="t-eyebrow">Relógio</div><div class="num">${dif == null ? '—' : dif < 60 ? dif + ' s' : Math.round(dif / 60) + ' min'}</div><div class="sub">diferença para o servidor</div></div>
      </div>
      <table class="tabela saude-info">
        <tr><td>Situação</td><td>${esc({ conectado: 'Conectado', desconectado: 'Desconectado', pausado: 'Pausado', licenca_vencida: 'Licença inativa', reiniciando: 'Reiniciando', resetando: 'Reset de fábrica em andamento' }[s.situacao] || s.situacao)}</td></tr>
        <tr><td>Modelo / série</td><td>${esc(s.modelo)}${s.serial ? ' · S/N ' + esc(s.serial) : ''}</td></tr>
        <tr><td>Endereço</td><td>${esc(s.ip)}</td></tr>
        <tr><td>Firmware</td><td>${esc(s.firmware || '—')}</td></tr>
        <tr><td>Último contato</td><td>${esc(quando(s.ultimoContato))}</td></tr>
        <tr><td>Último acesso registrado</td><td>${esc(quando(s.ultimoEvento))}</td></tr>
      </table>
      ${s.recursos.length ? `<h4 class="saude-sub">Recursos que dependem do firmware</h4>
      <ul class="saude-recursos">${s.recursos.map((r) => `<li class="${r.disponivel ? 'ok' : ''}">${icone(r.disponivel ? 'check' : 'alerta')} ${esc(r.nome)} <span class="sub">(a partir de ${r.minimo.split('-').reverse().join('/')})</span></li>`).join('')}</ul>` : ''}`);
  }

  function mostrarCamera(id, nome) {
    let timer = null, url = null, ativo = true;
    const form = abrirInfo(`<h3>Câmera ao vivo — ${esc(nome)}</h3>
      <div class="camera-ao-vivo"><img alt="Imagem da câmera do leitor" hidden><div class="camera-estado">Conectando à câmera…</div></div>
      <p class="dica">Imagem atualizada a cada 2 segundos enquanto esta janela estiver aberta. Nada é gravado.</p>`, () => { ativo = false; clearTimeout(timer); if (url) URL.revokeObjectURL(url); });
    const img = $('.camera-ao-vivo img', form), estado = $('.camera-estado', form);
    const atualizar = async () => {
      if (!ativo) return;
      try {
        const r = await fetch(`/api/leitor/${id}/camera?t=${Date.now()}`, { credentials: 'same-origin' });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || 'Falha ao obter a imagem');
        const novo = URL.createObjectURL(await r.blob());
        img.src = novo; img.hidden = false; estado.hidden = true;
        if (url) URL.revokeObjectURL(url); url = novo;
      } catch (e) { estado.hidden = false; estado.textContent = e.message; }
      if (ativo) timer = setTimeout(atualizar, 2000);
    };
    atualizar();
  }

  function formResetFabrica(d) {
    abrirDialogo(`<h3>Reset de fábrica — ${esc(d.nome)}</h3>
      <div class="aviso-perigo">${icone('alerta')}<div><b>Ação irreversível no aparelho.</b> O leitor volta às configurações de fábrica e fica fora do ar por alguns minutos.
        Se o reset apagar o IP, o usuário ou a senha do leitor, ele precisará ser configurado de novo no próprio aparelho e em "Editar" aqui no sistema.</div></div>
      <fieldset class="opcoes-reset">
        <label><input type="radio" name="modo" value="manter" checked> <b>Manter usuários</b><span class="sub">Restaura as configurações de fábrica mantendo as pessoas e faces cadastradas no leitor.</span></label>
        <label><input type="radio" name="modo" value="tudo"> <b>Apagar tudo</b><span class="sub">Limpa todos os dados do leitor. Quando ele voltar, o sistema reenvia todas as pessoas automaticamente.</span></label>
      </fieldset>
      <p class="dica" style="margin:0">A Intelbras recomenda o firmware mais recente antes do reset. Firmware atual: ${esc(d.firmware || 'desconhecido')}.</p>
      <div class="linha"><label class="l">Digite o nome do dispositivo<input class="campo" name="confirmacao" required autocomplete="off" placeholder="${esc(d.nome)}"></label>
      <label class="l">Sua senha<input class="campo" type="password" name="senha" required autocomplete="current-password"></label></div>`,
      async (f) => {
        const modo = f.modo.value;
        if (!confirm(modo === 'tudo' ? 'Confirma APAGAR TODOS os dados do leitor?' : 'Confirma o reset de fábrica mantendo os usuários?')) throw new Error('Reset cancelado');
        const r = await api('POST', `/api/dispositivos/${d.id}/reset-fabrica`, { modo, senha: f.senha.value, confirmacao: f.confirmacao.value });
        toast(r.modo === 'tudo' ? `Reset enviado. Quando o leitor voltar, ${r.pessoasParaReenviar} pessoa(s) serão reenviadas.` : 'Reset enviado. O leitor volta em alguns minutos.');
      },
      (f) => { const b = $('#f-salvar', f); b.textContent = 'Fazer reset'; b.classList.replace('btn-primario', 'btn-perigo'); });
  }

  const botaoExcluir = (f, msg, url) => {
    $('#f-extra', f).innerHTML = '<button type="button" class="btn btn-perigo" data-del>Excluir</button>';
    $('[data-del]', f).onclick = async () => { if (confirm(msg)) { await api('DELETE', url); $('#dlg').close(); await carregar(); render(); } };
  };

  function formRecado(r = {}) {
    const novo = !r.id;
    abrirDialogo(`<h3>${novo ? 'Novo recado' : 'Editar recado'}</h3>
      ${novo ? `<div class="l">Alunos <span class="dica">o recado aparece para qualquer responsável que vier buscá-los</span>
          ${dados.alunos.length ? '<input class="campo busca-alunos" type="search" data-rec-busca placeholder="Pesquisar aluno ou turma" autocomplete="off">' : ''}
          <div class="lista-alunos">${dados.alunos.map((a) => `<label data-txt="${esc([a.nome, a.turma].join(' ').toLowerCase())}"><input type="checkbox" name="rec-aluno" value="${a.id}">${esc(a.nome)} <span class="dica">${esc(a.turma || '')}</span></label>`).join('')
            || '<span class="dica">Nenhum aluno cadastrado.</span>'}</div></div>
        <div class="linha"><label class="l">Tipo<select class="campo" name="tipo"><option value="aviso">Aviso</option><option value="item">Item para devolver</option></select></label>`
        : `<p class="dica" style="margin:0">${esc(r.aluno || '')} · ${esc(rotuloRec(r))}</p><div class="linha">`}
        <label class="l" data-categoria>Categoria<select class="campo" name="categoria">${Object.entries(CAT_REC).map(([v, t]) => `<option value="${v}" ${r.categoria === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <label class="l">Data do recado<input class="campo" type="date" name="data" required value="${esc(r.data || hojeISO())}"
          min="${r.data && r.data < hojeISO() ? esc(r.data) : hojeISO()}" max="${new Date(Date.now() + 365 * 864e5).toLocaleDateString('sv-SE')}">
        <span class="dica" data-dica-data></span></label>
      <label class="l">Texto<textarea class="campo" name="texto" maxlength="300" rows="3" required placeholder="Ex.: Entregar bilhete da reunião de pais">${esc(r.texto || '')}</textarea></label>
      <label style="display:flex;gap:8px;align-items:center;font-size:15px"><input type="checkbox" name="conferir" ${r.conferir ? 'checked' : ''}> Conferir na saída (bloqueia o botão Entregue até o porteiro conferir)</label>
      <p class="dica" style="margin:0" data-dica-item>Itens para devolver sempre exigem conferência: na saída o porteiro marca Devolvido ou Não devolvido (com motivo).</p>`,
      async (f) => {
        const tipo = novo ? f.tipo.value : r.tipo;
        const corpo = { categoria: tipo === 'item' ? f.categoria.value : null, texto: f.texto.value, conferir: f.conferir.checked, data: f.data.value };
        if (novo) {
          const alunos = [...f.querySelectorAll('[name=rec-aluno]:checked')].map((i) => Number(i.value));
          if (!alunos.length) throw new Error('Selecione ao menos um aluno');
          await api('POST', '/api/recados', { ...corpo, tipo, alunos });
          toast(alunos.length > 1 ? `Recado criado para ${alunos.length} alunos` : 'Recado criado');
        } else { await api('PUT', `/api/recados/${r.id}`, corpo); toast('Recado salvo'); }
      },
      (f) => {
        const ajustar = () => {
          const item = (novo ? f.tipo.value : r.tipo) === 'item';
          f.querySelector('[data-categoria]').hidden = !item; f.querySelector('[data-dica-item]').hidden = !item;
          if (item) f.conferir.checked = true; f.conferir.disabled = item;
          const d = f.data.value, hoje = hojeISO(), dd = d ? d.split('-').reverse().join('/') : '';
          f.querySelector('[data-dica-data]').textContent = !d ? '' : item
            ? (d > hoje ? `aparece no painel a partir de ${dd} e fica até a baixa` : 'aparece no painel a partir de hoje e fica até a baixa')
            : (d > hoje ? `aparece no painel só em ${dd}` : 'aparece no painel só hoje');
        };
        f.data.oninput = ajustar;
        if (novo) {
          f.tipo.onchange = () => { if (f.tipo.value === 'aviso') f.conferir.checked = false; ajustar(); };
          const b = f.querySelector('[data-rec-busca]');
          if (b) b.oninput = () => { const t = b.value.toLowerCase().trim(); f.querySelectorAll('.lista-alunos label').forEach((l) => { l.hidden = !!t && !l.dataset.txt.includes(t); }); };
        }
        ajustar();
      });
  }
  function baixaRecado(r) {
    const item = r.tipo === 'item';
    abrirDialogo(`<h3>Dar baixa</h3><p style="margin:0">${esc(r.aluno || '')}: <b>${esc(r.texto)}</b></p>
      ${item ? `<div class="linha"><label style="display:flex;gap:8px;align-items:center;font-size:15px"><input type="radio" name="acao" value="devolvido" checked> Devolvido</label>
          <label style="display:flex;gap:8px;align-items:center;font-size:15px"><input type="radio" name="acao" value="nao_devolvido"> Não devolvido</label></div>
        <label class="l" data-motivo hidden>Motivo<input class="campo" name="motivo" maxlength="200" placeholder="Ex.: responsável preferiu deixar na escola"></label>`
        : '<p class="dica" style="margin:0">O aviso fica registrado como conferido por você.</p>'}`,
      async (f) => {
        const acao = item ? f.acao.value : 'conferido';
        await api('POST', `/api/recados/${r.id}/resolver`, { acao, motivo: item ? f.motivo.value : undefined });
        toast('Baixa registrada');
      },
      (f) => {
        if (item) f.querySelectorAll('[name=acao]').forEach((x) => { x.onchange = () => { const nd = f.acao.value === 'nao_devolvido'; f.querySelector('[data-motivo]').hidden = !nd; f.motivo.required = nd; }; });
      });
    $('#f-salvar').textContent = 'Dar baixa';
  }

  /** Alunos da turma com foto (e, na SIPRE, os que têm a turma como contraturno). Só leitura. */
  function verAlunosTurma(t) {
    if (!t) return;
    const ordem = (x, y) => x.nome.localeCompare(y.nome, 'pt-BR');
    const daTurma = dados.alunos.filter((a) => a.turma_id === t.id).sort(ordem);
    const noCt = dados.alunos.filter((a) => a.contraturno_turma_id && a.contraturno_turma_id === t.id).sort(ordem);
    const iniciais = (n) => String(n || '').split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
    const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const cartao = (a, sub) => `<div class="aluno-card" data-txt="${esc(semAcento(a.nome))}">${a.foto ? `<img src="/fotos/${encodeURIComponent(a.foto)}" alt="" loading="lazy">` : `<div class="sem-foto" title="Sem foto">${esc(iniciais(a.nome))}</div>`}
      <b>${esc(a.nome)}</b>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</div>`;
    const horario = (a) => [a.horario_entrada, a.horario_saida].filter(Boolean).join(' – ');
    abrirDialogo(`<h3>${esc(t.nome)}${t.periodo ? ` <span class="dica">(${esc(t.periodo)})</span>` : ''}</h3>
      <p class="dica" style="margin:-4px 0 0">${daTurma.length === 1 ? '1 aluno' : `${daTurma.length} alunos`} na turma${noCt.length ? ` · ${noCt.length} no contraturno` : ''}</p>
      ${daTurma.length + noCt.length > 8 ? '<input class="campo" type="search" id="busca-turma-alunos" placeholder="Buscar aluno" autocomplete="off"><p class="dica" id="busca-turma-vazia" style="margin:0" hidden>Nenhum aluno encontrado.</p>' : ''}
      <div class="grade-alunos">${daTurma.map((a) => cartao(a, horario(a))).join('') || '<p class="dica" style="margin:0;grid-column:1/-1">Nenhum aluno nesta turma.</p>'}</div>
      ${noCt.length ? `<h4 style="margin:var(--s-xs) 0 0">No contraturno</h4>
      <div class="grade-alunos">${noCt.map((a) => cartao(a, [a.turma, diasTxt(a.contraturno_dias), [a.contraturno_entrada || a.horario_entrada, a.contraturno_saida].filter(Boolean).join(' – ')].filter(Boolean).join(' · '))).join('')}</div>` : ''}`,
      async () => {},
      (f) => {
        $('#f-salvar', f).hidden = true; $('[data-fechar]', f).textContent = 'Fechar';
        const b = $('#busca-turma-alunos', f);
        if (b) {
          b.onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); };
          b.oninput = () => {
            const q = semAcento(b.value.trim()); let n = 0;
            f.querySelectorAll('.aluno-card').forEach((c) => { c.hidden = !!q && !c.dataset.txt.includes(q); if (!c.hidden) n++; });
            $('#busca-turma-vazia', f).hidden = n > 0;
          };
        }
      });
  }

  function formTurma(t = {}) {
    abrirDialogo(`<h3>${t.id ? 'Editar' : 'Nova'} turma</h3>
      <div class="linha"><label class="l">Nome / sala<input class="campo" name="nome" required maxlength="60" value="${esc(t.nome || '')}" placeholder="Ex.: 2º Ano B"></label>
      <label class="l">Período<select class="campo" name="periodo">${['', 'Manhã', 'Tarde', 'Integral'].map((p) => `<option ${t.periodo === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label></div>
      <p class="dica" style="margin:-4px 0 0">Os horários de entrada e saída ficam no cadastro de cada aluno.</p>`,
      async (f) => { const c = { nome: f.nome.value, periodo: f.periodo.value }; t.id ? await api('PUT', `/api/turmas/${t.id}`, c) : await api('POST', '/api/turmas', c); toast('Turma salva'); },
      (f) => { if (t.id) botaoExcluir(f, 'Excluir turma? Os alunos ficarão sem turma.', `/api/turmas/${t.id}`); });
  }

  // Máscara 000.000.000-00 nos campos de CPF (o servidor confere os dígitos verificadores).
  document.addEventListener('input', (e) => {
    const c = e.target.closest?.('input[data-cpf]');
    if (!c) return;
    const d = c.value.replace(/\D/g, '').slice(0, 11);
    c.value = d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
  });

  const DIAS_SEM = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const diasTxt = (d) => String(d || '').split('').map((x) => DIAS_SEM[x]).filter(Boolean).join(', ');
  function formAluno(a = {}) {
    const vinc = (r) => !!a.id && r.alunos.includes(a.id);
    abrirDialogo(`<h3>${a.id ? 'Editar' : 'Novo'} aluno</h3>
      <div class="dlg-colunas"><div class="col">
      <label class="l">Nome<input class="campo" name="nome" required value="${esc(a.nome || '')}"></label>
      <div class="linha"><label class="l">CPF (opcional)<input class="campo" name="cpf" inputmode="numeric" maxlength="14" placeholder="000.000.000-00" data-cpf value="${esc(a.cpf || '')}"></label>
      <label class="l">Turma<select class="campo" name="turma_id" required><option value="">Selecione…</option>${dados.turmas.map((t) => `<option value="${t.id}" ${a.turma_id === t.id ? 'selected' : ''}>${esc(t.nome)}${t.periodo ? ' (' + esc(t.periodo) + ')' : ''}</option>`).join('')}</select></label></div>
      <div class="linha"><label class="l">Horário de entrada<input class="campo" type="time" name="horario_entrada" required value="${esc(a.horario_entrada || '')}"></label>
      <label class="l">Horário de saída<input class="campo" type="time" name="horario_saida" required value="${esc(a.horario_saida || '')}"></label></div>
      <p class="dica" style="margin:-4px 0 0">Quando o responsável passa no leitor: antes do meio entre a entrada e a saída é <b>entrega</b> (compara com a entrada); depois, <b>retirada</b> (compara com a saída).</p>
      <button type="button" class="btn btn-secundario" data-ct-abrir style="justify-self:start" ${a.contraturno_turma_id ? 'hidden' : ''}>+ Contraturno <span class="dica">(opcional)</span></button>
      <div class="bloco-opcional" data-ct-bloco ${a.contraturno_turma_id ? '' : 'hidden'}><h4>Contraturno <span class="dica">(opcional)</span></h4>
        <p class="dica" style="margin:0">Para aluno que, em alguns dias, fica também em outra turma (ex.: oficinas à tarde). Nesses dias o painel e o atraso usam os horários do contraturno.</p>
        <label class="l">Turma do contraturno<select class="campo" name="contraturno_turma_id"><option value="">Não tem contraturno</option>${dados.turmas.map((t) => `<option value="${t.id}" ${a.contraturno_turma_id === t.id ? 'selected' : ''}>${esc(t.nome)}${t.periodo ? ' (' + esc(t.periodo) + ')' : ''}</option>`).join('')}</select></label>
        <div data-ct-detalhes ${a.contraturno_turma_id ? '' : 'hidden'} style="display:grid;gap:var(--s-sm)">
          <div class="l" data-obrig>Dias da semana no contraturno<div class="dias-semana">${[1, 2, 3, 4, 5, 6].map((d) => `<label><input type="checkbox" name="ct_dia" value="${d}" ${String(a.contraturno_dias || '').includes(String(d)) ? 'checked' : ''}>${DIAS_SEM[d]}</label>`).join('')}</div></div>
          <div class="linha"><label class="l">Entrada nos dias de contraturno<input class="campo" type="time" name="contraturno_entrada" value="${esc(a.contraturno_entrada || '')}"></label>
          <label class="l" data-obrig>Saída nos dias de contraturno<input class="campo" type="time" name="contraturno_saida" ${a.contraturno_turma_id ? 'required' : ''} value="${esc(a.contraturno_saida || '')}"></label></div>
          <p class="dica" style="margin:0">Entrada em branco = a entrada normal do aluno.</p>
        </div></div>
      </div><div class="col">
      <div class="l">Foto do aluno <span class="dica">Exibida no painel</span><div id="f-foto"></div></div>
      <div class="l">Responsáveis que podem retirar
        ${dados.responsaveis.length ? `<input class="campo busca-alunos" type="search" id="busca-resps" placeholder="Pesquisar responsável" autocomplete="off">` : ''}
        <div class="lista-alunos">${[...dados.responsaveis]
          .sort((x, y) => (vinc(y) - vinc(x)) || x.nome.localeCompare(y.nome))
          .map((r) => `<label data-txt="${esc([r.nome, r.parentesco].join(' ').toLowerCase())}"><input type="checkbox" name="resps" value="${r.id}" ${vinc(r) ? 'checked' : ''}>${esc(r.nome)} <span class="dica">${esc(r.parentesco || '')}${r.ativo ? '' : ' · inativo'}</span></label>`).join('')
          || '<span class="dica">Nenhum responsável cadastrado.</span>'}</div></div>
      </div></div>`,
      async (f, ctx) => {
        const ctId = Number(f.contraturno_turma_id.value) || null;
        const c = { nome: f.nome.value, cpf: f.cpf.value, turma_id: Number(f.turma_id.value) || null, foto: ctx.foto.valor(), horario_entrada: f.horario_entrada.value, horario_saida: f.horario_saida.value,
          contraturno_turma_id: ctId, contraturno_dias: ctId ? [...f.querySelectorAll('[name=ct_dia]:checked')].map((i) => i.value).join('') : '',
          contraturno_entrada: ctId ? f.contraturno_entrada.value : '', contraturno_saida: ctId ? f.contraturno_saida.value : '',
          responsaveis: [...f.querySelectorAll('[name=resps]:checked')].map((i) => Number(i.value)) };
        a.id ? await api('PUT', `/api/alunos/${a.id}`, c) : await api('POST', '/api/alunos', c);
        toast(c.responsaveis.length ? `Aluno salvo · ${c.responsaveis.length} responsável(is) pode(m) retirar` : 'Aluno salvo · nenhum responsável vinculado');
      },
      (f) => { if (a.id) botaoExcluir(f, 'Excluir aluno?', `/api/alunos/${a.id}`);
        f.contraturno_turma_id.onchange = () => { const tem = !!f.contraturno_turma_id.value; $('[data-ct-detalhes]', f).hidden = !tem; f.contraturno_saida.required = tem; };
        $('[data-ct-abrir]', f).onclick = (e) => { e.currentTarget.hidden = true; const b = $('[data-ct-bloco]', f); b.hidden = false; f.contraturno_turma_id.focus(); b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
        const busca = $('#busca-resps', f);
        if (busca) {
          busca.onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); };
          busca.oninput = () => { const termos = busca.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
            f.querySelectorAll('.lista-alunos label[data-txt]').forEach((l) => { l.hidden = !termos.every((t) => l.dataset.txt.includes(t)); }); };
        }
        return { foto: montarFoto($('#f-foto', f), a.foto, { largura: 400, altura: 400, maxBytes: 95 * 1024 }) }; });
  }

  /** Bloco "Dispositivos com acesso" para responsáveis e funcionários. */
  function blocoDispositivos(p) {
    const todos = !p.dispositivos;
    return `<div class="l">Dispositivos com acesso
      <div class="lista-alunos" style="max-height:none">
        <label><input type="radio" name="acesso" value="todos" ${todos ? 'checked' : ''}> Todos os dispositivos <span class="dica">inclui os que forem cadastrados depois</span></label>
        <label><input type="radio" name="acesso" value="selecionar" ${todos ? '' : 'checked'}> Somente os selecionados</label>
        <div id="lista-disp" style="padding-left:24px" ${todos ? 'hidden' : ''}>
          ${dados.dispositivos.map((d) => `<label><input type="checkbox" name="disp" value="${d.id}" ${p.dispositivos?.includes(d.id) ? 'checked' : ''}> ${esc(d.nome)} <span class="dica">${esc(d.local || d.modelo)}</span></label>`).join('')
            || '<span class="dica">Nenhum dispositivo cadastrado.</span>'}
        </div></div></div>`;
  }
  const lerDispositivosForm = (f) => f.querySelector('[name=acesso]:checked')?.value === 'selecionar'
    ? [...f.querySelectorAll('[name=disp]:checked')].map((i) => Number(i.value)) : null;
  const ligarDispositivosForm = (f) => f.querySelectorAll('[name=acesso]').forEach((r) => r.onchange = () => { $('#lista-disp', f).hidden = r.value !== 'selecionar' || !r.checked; });
  const campoConsentimento = (p) => `<label style="display:flex;gap:8px;align-items:center;font-size:15px"><input type="checkbox" name="consentimento" ${p.consentimento_em ? 'checked' : ''}>
    Termo de consentimento (LGPD) assinado <span class="dica">${p.consentimento_em ? 'registrado em ' + new Date(p.consentimento_em.replace(' ', 'T')).toLocaleDateString('pt-BR') : 'uso de foto e biometria facial'}</span></label>`;
  const seloFoto = (p) => p.foto ? '' : ' <span class="selo selo-alerta" title="Sem foto do rosto: não é enviada ao leitor até a foto ser cadastrada (Editar)">Sem foto</span>';
  const seloTermo = (p) => p.consentimento_em ? '' : ' <span class="selo selo-alerta" title="Termo de consentimento LGPD não registrado">Sem termo</span>';
  const campoAtivo = (p) => `<label style="display:flex;gap:8px;align-items:center;font-size:15px"><input type="checkbox" name="ativo" ${p.ativo ? 'checked' : ''}> Ativo
    <span class="dica">Inativo continua cadastrado no leitor, mas o acesso é negado</span></label>`;

  function formFunc(r = { ativo: 1, dispositivos: null }) {
    abrirDialogo(`<h3>${r.id ? 'Editar' : 'Novo'} funcionário</h3>
      <div class="dlg-colunas"><div class="col">
      <label class="l">Nome completo<input class="campo" name="nome" required value="${esc(r.nome || '')}"></label>
      <div class="linha"><label class="l">Tipo<select class="campo" name="vinculo" required><option value="">Selecione…</option>${Object.entries(VINCULO).map(([v, t]) => `<option value="${v}" ${(r.vinculo || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="l">Cargo / função<input class="campo" name="cargo" required maxlength="80" autocomplete="off" value="${esc(r.cargo || '')}" placeholder="Digite o cargo"></label></div>
      <div class="linha"><label class="l">Documento (RG/CPF)<input class="campo" name="documento" required value="${esc(r.documento || '')}"></label>
      <label class="l">Telefone<input class="campo" name="telefone" type="tel" required placeholder="(00) 00000-0000" value="${esc(r.telefone || '')}"></label></div>
      <div class="linha"><label class="l">Horário de entrada<input class="campo" type="time" name="horario_entrada" required value="${esc(r.horario_entrada || '')}"></label>
      <label class="l">Horário de saída<input class="campo" type="time" name="horario_saida" required value="${esc(r.horario_saida || '')}"></label></div>
      <p class="dica" style="margin:-4px 0 0">Jornada usada no Histórico de funcionários (atraso na entrada e saída antecipada).</p>
      ${campoConsentimento(r)}
      ${campoAtivo(r)}
      </div><div class="col">
      <div class="l">Foto do rosto <span class="dica">Enviada aos leitores · se não tiver agora, cadastre depois</span><div id="f-foto"></div></div>
      ${blocoDispositivos(r)}
      </div></div>`,
      async (f, ctx) => {
        const c = { nome: f.nome.value, vinculo: f.vinculo.value, cargo: f.cargo.value, documento: f.documento.value, telefone: f.telefone.value, foto: ctx.foto.valor(),
          horario_entrada: f.horario_entrada.value, horario_saida: f.horario_saida.value,
          ativo: f.ativo.checked, dispositivos: lerDispositivosForm(f), consentimento: f.consentimento.checked };
        r.id ? await api('PUT', `/api/funcionarios/${r.id}`, c) : await api('POST', '/api/funcionarios', c);
        toast(!c.foto && !r.foto ? 'Funcionário salvo sem foto: vai aos leitores quando a foto for cadastrada.' : 'Funcionário salvo. Enviando aos leitores.');
      },
      (f) => {
        if (r.id) botaoExcluir(f, 'Excluir funcionário? Ele também será removido dos leitores.', `/api/funcionarios/${r.id}`);
        ligarDispositivosForm(f);
        return { foto: montarFoto($('#f-foto', f), r.foto, { dica: 'Rosto de frente, fundo neutro, sem óculos ou boné. Padrão 3x4. Comprimida para até 100 KB.' }) };
      });
  }

  function formResp(r = { alunos: [], ativo: 1, dispositivos: null }) {
    abrirDialogo(`<h3>${r.id ? 'Editar' : 'Novo'} responsável</h3>
      <div class="dlg-colunas"><div class="col">
      <div class="linha"><label class="l">Nome completo<input class="campo" name="nome" required value="${esc(r.nome || '')}"></label>
      <label class="l">Parentesco<input class="campo" name="parentesco" list="parentescos" required value="${esc(r.parentesco || '')}" placeholder="Mãe, pai, avó, motorista"></label></div>
      <datalist id="parentescos"><option>Mãe<option>Pai<option>Avó<option>Avô<option>Tio(a)<option>Irmão(ã)<option>Motorista<option>Babá</datalist>
      <div class="linha"><label class="l">CPF<input class="campo" name="documento" required inputmode="numeric" maxlength="14" placeholder="000.000.000-00" data-cpf value="${esc(r.documento || '')}"></label>
      <label class="l">Telefone<input class="campo" name="telefone" type="tel" required placeholder="(00) 00000-0000" value="${esc(r.telefone || '')}"></label></div>
      <div class="l">Foto do rosto <span class="dica">Enviada ao leitor facial · se não tiver agora, cadastre depois</span><div id="f-foto"></div></div>
      ${campoConsentimento(r)}
      ${campoAtivo(r)}
      </div><div class="col">
      <div class="l">Alunos que pode retirar
        ${dados.alunos.length ? `<input class="campo busca-alunos" type="search" id="busca-alunos" placeholder="Pesquisar aluno ou turma" autocomplete="off">` : ''}
        <div class="lista-alunos">${dados.alunos.length ? `<div class="marcados" id="marcados"></div>` : ''}${[...dados.alunos]
          .sort((x, y) => (r.alunos.includes(y.id) - r.alunos.includes(x.id)) || x.nome.localeCompare(y.nome))
          .map((a) => `<label data-txt="${esc([a.nome, a.turma].join(' ').toLowerCase())}"><input type="checkbox" name="alunos" value="${a.id}" ${r.alunos.includes(a.id) ? 'checked' : ''}>${esc(a.nome)} <span class="dica">${esc(a.turma || '')}</span></label>`).join('')
          || '<span class="dica">Cadastre alunos primeiro.</span>'}
          <span class="dica" id="alunos-nenhum" hidden>Nenhum aluno encontrado.</span></div></div>
      ${blocoDispositivos(r)}
      </div></div>`,
      async (f, ctx) => {
        const c = { nome: f.nome.value, parentesco: f.parentesco.value, documento: f.documento.value, telefone: f.telefone.value, foto: ctx.foto.valor(),
          alunos: [...f.querySelectorAll('[name=alunos]:checked')].map((i) => Number(i.value)), ativo: f.ativo.checked, dispositivos: lerDispositivosForm(f), consentimento: f.consentimento.checked };
        r.id ? await api('PUT', `/api/responsaveis/${r.id}`, c) : await api('POST', '/api/responsaveis', c);
        const envio = !c.foto && !r.foto ? 'Sem foto: vai ao leitor quando a foto for cadastrada.' : 'Enviando ao leitor.';
        toast(c.alunos.length ? `Responsável salvo com ${c.alunos.length} aluno(s). ${envio}` : `Responsável salvo sem alunos vinculados. ${envio}`);
      },
      (f) => { if (r.id) botaoExcluir(f, 'Excluir responsável? Ele também será removido do leitor.', `/api/responsaveis/${r.id}`);
        ligarDispositivosForm(f);
        // Pesquisa na lista de alunos do vínculo (marcados aparecem primeiro)
        const busca = $('#busca-alunos', f);
        const contar = () => { const n = f.querySelectorAll('[name=alunos]:checked').length; const m = $('#marcados', f); if (m) m.textContent = n ? `${n} aluno(s) selecionado(s)` : 'Nenhum aluno selecionado'; };
        if (busca) {
          busca.oninput = () => {
            const termos = busca.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
            let vis = 0;
            f.querySelectorAll('.lista-alunos label[data-txt]').forEach((l) => { const ok = termos.every((t) => l.dataset.txt.includes(t)); l.hidden = !ok; if (ok) vis++; });
            $('#alunos-nenhum', f).hidden = vis > 0;
          };
          busca.onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); }; // Enter não envia o formulário
          f.querySelectorAll('[name=alunos]').forEach((c) => c.onchange = contar);
          contar();
        }
        return { foto: montarFoto($('#f-foto', f), r.foto, { dica: 'Rosto de frente, fundo neutro, sem óculos ou boné. Padrão 3x4. Comprimida para até 100 KB.' }) }; });
  }

  function formUsuario(u = { ativo: 1 }) {
    abrirDialogo(`<h3>${u.id ? 'Editar' : 'Novo'} usuário</h3>
      <div class="linha"><label class="l">Nome<input class="campo" name="nome" required value="${esc(u.nome || '')}"></label>
      <label class="l">Login<input class="campo" name="login" required value="${esc(u.login || '')}" autocomplete="off" placeholder="ex.: maria.silva"></label></div>
      <label class="l">E-mail <span class="dica">opcional · usado para recuperar a senha ("Esqueceu a senha?")</span>
        <input class="campo" type="email" name="email" maxlength="120" value="${esc(u.email || '')}" autocomplete="off" placeholder="ex.: maria@escola.com.br"></label>
      <div class="linha"><label class="l">Perfil de acesso<select class="campo" name="perfil_id" required><option value="">Selecione</option>
        ${dadosUsuarios.perfis.map((p) => `<option value="${p.id}" ${u.perfil_id === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>
      <label class="l">${u.id ? 'Nova senha <span class="dica">deixe em branco para manter</span>' : 'Senha'}<input class="campo" type="password" name="senha" autocomplete="new-password" ${u.id ? '' : 'required'} minlength="6"></label></div>
      ${u.id ? `<label style="display:flex;gap:8px;align-items:center;font-size:15px"><input type="checkbox" name="ativo" ${u.ativo ? 'checked' : ''}> Ativo <span class="dica">Usuário inativo não consegue entrar</span></label>` : ''}`,
      async (f) => {
        const c = { nome: f.nome.value, login: f.login.value.trim(), email: f.email.value.trim(), perfil_id: Number(f.perfil_id.value), senha: f.senha.value || undefined, ativo: f.ativo ? f.ativo.checked : true };
        u.id ? await api('PUT', `/api/usuarios/${u.id}`, c) : await api('POST', '/api/usuarios', c);
        toast('Usuário salvo');
        if (u.id === eu.id) eu = await api('GET', '/api/eu');
      },
      (f) => { if (u.id && u.id !== eu.id) botaoExcluir(f, `Excluir o usuário ${u.nome}? O histórico de entregas continua com o nome dele.`, `/api/usuarios/${u.id}`); });
  }

  function formPerfil(p = { permissoes: [] }) {
    abrirDialogo(`<h3>${p.id ? 'Editar' : 'Novo'} perfil de acesso</h3>
      <label class="l">Nome do perfil<input class="campo" name="nome" required value="${esc(p.nome || '')}" placeholder="Ex.: Coordenação"></label>
      <div class="l">Permissões<div class="lista-alunos" style="max-height:none">
        ${Object.entries(permissoesDisp).map(([k, desc]) => `<label><input type="checkbox" name="perm" value="${k}" ${p.permissoes.includes(k) ? 'checked' : ''}>
          <span><b style="font-weight: 600">${esc(ROTULO_PERM[k] || k)}</b> <span class="dica">${esc(desc)}</span></span></label>`).join('')}
      </div></div>`,
      async (f) => {
        const c = { nome: f.nome.value, permissoes: [...f.querySelectorAll('[name=perm]:checked')].map((i) => i.value) };
        p.id ? await api('PUT', `/api/perfis/${p.id}`, c) : await api('POST', '/api/perfis', c);
        toast('Perfil salvo');
        eu = await api('GET', '/api/eu');
      },
      (f) => { if (p.id) botaoExcluir(f, `Excluir o perfil ${p.nome}?`, `/api/perfis/${p.id}`); });
  }

  async function formToken() {
    const { instalacao } = await api('GET', '/api/licencas');
    abrirDialogo(`<h3>Inserir token de licença</h3>
      <p class="muted" style="margin:0;font-size:14px">Cada token libera 1 dispositivo. Um token só pode ser usado uma vez.</p>
      <div class="codigo-instalacao"><span>Código desta instalação <span class="dica">informe ao fornecedor ao pedir tokens</span></span>
        <code>${esc(instalacao || '—')}</code><button type="button" class="btn btn-terciario" id="copiar-instalacao">Copiar</button></div>
      <label class="l">Token<textarea class="campo" name="token" rows="3" required placeholder="CA2-..." style="font-family:var(--fonte-mono);font-size:13px;resize:vertical"></textarea></label>`,
      async (f) => {
        const l = await api('POST', '/api/licencas', { token: f.token.value });
        toast('Licença liberada');
      });
    $('#f-salvar').textContent = 'Inserir';
    $('#copiar-instalacao').onclick = async () => { try { await navigator.clipboard.writeText(instalacao); toast('Código copiado'); } catch { toast(instalacao); } };
  }

  function formDispositivo(d = { porta: 80, usuario: 'admin', ativo: 1 }) {
    const modelos = dadosDispositivos.modelos;
    abrirDialogo(`<h3>${d.id ? 'Editar' : 'Novo'} dispositivo</h3>
      ${d.id ? '' : `<p class="muted" style="margin:0;font-size:14px">Ao salvar, 1 licença será utilizada (${dadosDispositivos.resumo.disponiveis} disponível(is)).</p>`}
      <div class="linha"><label class="l">Nome<input class="campo" name="nome" required value="${esc(d.nome || '')}" placeholder="Ex.: Portaria principal"></label>
      <label class="l">Local <span class="dica">opcional</span><input class="campo" name="local" value="${esc(d.local || '')}" placeholder="Ex.: Entrada da Rua A"></label></div>
      <label class="l">Modelo <span class="dica">somente modelos homologados</span><select class="campo" name="modelo" required><option value="">Selecione o modelo</option>
        ${modelos.map((m) => `<option ${d.modelo === m.modelo ? 'selected' : ''} value="${esc(m.modelo)}">${esc(m.modelo)}${m.validadoEmCampo ? ' (validado em campo)' : ''}</option>`).join('')}</select></label>
      <div class="linha"><label class="l">Endereço IP<input class="campo" name="ip" required value="${esc(d.ip || '')}" placeholder="192.168.1.201" inputmode="decimal"></label>
      <label class="l">Porta HTTP<input class="campo" name="porta" type="number" min="1" max="65535" required value="${d.porta || 80}"></label></div>
      <div class="linha"><label class="l">Usuário do dispositivo<input class="campo" name="usuario" required value="${esc(d.usuario || '')}" autocomplete="off"></label>
      <label class="l">Senha do dispositivo ${d.id ? '<span class="dica">deixe em branco para manter</span>' : ''}<input class="campo" name="senha" type="password" ${d.id ? '' : 'required'} autocomplete="new-password"></label></div>
      <div class="cartao" style="padding:var(--s-md);display:flex;gap:var(--s-md);align-items:center;flex-wrap:wrap">
        <button type="button" class="btn btn-secundario" id="btn-testar">${icone('sincronizar')} Testar conexão</button>
        <span class="sub" id="teste-res">Confere usuário e senha e lê modelo, número de série e firmware.</span></div>
      ${d.id ? `<label style="display:flex;gap:8px;align-items:center;font-size:15px"><input type="checkbox" name="ativo" ${d.ativo ? 'checked' : ''}> Ativo <span class="dica">Desmarque para pausar (a licença continua reservada)</span></label>` : ''}`,
      async (f) => {
        const c = { nome: f.nome.value, local: f.local.value, modelo: f.modelo.value, ip: f.ip.value.trim(), porta: Number(f.porta.value),
          usuario: f.usuario.value, senha: f.senha.value || undefined, ativo: f.ativo ? f.ativo.checked : true };
        d.id ? await api('PUT', `/api/dispositivos/${d.id}`, c) : await api('POST', '/api/dispositivos', c);
        toast(d.id ? 'Dispositivo atualizado' : 'Dispositivo cadastrado. Enviando responsáveis.');
      },
      (f) => {
        if (d.id) botaoExcluir(f, `Excluir o dispositivo ${d.nome}? A licença volta a ficar disponível para outro dispositivo.`, `/api/dispositivos/${d.id}`);
        $('#btn-testar', f).onclick = async (e) => {
          const bt = e.currentTarget; // depois do await, e.currentTarget vira null
          const out = $('#teste-res', f); bt.disabled = true; out.textContent = 'Conectando…'; out.style.color = '';
          try {
            const r = await api('POST', '/api/dispositivos/testar', { id: d.id, ip: f.ip.value.trim(), porta: Number(f.porta.value), usuario: f.usuario.value, senha: f.senha.value || undefined, modelo: f.modelo.value });
            out.innerHTML = `<b style="color:var(--sucesso)">Conectado:</b> ${esc(r.modelo)} · S/N ${esc(r.serial || '—')} · ${esc(r.firmware)}`
              + (!r.homologado ? '<br><span style="color:var(--erro)">Este modelo não está na lista de homologados.</span>'
                : !r.confere ? `<br><span style="color:var(--alerta)">O modelo informado é diferente do equipamento (${esc(r.modelo)}).</span>` : '');
            if (r.homologado && !f.modelo.value) f.modelo.value = modelos.find((m) => m.modelo.toLowerCase() === r.modelo.toLowerCase())?.modelo || '';
          } catch (err) { out.innerHTML = `<span style="color:var(--erro)">Falha: ${esc(err.message)}</span>`; }
          finally { bt.disabled = false; }
        };
      });
  }

  async function escolherPasta(atual) {
    const dlg = $('#dlg'), form = $('#dlg-form');
    let caminho = atual || '';
    const desenhar = async (c) => {
      let r;
      try { r = await api('GET', `/api/backup/pastas?caminho=${encodeURIComponent(c)}`); }
      catch (err) { toast(err.message); if (c) return desenhar(''); return; }
      caminho = r.caminho;
      form.innerHTML = `<h3>Escolher pasta</h3>
        <div class="campo" style="font-family:var(--fonte-mono);font-size:13px;min-height:auto">${esc(r.caminho || 'Unidades deste computador')}</div>
        <div class="lista-alunos" style="max-height:340px">
          ${r.pai !== null ? `<label data-ir="${esc(r.pai)}" style="cursor:pointer">.. <span class="dica">voltar</span></label>` : ''}
          ${(r.atalhos || []).map((a) => `<label data-ir="${esc(a.caminho)}" style="cursor:pointer"><b style="font-weight: 600">${esc(a.nome)}</b> <span class="dica">${esc(a.caminho)}</span></label>`).join('')}
          ${r.pastas.map((p) => `<label data-ir="${esc(p.caminho)}" style="cursor:pointer">${esc(p.nome)}</label>`).join('') || '<span class="dica">Sem subpastas.</span>'}
        </div>
        <label class="l">Nova subpasta <span class="dica">opcional, criada ao confirmar</span><input class="campo" name="nova" placeholder="Ex.: Backups Retirada"></label>
        <div class="rodape"><button type="button" class="btn btn-secundario" data-fechar>Cancelar</button>
          <button class="btn btn-primario" ${r.caminho ? '' : 'disabled'}>Usar esta pasta</button></div>`;
      form.querySelectorAll('[data-ir]').forEach((el) => el.onclick = () => desenhar(el.dataset.ir));
      $('[data-fechar]', form).onclick = () => dlg.close();
      form.onsubmit = async (e) => {
        e.preventDefault();
        const nova = form.nova.value.trim();
        const destino = nova ? `${caminho.replace(/[\\/]$/, '')}${caminho.includes('\\') ? '\\' : '/'}${nova}` : caminho;
        try { const v = await api('POST', '/api/backup/verificar-pasta', { pasta: destino }); $('#form-backup').pasta.value = v.caminho; dlg.close(); toast('Pasta selecionada. Clique em Salvar configuração.'); }
        catch (err) { toast(err.message); }
      };
    };
    await desenhar(caminho);
    if (!dlg.open) dlg.showModal();
  }

  async function baixarBackup(arquivo) {
    const r = await fetch(`/api/backup/baixar/${encodeURIComponent(arquivo)}`);
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || 'Falha ao baixar');
    const url = URL.createObjectURL(await r.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: arquivo });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function formMinhaConta() {
    abrirDialogo(`<h3>Minha conta</h3>
      <div class="cartao" style="padding:var(--s-md)"><div class="nome-linha">${esc(eu.nome)}</div><div class="sub">Login ${esc(eu.login)} · Perfil ${esc(eu.perfil)}</div></div>
      <label class="l">Senha atual<input class="campo" type="password" name="atual" required autocomplete="current-password"></label>
      <div class="linha"><label class="l">Nova senha<input class="campo" type="password" name="nova" required minlength="6" autocomplete="new-password"></label>
      <label class="l">Repita a nova senha<input class="campo" type="password" name="nova2" required minlength="6" autocomplete="new-password"></label></div>`,
      async (f) => {
        if (f.nova.value !== f.nova2.value) throw new Error('As senhas novas não conferem');
        await api('POST', '/api/eu/senha', { atual: f.atual.value, nova: f.nova.value });
        toast('Senha alterada');
      });
    $('#f-salvar').textContent = 'Alterar senha';
  }

  // -------- Ações --------
  document.addEventListener('click', async (e) => {
    const ex = e.target.closest('[data-exportar]');
    if (ex) {
      // Exporta exatamente o que está no formulário: se algo foi alterado sem clicar em Filtrar, aplica antes.
      const ff = $('#form-filtros');
      if (ff) {
        const antes = JSON.stringify(filtros);
        Object.assign(filtros, { inicio: ff.inicio.value || filtros.inicio, fim: ff.fim.value || filtros.fim, busca: ff.busca.value.trim(), dispositivo: ff.dispositivo.value,
          turmaH: ff.turmaH.value, entreguePor: ff.entreguePor.value, horaInicio: ff.horaInicio.value, horaFim: ff.horaFim.value, esperaMin: ff.esperaMin.value });
        if (JSON.stringify(filtros) !== antes) { await render(); toast('Filtros do formulário aplicados antes de exportar'); }
      }
      const fu = $('#form-func');
      if (fu) {
        const antes = JSON.stringify(filtros);
        Object.assign(filtros, { inicio: fu.inicio.value || filtros.inicio, fim: fu.fim.value || filtros.fim, busca: fu.busca.value.trim(), dispositivo: fu.dispositivo.value, pontualidadeF: fu.pontualidade.value, vinculoF: fu.vinculo.value, cargoF: fu.cargo.value });
        if (JSON.stringify(filtros) !== antes) { await render(); toast('Filtros do formulário aplicados antes de exportar'); }
      }
      const frc = $('#form-recados');
      if (frc) { const antes = JSON.stringify(recFiltros); lerFiltrosRec(frc); if (JSON.stringify(recFiltros) !== antes) { await render(); toast('Filtros do formulário aplicados antes de exportar'); } }
      if (ex.dataset.formato === 'pdf') return gerarPdf(ex.dataset.exportar);
      ex.disabled = true;
      try { await baixarExcel(ex.dataset.exportar); toast('Planilha gerada'); } catch (err) { toast('Erro: ' + err.message); } finally { ex.disabled = false; }
      return;
    }
    const b = e.target.closest('[data-acao], #abas button'); if (!b) return;
    if (b.dataset.aba) { aba = b.dataset.aba; return render(); }
    const id = Number(b.dataset.id);
    try {
      switch (b.dataset.acao) {
        case 'sair': return sair();
        case 'abrir-painel': e.preventDefault(); return abrirPainel();
        case 'tela-cheia': return document.fullscreenElement ? document.exitFullscreen().catch(() => {}) : telaCheia();
        case 'filtrar-pont': { const c = b.dataset.campo; filtros[c] = filtros[c] === b.dataset.valor ? '' : b.dataset.valor; return render(); }
        case 'limpar-filtros': Object.assign(filtros, { busca: '', dispositivo: '', turmaH: '', entreguePor: '', horaInicio: '', horaFim: '', esperaMin: '', situacaoH: '', movimento: '', status: '', resultado: '', tipo: '' }); return render();
        case 'demo-alternar': {
          const ligar = !b.dataset.ativo;
          if (ligar && !confirm('Ligar o modo demonstração? O painel passa a mostrar o botão "Limpar demonstração", que APAGA passagens do painel e dos históricos. Use só em equipamento de demonstração (showroom), nunca na escola.')) return;
          await api('PUT', '/api/demonstracao', { ativo: ligar }); toast(ligar ? 'Modo demonstração ligado' : 'Modo demonstração desligado'); return render(); }
        case 'verificar-sistema': { b.disabled = true; b.textContent = 'Verificando…'; verificacaoAtual = await api('POST', '/api/diagnostico/verificar');
          toast(`Verificação concluída: ${verificacaoAtual.resumo.ok} OK, ${verificacaoAtual.resumo.alerta} atenção, ${verificacaoAtual.resumo.erro} problema(s)`); return render(); }
        case 'executar-testes': {
          b.disabled = true; b.textContent = 'Executando testes…'; toast('Executando os testes automatizados (cerca de 30 segundos)…');
          const r = await api('POST', '/api/diagnostico/testes');
          toast(r.falhou ? `Testes concluídos: ${r.falhou} falha(s) de ${r.total}` : `Todos os ${r.total} testes passaram`); return render();
        }
        case 'backup-agora': {
          document.querySelectorAll('[data-acao=backup-agora]').forEach((x) => { x.disabled = true; x.textContent = 'Executando…'; });
          toast('Executando backup…');
          const r = await api('POST', '/api/backup/agora');
          toast(`Backup concluído: ${r.arquivo} (${Math.ceil(r.tamanho / 1024)} KB)`); return render();
        }
        case 'escolher-pasta': return escolherPasta($('#form-backup').pasta.value);
        case 'verificar-pasta': { const v = await api('POST', '/api/backup/verificar-pasta', { pasta: $('#form-backup').pasta.value }); $('#pasta-res').innerHTML = `<span style="color:var(--sucesso)">Pasta OK (com permissão de escrita): ${esc(v.caminho)}</span>`; return; }
        case 'baixar-backup': return baixarBackup(b.dataset.arquivo);
        case 'minha-conta': return formMinhaConta();
        case 'novo-usuario': return formUsuario();
        case 'edit-usuario': return formUsuario(dadosUsuarios.usuarios.find((u) => u.id === id));
        case 'novo-perfil': return formPerfil();
        case 'edit-perfil': return formPerfil(dadosUsuarios.perfis.find((p) => p.id === id));
        case 'novo-recado': return formRecado();
        case 'edit-recado': return formRecado(recPorId(id));
        case 'baixa-recado': return baixaRecado(recPorId(id));
        case 'excluir-recado': {
          const r = recPorId(id);
          if (!confirm(`Excluir o recado de ${r?.aluno || 'aluno'}?\n\n"${r?.texto || ''}"\n\nUse só para recado registrado por engano: o que teve baixa fica no histórico.`)) return;
          await api('DELETE', `/api/recados/${id}`); toast('Recado excluído'); await carregar(); return render();
        }
        case 'limpar-recados': Object.assign(recFiltros, { situacao: '', tipo: '', categoria: '', busca: '' }); return render();
        case 'nova-turma': return formTurma();
        case 'edit-turma': return formTurma(dados.turmas.find((t) => t.id === id));
        case 'alunos-turma': return verAlunosTurma(dados.turmas.find((t) => t.id === id));
        case 'novo-aluno': return formAluno();
        case 'edit-aluno': return formAluno(dados.alunos.find((a) => a.id === id));
        case 'novo-resp': return formResp();
        case 'edit-resp': return formResp(dados.responsaveis.find((r) => r.id === id));
        case 'simular': await api('POST', `/api/simular/${id}`); return toast('Enviado para a fila do painel');
        case 'sync': b.disabled = true; await api('POST', `/api/${b.dataset.rota || 'responsaveis'}/${id}/sincronizar`); toast('Enviado aos leitores conectados'); await carregar(); return render();
        case 'alternar-ativo': {
          const ativar = b.dataset.ativo === '1';
          if (!ativar && !confirm('Inativar? A pessoa continua cadastrada, mas os leitores passam a negar o acesso.')) return;
          await api('POST', `/api/${b.dataset.rota}/${id}/ativo`, { ativo: ativar });
          toast(ativar ? 'Reativado. Atualizando os leitores.' : 'Inativado. Atualizando os leitores.'); await carregar(); return render();
        }
        case 'novo-func': return formFunc();
        case 'edit-func': return formFunc(dados.funcionarios.find((r) => r.id === id));
        case 'recuperar': {
          const ids = id ? [id] : (await api('GET', '/api/dispositivos')).dispositivos.filter((d) => d.conectado).map((d) => d.id);
          if (!ids.length) { toast('Nenhum dispositivo conectado'); return; }
          let enc = 0, nov = 0;
          for (const i of ids) { const r = await api('POST', `/api/leitor/${i}/recuperar`); enc += r.encontrados; nov += r.novos; }
          toast(`${enc} registro(s) lido(s), ${nov} novo(s)`); return render();
        }
        case 'hora': {
          const r = await api('POST', `/api/leitor/${id}/hora`);
          const dif = r.diferencaSeg ?? 0;
          toast(r.ajustado ? `Hora atualizada (o relógio estava ${dif >= 60 ? Math.round(dif / 60) + ' min' : dif + ' s'} diferente)` : 'Hora do dispositivo já estava correta');
          return render();
        }
        case 'saude-disp': return mostrarSaude(id);
        case 'camera-disp': return mostrarCamera(id, b.dataset.nome);
        case 'reset-disp': return formResetFabrica(dadosDispositivos.dispositivos.find((d) => d.id === id));
        case 'reenviar-disp': {
          if (!confirm(`Reenviar todas as pessoas (dados e fotos) ao dispositivo "${b.dataset.nome}"?\n\nUse após um reset de fábrica ou quando a Saúde do leitor apontar faces faltando. O envio acontece em segundo plano.`)) return;
          const r = await api('POST', `/api/leitor/${id}/reenviar`);
          toast(`Reenvio iniciado: ${r.pessoas} pessoa(s)`); await carregar(); return render();
        }
        case 'reiniciar-disp': {
          if (!confirm(`Reiniciar o dispositivo "${b.dataset.nome}"?\n\nEle fica fora do ar por cerca de 1 a 2 minutos: nesse período o reconhecimento facial não funciona. Ao voltar, a hora é acertada e os cadastros pendentes são enviados.`)) return;
          await api('POST', `/api/leitor/${id}/reiniciar`);
          toast('Reinicialização enviada. O dispositivo volta em 1 a 2 minutos.');
          return render();
        }
        case 'inserir-token': return formToken();
        case 'novo-dispositivo': return formDispositivo();
        case 'edit-dispositivo': return formDispositivo(dadosDispositivos.dispositivos.find((d) => d.id === id));
        case 'renovar': await api('POST', `/api/dispositivos/${id}/renovar`); toast('Licença renovada'); return render();
        case 'remover-licenca': if (confirm('Remover esta licença? O token não poderá ser inserido de novo.')) { await api('DELETE', `/api/licencas/${b.dataset.id}`); toast('Licença removida'); } return render();
      }
    } catch (err) { toast('Erro: ' + err.message); await carregar().catch(() => {}); render(); }
    finally { b.disabled = false; }
  });

  // Painel de retirada dentro da administração: abre em tela cheia por cima do admin (mesma sessão)
  // e o botão "Administração" do painel fecha a camada e volta para cá.
  // Tela cheia vale para a página inteira (admin e painel): voltar do painel mantém o admin em tela cheia.
  // Na janela do SIPRE (?cheia=1, atalho do Ubuntu) ela é retomada ao voltar de outra aba (ex.: relatório PDF).
  const MODO_CHEIA = 'sipre-tela-cheia';
  if (new URLSearchParams(location.search).has('cheia')) { try { sessionStorage.setItem(MODO_CHEIA, '1'); } catch {} }
  const janelaSipre = () => { try { return sessionStorage.getItem(MODO_CHEIA) === '1'; } catch { return false; } };
  function telaCheia() {
    if (document.fullscreenElement || !document.documentElement.requestFullscreen) return;
    document.documentElement.requestFullscreen().catch(() => {});
  }
  function botaoTelaCheia() {
    const b = $('#btn-tela-cheia'); if (!b) return;
    const cheia = !!document.fullscreenElement;
    b.innerHTML = icone(cheia ? 'sairTelaCheia' : 'telaCheia');
    b.title = cheia ? 'Sair da tela cheia (Esc)' : 'Tela cheia'; b.setAttribute('aria-label', b.title);
  }
  document.addEventListener('fullscreenchange', botaoTelaCheia);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && janelaSipre()) setTimeout(telaCheia, 300); });
  // Janela do SIPRE: o Firefox recusa a tela cheia enquanto a janela ainda não tem foco (logo ao abrir) —
  // tenta de novo até conseguir, ao ganhar foco e a cada clique (admin ou painel), mesmo após Esc/F11.
  if (janelaSipre()) {
    let tentativas = 0;
    const insistir = setInterval(() => { if (document.fullscreenElement || ++tentativas > 60) return clearInterval(insistir); telaCheia(); }, 1000);
    document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) clearInterval(insistir); });
    window.addEventListener('focus', () => setTimeout(telaCheia, 200));
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('#btn-tela-cheia')) telaCheia(); }, true);
  }
  botaoTelaCheia();

  function abrirPainel() {
    const tela = $('#painel-tela');
    if (!tela.hidden) return;
    tela.innerHTML = '<iframe src="/painel.html?embutido=1" title="Painel de retirada" allow="autoplay; fullscreen"></iframe>';
    tela.hidden = false; document.body.classList.add('com-painel');
    telaCheia();
    tela.querySelector('iframe').addEventListener('load', (ev) => { try { ev.target.contentWindow.focus(); } catch {} }, { once: true });
  }
  function fecharPainel() {
    const tela = $('#painel-tela');
    tela.innerHTML = ''; tela.hidden = true; document.body.classList.remove('com-painel');
  }
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin) return;
    if (e.data === 'sipre:fechar-painel') fecharPainel();
    if (e.data === 'sipre:clique' && janelaSipre()) telaCheia(); // clique dentro do painel: volta à tela cheia
  });

  async function iniciar() {
    eu = await api('GET', '/api/eu');
    if (eu.trocarSenha) { $('#login').hidden = true; await exigirTrocaSenha(eu); eu = await api('GET', '/api/eu'); }
    // Gerador de tokens não tem acesso à escola: vai para a tela de geração de tokens.
    if (eu.permissoes.length && eu.permissoes.every((p) => p === 'licencas.tokens')) return location.replace('/licenciador');
    if (pode('usuarios')) permissoesDisp = await api('GET', '/api/permissoes');
    $('#login').hidden = true; $('#app').hidden = false;
    const ordem = ['responsaveis', 'funcionarios', 'alunos', 'turmas', 'eventos', 'histfunc', 'leitor', 'identidade', 'usuarios', 'backup', 'diagnostico'];
    const permDe = (a) => document.querySelector(`#abas [data-aba="${a}"]`).dataset.perm;
    if (!aba || !pode(permDe(aba))) aba = ordem.find((a) => pode(permDe(a))) || null;
    $('#btn-painel').hidden = !pode('painel.ver');
    $('#btn-painel').innerHTML = `${icone('monitor')} Painel de retirada`;
    // /admin?painel=1 (atalho e inicialização automática): já abre o painel; o parâmetro sai da URL
    const params = new URLSearchParams(location.search);
    if (params.has('painel') || params.has('cheia')) history.replaceState(null, '', location.pathname);
    if (janelaSipre()) telaCheia();
    if (params.has('painel') && pode('painel.ver')) abrirPainel();
    await carregar(); render(); status();
    timers.push(setInterval(status, 5000));
    timers.push(setInterval(async () => { if (aba === 'responsaveis' && !$('#dlg').open && !document.activeElement?.matches('[data-busca]')) { await carregar().catch(() => {}); render(); } }, 10000));
  }

  fetch('/api/identidade').then((r) => r.json()).then((i) => { identidade = i; aplicarMarca(i, 'Administração'); }).catch(() => {});
  iniciar().catch(() => mostrarLogin());
})();

// Menu "Ações" dos dispositivos. Aberto, a lista vai para o <body> em posição fixa (dentro da tabela ela seria
// cortada pela borda arredondada); fecha ao clicar fora, ao escolher uma ação, ao rolar ou se a tabela for redesenhada.
(() => {
  let aberto = null; // { d, lista }
  const fechar = () => {
    if (!aberto) return;
    const { d, lista } = aberto; aberto = null;
    if (d.isConnected) { d.appendChild(lista); d.open = false; } else lista.remove();
  };
  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!(d instanceof HTMLDetailsElement) || !d.classList.contains('menu-acoes')) return;
    if (!d.open) { if (aberto?.d === d) fechar(); return; }
    fechar();
    const lista = d.querySelector('.menu-acoes-lista');
    if (!lista) return;
    aberto = { d, lista };
    document.body.appendChild(lista);
    const r = d.querySelector('summary').getBoundingClientRect();
    lista.style.top = `${Math.round(r.bottom + 6)}px`;
    lista.style.right = `${Math.round(document.documentElement.clientWidth - r.right)}px`;
    const alto = lista.getBoundingClientRect();
    if (alto.bottom > innerHeight - 8) lista.style.top = `${Math.round(r.top - alto.height - 6)}px`; // sem espaço embaixo: abre para cima
  }, true);
  // Depois do tratamento da ação (registrado antes), fecha o menu; clique fora também fecha
  document.addEventListener('click', (e) => {
    if (!aberto) return;
    if (e.target.closest('.menu-acoes-lista button') || !e.target.closest('details.menu-acoes, .menu-acoes-lista')) setTimeout(fechar, 0);
  });
  addEventListener('scroll', fechar, { passive: true, capture: true });
  addEventListener('resize', fechar);
  setInterval(() => { if (aberto && !aberto.d.isConnected) fechar(); }, 500); // tabela redesenhada com o menu aberto
})();
