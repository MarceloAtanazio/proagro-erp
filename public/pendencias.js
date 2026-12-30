/* ============================================================
   PENDÊNCIAS — o que espera uma ação, do mais urgente ao que pode esperar.
     · uma linha por assunto: o que é, valor, prazo e o botão que abre a tela onde se resolve;
     · nada é gravado aqui: resolvido na tela de origem, o assunto sai da lista sozinho;
     · no menu, o contador soma o que está atrasado e o que vence em 7 dias (vermelho quando há atraso).
   As regras e os textos vêm prontos de GET /api/pendencias, só com o que a pessoa já pode ver.
   Vale nos dois visuais (pendencias.css). Carregado antes de app.js, que chama menu(), pagina() e redesenhar().
   ============================================================ */
(function () {
  'use strict';
  const AREAS = { viaticos: ['Viáticos', 'via'], financeiro: ['Financeiro', 'out'], pessoas: ['Pessoas', 'rh'], suprimentos: ['Suprimentos', 'box'], contratos: ['Contratos', 'contract'] };
  const TOM = { atraso: 'late', semana: 'warn' };
  let dados = null, dono = 0, lidoEm = 0, busca = null, area = '';
  const abertos = new Set();   // o que estava aberto continua aberto quando a página se redesenha

  const quem = () => (typeof USER !== 'undefined' && USER ? USER.id : 0);
  const tem = () => !!quem() && PAGES.some(p => p.hash === 'pendencias' && podeVerPagina(p));

  // ---------------- dados ----------------
  function buscar() {
    const u = quem();
    if (busca && busca.u === u) return busca.p;   // a página e o contador pedem ao mesmo tempo: uma consulta só
    const minha = busca = { u, p: api('/api/pendencias').then(d => { if (quem() === u) { dados = d; dono = u; lidoEm = Date.now(); contador(); } return d; }) };
    const fim = () => { if (busca === minha) busca = null; };
    minha.p.then(fim, fim);
    return minha.p;
  }
  function atualizar(segundos) {
    if (tem() && (dono !== quem() || Date.now() - lidoEm > segundos * 1000)) buscar().catch(() => { /* o contador fica como estava */ });
  }

  // ---------------- contador do menu ----------------
  function contador() {
    const a = document.querySelector('.nav a[data-hash="pendencias"]'); if (!a) return;
    const n = dono === quem() && dados ? dados.atraso + dados.semana : 0;
    let b = a.querySelector('.pe-conta');
    if (!n) { if (b) b.remove(); a.title = 'Pendências'; return; }
    if (!b) { b = document.createElement('em'); a.appendChild(b); }
    const partes = [dados.atraso ? dados.atraso + (dados.atraso === 1 ? ' atrasada' : ' atrasadas') : '', dados.semana ? dados.semana + ' para os próximos 7 dias' : ''].filter(Boolean);
    b.className = 'pe-conta' + (dados.atraso ? ' late' : '');
    b.textContent = n > 99 ? '99+' : n;
    a.title = 'Pendências: ' + partes.join(' e ');
    b.setAttribute('aria-label', partes.join(' e '));
  }
  // Chamado quando o menu é montado. Espera um pouco para não disputar o banco com a primeira tela.
  function menu() { contador(); if (tem()) setTimeout(() => atualizar(60), 1500); }
  window.addEventListener('hashchange', () => atualizar(60));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizar(300); });

  // ---------------- para onde cada botão leva ----------------
  const lembrar = (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* sem sessionStorage */ } };
  const mostrar = sel => { const e = document.querySelector(sel); if (e) e.scrollIntoView({ block: 'center' }); };
  const rh = (aba, depois) => { RH_ABA = aba; irPara('rh', depois); };
  const suprimentos = (aba, depois) => { SUP_TAB = aba; irPara('suprimentos', depois); };
  const DESTINO = {
    viagem: d => irPara('viaticos', () => viewSolicitacao(d.id)),
    viagens: d => { saveFilters('filters-viaticos', { q: '', status: d.situacao, de: '', ate: '', equipe: '' }); lembrar('via-aba', 'lista'); irPara('viaticos', () => mostrar('#tbl thead')); },
    km: () => irPara('viaticos', () => viaFilaKm()),
    documentos: () => { lembrar('via-doc-aberto', '1'); lembrar('via-aba', 'lista'); irPara('viaticos', () => mostrar('#via-doc-toggle')); },
    titulos: d => { saveFilters('filters-pagar', { q: '', status: d.situacao, cat: '', cc: '', de: d.de || '', ate: d.ate || '' }); irPara('pagar'); },
    ficha: d => rh('pessoas', () => abrirFichaRH(d.id, d.aba)),
    pessoas: d => { saveFilters('filters-rh', { q: '', sit: d.situacao || '', dep: '', cargo: '', doc: d.documentos || '', arq: '' }); rh('pessoas'); },
    admissao: d => rh('quadro', () => rhAbrirCard(d.id)),
    quadro: () => rh('quadro'),
    ferias: () => rh('ferias'),
    pedido: d => suprimentos('requisicoes', () => supRcAbrir(d.id)),
    pedidos: () => suprimentos('requisicoes'),
    estoque: () => suprimentos('estoque'),
    envios: d => { saveFilters('filters-envios', { q: '', status: d.situacao || '', colab: '' }); suprimentos('envios'); },
    contratos: d => irPara('contratos', () => { const q = document.getElementById('ct-q'); if (q && d.busca) { q.value = d.busca; q.dispatchEvent(new Event('input', { bubbles: true })); } })
  };
  const ir = d => DESTINO[d.tela](d);

  // ---------------- página ----------------
  const valor = v => (v ? brl(v) : '');
  // As viagens de um assunto, abertas na própria linha: as três primeiras e o caminho para as outras
  const viagens = (l, k, aberta) => `<ul class="pe-sub" id="pe-sub-${k}" ${aberta ? '' : 'hidden'}>
      ${l.itens.map(i => `<li><b>${esc(i.nome)}</b><span>${esc(i.local)}</span><span class="pe-quando">${esc(i.periodo)}</span><em>${valor(i.valor)}</em>
        <button class="btn sm" type="button" data-viagem="${Number(i.id)}" aria-label="Abrir a viagem de ${esc(i.nome)}">Abrir</button></li>`).join('')}
      <li class="pe-mais"><button class="btn sm" type="button" data-ir="${k}">${l.resto ? (l.resto === 1 ? 'Ver a outra' : `Ver as outras ${l.resto}`) + ' em Viáticos' : 'Ver em Viáticos'}</button></li></ul>`;
  function linha(l, k) {
    const [nome, icone] = AREAS[l.area], chave = l.id + '/' + l.prazo.classe, aberta = !!l.itens && abertos.has(chave);
    return `<li class="pe-item" data-area="${l.area}">
      <div class="pe-linha">
        <span class="pe-ic" title="${nome}">${ICONS[icone]}</span>
        <div class="pe-txt"><b>${esc(l.titulo)}</b><span>${esc(l.detalhe)}</span></div>
        <span class="pe-valor">${valor(l.valor)}</span>
        <span class="pe-prazo ${l.prazo.classe}">${esc(l.prazo.texto)}</span>
        ${l.botao ? `<button class="btn sm pe-acao" type="button" ${l.itens ? `data-abre="${esc(chave)}" data-rot="${esc(l.botao)}" aria-expanded="${aberta}" aria-controls="pe-sub-${k}"` : `data-ir="${k}"`}>${aberta ? 'Fechar' : esc(l.botao)}</button>` : ''}
      </div>${l.itens ? viagens(l, k, aberta) : ''}
    </li>`;
  }
  function desenhar() {
    const c = $('#content'), linhas = dados.grupos.flatMap(g => g.linhas), vivas = dados.grupos.filter(g => g.id !== 'acumulo').flatMap(g => g.linhas), por = {};
    linhas.forEach((l, k) => { l.k = k; });
    vivas.forEach(l => { por[l.area] = (por[l.area] || 0) + 1; });
    const areas = Object.keys(AREAS).filter(a => por[a]);
    if (!por[area]) area = '';
    const lista = g => `<ul class="pe-lista">${g.linhas.map(l => linha(l, l.k)).join('')}</ul>`;
    const cab = g => `<h2>${esc(g.titulo)}</h2><span class="pe-n ${TOM[g.id] || ''}">${g.linhas.length}</span>`;
    c.innerHTML = `
      ${dados.falhas.length ? `<div class="pe-falha" role="status"><span>Não consegui conferir agora: <b>${dados.falhas.map(f => AREAS[f][0]).join(', ')}</b>. O resto da lista está completo.</span><button class="btn sm" type="button" id="pe-de-novo">Tentar de novo</button></div>` : ''}
      ${areas.length > 1 ? `<div class="nd-tabs pe-abas" role="group" aria-label="Filtrar por área">${[['', 'Todas', vivas.length], ...areas.map(a => [a, AREAS[a][0], por[a]])]
        .map(([a, t, n]) => `<button type="button" data-area="${a}">${t}<b>${n}</b></button>`).join('')}</div>` : ''}
      <div class="pe-grupos">
        ${vivas.length || dados.falhas.length ? '' : '<div class="pe-vazio"><b>Tudo em dia</b><span>Nada espera uma ação sua agora. Quando algo precisar, aparece aqui.</span></div>'}
        ${dados.grupos.map(g => (g.id === 'acumulo'
          ? `<details class="pe-grupo pe-acumulo" ${abertos.has('acumulo') ? 'open' : ''}><summary class="pe-cab">${cab(g)}<small>Acúmulo antigo. Fica fora do contador.</small></summary>${lista(g)}</details>`
          : `<section class="pe-grupo"><header class="pe-cab">${cab(g)}</header>${lista(g)}</section>`)).join('')}
      </div>`;

    const filtrar = () => {
      c.querySelectorAll('.pe-abas button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.area === area)));
      c.querySelectorAll('.pe-item').forEach(i => { i.hidden = !!area && i.dataset.area !== area; });
      c.querySelectorAll('.pe-grupo').forEach(g => { g.hidden = !g.querySelector('.pe-item:not([hidden])'); });
    };
    c.querySelectorAll('.pe-abas button').forEach(b => { b.onclick = () => { area = b.dataset.area; filtrar(); }; });
    c.querySelectorAll('[data-ir]').forEach(b => { b.onclick = () => ir(linhas[b.dataset.ir].abrir); });
    c.querySelectorAll('[data-viagem]').forEach(b => { b.onclick = () => ir({ tela: 'viagem', id: Number(b.dataset.viagem) }); });
    c.querySelectorAll('[data-abre]').forEach(b => { b.onclick = () => {
      const sub = document.getElementById(b.getAttribute('aria-controls')), aberta = sub.hidden;
      sub.hidden = !aberta; b.setAttribute('aria-expanded', String(aberta)); b.textContent = aberta ? 'Fechar' : b.dataset.rot;
      if (aberta) abertos.add(b.dataset.abre); else abertos.delete(b.dataset.abre);
    }; });
    const acumulo = c.querySelector('.pe-acumulo');
    if (acumulo) acumulo.ontoggle = () => { if (acumulo.open) abertos.add('acumulo'); else abertos.delete('acumulo'); };
    const denovo = document.getElementById('pe-de-novo');
    if (denovo) denovo.onclick = () => route();
    filtrar();
  }
  async function pagina() { await buscar(); if (CURRENT_PAGE === 'pendencias') desenhar(); }
  const redesenhar = () => { if (dados && dono === quem() && !busca) desenhar(); };   // com uma consulta em andamento, pagina() desenha quando ela chegar

  window.ProagroPendencias = { menu, pagina, redesenhar };
})();
