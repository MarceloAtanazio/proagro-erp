/* ============================================================
   PÁGINAS — VISUAL NOVO (experimento). Kit comum a TODAS as telas:
     · cabeçalho de página no estilo do Dashboard (seção, título grande,
       descrição de uma linha e etiquetas, como "23 fornecedores");
     · reaplica os enfeites quando uma tela se redesenha sozinha
       (ex.: depois de dar baixa ou de trocar de aba do RH), coisa que
       só a troca de página fazia antes.
   O visual dos componentes (abas, cartões, listas, formulários, avisos…)
   vem do tema-paginas.css. Só age com o visual "Novo" ligado.
   ============================================================ */
(function () {
  'use strict';
  const novo = () => window.ProagroTema && ProagroTema.ui === 'novo';
  const app = () => document.getElementById('view-app');
  const conteudo = () => document.getElementById('content');

  const DESCRICAO = {
    pendencias: 'O que espera uma ação, do mais urgente ao que pode esperar. Cada linha some sozinha quando é resolvida.',
    pagar: 'Títulos a pagar, baixas, aprovações e o pacote da tesouraria.',
    receber: 'Títulos a receber, recebimentos e conciliação com o extrato.',
    fluxo: 'Entradas e saídas do caixa, realizadas e projetadas.',
    conciliacao: 'Confronte o extrato bancário com os lançamentos do sistema.',
    orcamento: 'Planeje receitas e despesas do ano, mês a mês.',
    orcadoreal: 'Compare o que foi orçado com o que de fato aconteceu.',
    relatorios: 'Relatórios gerenciais para acompanhar a empresa.',
    viaticos: 'Solicitações de viagem, transferências, comprovações e reembolsos de km.',
    suprimentos: 'Estoque, equipamentos e envios para a equipe.',
    rh: 'Pessoas, admissões, férias, benefícios e vagas.',
    fornecedores: 'Cadastro de fornecedores e condições de pagamento.',
    contratos: 'Contratos vigentes, vencimentos e geração de minutas.',
    usuarios: 'Quem acessa o sistema e o que cada pessoa pode fazer.',
    categorias: 'Categorias e centros de custo que alimentam os lançamentos e os relatórios.',
    config: 'Parâmetros gerais do sistema.'
  };
  // [singular, plural] do que a tabela principal da página lista
  const SUBSTANTIVO = {
    pagar: ['título', 'títulos'], receber: ['título', 'títulos'], viaticos: ['solicitação', 'solicitações'], fornecedores: ['fornecedor', 'fornecedores'],
    contratos: ['contrato', 'contratos'], usuarios: ['usuário', 'usuários'], suprimentos: ['item', 'itens']
  };
  // etiquetas extras por página, lidas da própria tela (ex.: ativos e inativos de Fornecedores)
  const EXTRA = {
    fluxo: () => { const f = window.ProagroFluxo && ProagroFluxo.d; return f ? [{ t: brDate(f.de) + ' – ' + brDate(f.ate), cls: '' }] : []; },
    fornecedores: c => { const ok = c.querySelectorAll('#tbl tbody .badge.ok').length, off = c.querySelectorAll('#tbl tbody .badge.off').length;
      return (ok ? [{ t: ok + (ok === 1 ? ' ativo' : ' ativos'), cls: 'ok' }] : []).concat(off ? [{ t: off + (off === 1 ? ' inativo' : ' inativos'), cls: '' }] : []); }
  };
  const CARREGANDO = c => { const t = c.innerText.trim(); return t === 'Carregando…' || !!c.querySelector('.nd-skel'); };
  let observaTabela = null;

  function contarLinhas(c) {
    const t = c.querySelector('.table-wrap table tbody'); if (!t) return null;
    return [...t.querySelectorAll('tr')].filter(tr => !tr.querySelector('.empty') && !tr.classList.contains('via-fam-filho') && !tr.querySelector('td[colspan]')).length;
  }
  function textoEtiqueta(hash, n) {
    const [s, p] = SUBSTANTIVO[hash] || ['registro', 'registros'];
    return n + ' ' + (n === 1 ? s : p);
  }

  function inserirHero(c, page) {
    const hash = page.hash;
    const secao = (typeof secaoDaPagina === 'function' ? secaoDaPagina(hash) : '') || '';
    const hero = document.createElement('header'); hero.className = 'nd-pagina-hero';
    const n = contarLinhas(c);
    hero.innerHTML = `<div class="nd-pagina-hero-txt">
        ${secao ? `<div class="nd-hero-data">${secao}</div>` : ''}
        <h1 class="nd-hero-titulo">${page.title}</h1>
        ${DESCRICAO[hash] ? `<p class="nd-hero-sub">${DESCRICAO[hash]}</p>` : ''}
      </div>
      <div class="nd-hero-lado"><div class="nd-hero-chips"></div><div class="nd-hero-acoes"></div></div>`;
    const chipsEl = hero.querySelector('.nd-hero-chips');
    const montarChips = () => { const m = contarLinhas(c); let h = m != null ? '<span class="nd-chip">' + textoEtiqueta(hash, m) + '</span>' : ''; if (EXTRA[hash]) EXTRA[hash](c).forEach(x => { h += '<span class="nd-chip ' + x.cls + '">' + x.t + '</span>'; }); chipsEl.innerHTML = h; };
    montarChips();
    c.insertBefore(hero, c.firstChild);
    arrumarBarra(c, hero);
    // a etiqueta acompanha a tabela quando ela é redesenhada (filtros, busca)
    if (observaTabela) { observaTabela.disconnect(); observaTabela = null; }
    const tabela = c.querySelector('.table-wrap table');
    if (tabela && n != null) {
      observaTabela = new MutationObserver(montarChips);
      observaTabela.observe(tabela, { childList: true });
    }
  }

  // Barra de filtros só com filtros: os botões do fim dela (Exportar, + Novo…) sobem para o cabeçalho, sempre no mesmo lugar, e a lista começa mais
  // alto. "Limpar filtros" só aparece quando há filtro. No celular os campos ficam atrás do botão "Filtros", que mostra quantos estão em uso.
  // Os botões são MOVIDOS (não copiados): continuam com o id e o clique que app.js deu a eles, e com o bloqueio de quem só tem leitura.
  function arrumarBarra(c, hero) {
    const tb = c.querySelector(':scope > .toolbar'); if (!tb) return;
    const sp = tb.querySelector(':scope > .spacer'), acoes = hero.querySelector('.nd-hero-acoes');
    if (sp) { while (sp.nextElementSibling) acoes.appendChild(sp.nextElementSibling); sp.remove(); }
    const busca = tb.querySelector('input[type="search"]');
    const campos = [...tb.querySelectorAll('select, input[type="date"]')].filter(x => x.style.display !== 'none' && !(x.id === 'f-status' && tb.querySelector('.nd-tabs')));
    if (!campos.length || !tb.querySelector('#btn-clear')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn nd-filtros-btn'; b.setAttribute('aria-expanded', 'false');
    b.onclick = () => b.setAttribute('aria-expanded', String(tb.classList.toggle('nd-filtros-abertos')));
    if (busca) busca.after(b); else tb.insertBefore(b, tb.firstChild);
    const conta = () => {
      const n = campos.filter(x => x.value).length;
      b.innerHTML = 'Filtros' + (n ? '<b>' + n + '</b>' : ''); b.setAttribute('aria-label', n ? 'Filtros, ' + n + ' em uso' : 'Filtros');
      tb.classList.toggle('nd-sem-filtro', !n && !(busca && busca.value));
    };
    ['input', 'change'].forEach(ev => tb.addEventListener(ev, conta)); tb.addEventListener('click', () => setTimeout(conta, 0)); conta();
  }

  function aplicar(hash) {
    const a = app(), c = conteudo(); if (!a || !c) return;
    if (!novo()) { a.classList.remove('nd-tem-hero'); return; }
    if (hash !== 'fluxo') c.classList.remove('nd-fx-page');   // marca do Fluxo não vaza para outras telas
    if (hash !== 'orcadoreal') c.classList.remove('nd-ovr-page');   // nem a do Orçado x Realizado
    if (CARREGANDO(c)) return;
    // já enfeitada (o Dashboard tem o cabeçalho próprio, de tema-dashboard.js)
    if (c.querySelector('.nd-hero, .nd-pagina-hero')) { a.classList.add('nd-tem-hero'); return; }
    const page = (typeof PAGES !== 'undefined') ? PAGES.find(p => p.hash === hash) : null;
    if (!page || hash === 'dashboard') return;
    if ((hash === 'pagar' || hash === 'receber') && window.ProagroNovo && ProagroNovo.financeiro) ProagroNovo.financeiro(hash);
    if (hash === 'fluxo' && window.ProagroNovo && ProagroNovo.fluxo) ProagroNovo.fluxo();
    inserirHero(c, page);
    a.classList.add('nd-tem-hero');
  }

  // Telas que se redesenham sozinhas (baixa, trocar aba, salvar…) trocam os filhos de #content: enfeita de novo.
  let agendado = null;
  function observarConteudo() {
    const c = conteudo(); if (!c || c.__ndObs) return; c.__ndObs = true;
    new MutationObserver(() => {
      if (agendado) clearTimeout(agendado);
      agendado = setTimeout(() => { agendado = null; aplicar(typeof CURRENT_PAGE !== 'undefined' ? CURRENT_PAGE : (location.hash || '').slice(1)); }, 30);
    }).observe(c, { childList: true });
  }
  const iniciar = () => { observarConteudo(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
  window.addEventListener('load', iniciar);
  window.addEventListener('proagro:tema', () => { const a = app(); if (a && !novo()) a.classList.remove('nd-tem-hero'); });

  window.ProagroNovo = Object.assign(window.ProagroNovo || {}, { pagina: aplicar });
})();
