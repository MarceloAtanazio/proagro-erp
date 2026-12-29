/* ============================================================
   ORÇADO × REALIZADO — VISUAL NOVO (experimento). Por cima da tela original
   (ano, escopo, exportar, tabelas e gráficos continuam os de app.js):
   · escopo em abas (YTD | Ano completo) e ano com setas;
   · "Execução do orçamento" em destaque: medidor circular, orçado, realizado
     e saldo, + cartões (variação, categorias acima, maiores desvios, receitas,
     projeção do ano pelo ritmo atual); os cartões antigos ficam ocultos;
   · pontos de atenção (os mesmos do relatório "Análise completa");
   · mês a mês (despesas | receitas | resultado acumulado);
   · tabelas com barra de execução na coluna "% realizado".
   Os dois gráficos originais são refinados em tema-graficos.js.
   Dados: window.ProagroOvr (publicado por renderOrcadoReal em app.js).
   ============================================================ */
(function () {
  'use strict';
  const novo = () => window.ProagroTema && ProagroTema.ui === 'novo';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const E = v => (typeof esc === 'function' ? esc(v) : String(v == null ? '' : v));
  const compacto = v => { const a = Math.abs(v); if (a >= 1e6) return (a / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi'; if (a >= 1e3) return (a / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' mil'; return a.toLocaleString('pt-BR', { maximumFractionDigits: 0 }); };
  const moeda = v => (v < 0 ? '−' : '') + 'R$ ' + compacto(v);
  const p1 = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
  const sinal = v => (v > 0 ? '+' : v < 0 ? '−' : '');
  let graficos = [], modoMes = 'desp';
  // média mensal e fechamento do ano no ritmo atual (conta única em orcamento-extra.js); nulos enquanto não houver mês fechado
  const projetar = O => { const m = Array(12).fill(0); O.actuals.despesas.forEach(a => { m[a.month - 1] += Number(a.total) || 0; }); return window.projecaoDoAno(m, O.year); };

  function clique(el, fn) { el.onclick = fn; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } }; }

  function barraSuperior() {
    const tb = $('#content .toolbar'); if (!tb || $('.nd-ovr-seg', tb)) return;
    const sel = $('#v-scope', tb), ano = $('#v-year', tb); if (!sel || !ano) return;
    sel.classList.add('nd-ovr-orig');
    const seg = document.createElement('div'); seg.className = 'nd-seg nd-ovr-seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Período');
    seg.innerHTML = `<button type="button" data-escopo="ytd">Acumulado (YTD)</button><button type="button" data-escopo="full">Ano completo</button>`;
    $$('button', seg).forEach(b => { b.setAttribute('aria-pressed', String(sel.value === b.dataset.escopo)); b.onclick = () => { sel.value = b.dataset.escopo; sel.dispatchEvent(new Event('change')); }; });
    sel.after(seg);
    const passo = d => { ano.value = String(Number(ano.value) + d); ano.dispatchEvent(new Event('change')); };
    const bt = (t, d, rot) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'nd-ovr-ano'; b.textContent = t; b.title = rot; b.setAttribute('aria-label', rot); b.onclick = () => passo(d); return b; };
    ano.before(bt('‹', -1, 'Ano anterior')); ano.after(bt('›', 1, 'Próximo ano'));
  }

  function hero(O) {
    const c = $('#content'), orig = $('.grid.kpis', c); if (!orig || $('.nd-ovr', c)) return;
    const titulo = orig.previousElementSibling; if (titulo && titulo.classList.contains('dash-section-title')) titulo.classList.add('nd-ovr-orig');
    orig.classList.add('nd-ovr-orig');
    const a = O.analise();
    const d = O.desp, comOrc = d.filter(r => r.orc > 0), tOrc = d.reduce((s, r) => s + r.orc, 0), tReal = d.reduce((s, r) => s + r.real, 0), dif = tReal - tOrc;
    const pct = tOrc ? tReal / tOrc * 100 : null, acima = comOrc.filter(r => r.real > r.orc);
    const maiorR = [...comOrc].sort((x, y) => Math.abs(y.dif) - Math.abs(x.dif))[0], maiorP = [...comOrc].sort((x, y) => y.pct - x.pct)[0];
    const tOrcR = O.rec.reduce((s, r) => s + r.orc, 0), tRealR = O.rec.reduce((s, r) => s + r.real, 0), pctR = tOrcR ? tRealR / tOrcR * 100 : null;
    const orcAno = O.budgets.filter(b => b.type === 'despesa').reduce((s, b) => s + (Number(b.amount) || 0), 0);
    const ritmo = projetar(O), mesesF = ritmo.ate - ritmo.de;
    // média orçada nos mesmos meses da realizada; sem mês fechado, a do período da tela
    const mediaOrc = mesesF ? O.budgets.filter(b => b.type === 'despesa' && b.month > ritmo.de && b.month <= ritmo.ate).reduce((s, b) => s + (Number(b.amount) || 0), 0) / mesesF : tOrc / (O.maxM || 1);
    const proj = O.maxM < 12 ? ritmo.fechamento : null, projPct = proj != null && orcAno ? proj / orcAno * 100 : null;
    const periodo = O.scope === 'ytd' ? 'Jan–' + MESES[O.maxM - 1] : 'ano completo';
    const raio = 62, circ = 2 * Math.PI * raio, ocup = pct == null ? 0 : Math.min(1.5, pct / 100) / 1.5;   // o anel vai a 150%; a marca de 100% fica em 2/3
    const corAnel = pct == null ? 'var(--muted)' : pct <= 100 ? 'var(--verde-500)' : pct <= 110 ? 'var(--warn)' : 'var(--danger)';
    const estado = pct == null ? ['pend', 'sem orçamento'] : pct <= 100 ? ['ok', 'dentro do orçado'] : pct <= 110 ? ['warn', 'até 10% acima'] : ['late', 'acima do orçado'];
    // medidor: preenchimento em % de uma escala, com marca opcional (ex.: o 100% do orçado) e parte "projetada" tracejada
    const medidor = (fill, marca, extra) => `<div class="nd-ovr-m"><i style="width:${Math.max(0, Math.min(100, fill)).toFixed(1)}%"></i>${extra != null ? `<em style="left:${Math.max(0, Math.min(100, fill)).toFixed(1)}%;width:${Math.max(0, Math.min(100 - fill, extra)).toFixed(1)}%"></em>` : ''}${marca != null ? `<u style="left:${marca.toFixed(1)}%" title="Orçado"></u>` : ''}</div>`;
    const kpi = (cls, rotulo, valor, det, atr, fmt, extra, icone, chip) => `
      <article class="nd-kpi nd-ovr-k ${cls}" ${atr || ''}>
        <div class="nd-kpi-top"><span class="nd-via-ic">${icone || '•'}</span><span class="nd-kpi-label">${rotulo}</span>${chip ? `<span class="nd-chip ${chip[0]}">${chip[1]}</span>` : ''}</div>
        <div class="nd-kpi-valor" ${typeof valor === 'number' ? `data-conta="${valor}" data-fmt="${fmt || 'brl'}"` : ''}>${typeof valor === 'number' ? '0' : valor}</div>
        <div class="nd-via-det">${det}</div>${extra || ''}</article>`;
    const pontos = [...comOrc].sort((x, y) => y.pct - x.pct).map(r => `<i class="${r.pct > 110 ? 'late' : r.pct > 100 ? 'warn' : 'ok'}" title="${E(r.cat)}: ${p1(r.pct)} do orçado"></i>`).join('');
    const escalaP = maiorP ? Math.max(150, Math.ceil(maiorP.pct / 50) * 50) : 150;
    const escalaProj = Math.max(proj || 0, orcAno) * 1.08 || 1;
    const sec = document.createElement('section'); sec.className = 'nd-ovr';
    sec.innerHTML = `
      <p class="nd-ovr-rotulo">Despesas — ${periodo} de ${O.year}</p>
      <div class="orc-bp nd-ovr-bp" id="ovr-bp" hidden></div>
      <div class="nd-ovr-bento">
        <article class="nd-card nd-ovr-hero">
          <div class="nd-kpi-top"><span class="nd-kpi-label">Execução do orçamento</span><span class="nd-chip ${estado[0]}">${estado[1]}</span></div>
          <div class="nd-ovr-hero-corpo">
            <div class="nd-ovr-anel"><svg viewBox="0 0 150 150" class="nd-gauge"><circle class="g-fundo" cx="75" cy="75" r="${raio}"/><circle class="g-valor" cx="75" cy="75" r="${raio}" stroke="${corAnel}" stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - ocup)}"/></svg>
              <div class="nd-ovr-anel-tx"><b>${pct == null ? '—' : p1(pct)}</b><small>do orçado</small></div></div>
            <dl class="nd-ovr-valores">
              <div><dt>Orçado</dt><dd data-conta="${tOrc}">R$ 0,00</dd></div>
              <div><dt>Realizado</dt><dd data-conta="${tReal}">R$ 0,00</dd></div>
              <div class="${dif <= 0 ? 'ok' : 'late'}"><dt>${dif <= 0 ? 'Ainda disponível' : 'Acima do orçado'}</dt><dd data-conta="${Math.abs(dif)}">R$ 0,00</dd></div>
            </dl></div>
          <div class="nd-ovr-hero-pe">
            <div class="nd-ovr-hero-barra" title="Realizado em relação ao orçado (a marca é o 100%)">${medidor(pct == null ? 0 : Math.min(150, pct) / 150 * 100, 100 / 150 * 100)}</div>
            <div class="nd-ovr-hero-med" title="${mesesF ? 'Médias dos meses já fechados: ' + MESES[ritmo.de] + ' a ' + MESES[ritmo.ate - 1] : 'A média realizada aparece quando o primeiro mês fechar'}"><div><small>Média mensal orçada</small><b>${brl(mediaOrc)}</b></div><div><small>Média mensal realizada</small><b>${mesesF ? brl(ritmo.mediaMes) : '—'}</b></div><div><small>Categorias</small><b>${comOrc.length}</b></div></div>
          </div>
        </article>
        <div class="nd-ovr-grade">
          ${kpi(dif > 0 ? 'red' : 'ok', 'Variação total', sinal(dif) + brl(Math.abs(dif)), pct == null ? 'sem orçamento' : (dif <= 0 ? 'abaixo do orçado · ' : 'acima do orçado · ') + p1(pct) + ' do orçado',
            '', null, '<div class="nd-spark"><canvas id="nd-ovr-sp-var"></canvas></div>', dif > 0 ? '▲' : '▼', [dif > 0 ? 'late' : 'ok', dif > 0 ? 'acima' : 'economia'])}
          ${kpi(acima.length ? 'warn' : 'ok', 'Categorias acima do orçado', `${acima.length} / ${comOrc.length}`, acima.length ? 'clique para ver as categorias acima' : 'todas dentro do orçado', acima.length ? 'role="button" tabindex="0" data-ovr="acima"' : '', null,
            `<div class="nd-ovr-pontos" aria-label="Categorias: verde dentro, âmbar até 10% acima, vermelho mais de 10% acima">${pontos}</div>`, '≠')}
          ${kpi(maiorR ? (maiorR.dif > 0 ? 'red' : 'ok') : '', 'Maior desvio (R$)', maiorR ? sinal(maiorR.dif) + brl(Math.abs(maiorR.dif)) : '—', maiorR ? E(maiorR.cat) + (maiorR.dif > 0 ? ' · acima' : ' · abaixo') + (maiorR.orc ? ` · ${p1(Math.abs(maiorR.dif) / maiorR.orc * 100)} do orçado dela` : '') : 'sem dados',
            maiorR ? 'role="button" tabindex="0" data-cat="' + E(maiorR.cat) + '"' : '', null, maiorR && maiorR.orc ? medidor(Math.abs(maiorR.dif) / maiorR.orc * 100, null) : '', '$')}
          ${kpi(maiorP && maiorP.pct > 100 ? 'red' : 'ok', 'Maior desvio (%)', maiorP ? p1(maiorP.pct) : '—', maiorP ? E(maiorP.cat) + ' do orçado' : 'sem dados',
            maiorP ? 'role="button" tabindex="0" data-cat="' + E(maiorP.cat) + '"' : '', null, maiorP ? medidor(maiorP.pct / escalaP * 100, 100 / escalaP * 100) : '', '%')}
          ${kpi(pctR == null ? '' : pctR >= 100 ? 'ok' : 'warn', 'Receitas', pctR == null ? '—' : p1(pctR), tOrcR ? `${brl(tRealR)} de ${brl(tOrcR)}` : 'sem orçamento de receitas',
            '', null, '<div class="nd-spark"><canvas id="nd-ovr-sp-rec"></canvas></div>', '↑', pctR == null ? null : [pctR >= 100 ? 'ok' : 'warn', pctR >= 100 ? 'meta batida' : 'abaixo do orçado'])}
          ${proj != null ? kpi(projPct > 100 ? 'red' : 'blue', 'Projeção do ano', brl(proj), `no ritmo atual · ${p1(projPct)} do orçado anual`, '', null, medidor(tReal / escalaProj * 100, orcAno / escalaProj * 100, Math.max(0, proj - tReal) / escalaProj * 100), '◔', [projPct > 100 ? 'late' : 'ok', projPct > 100 ? 'vai estourar' : 'dentro do ano'])
            : kpi('blue', 'Orçado do ano', brl(orcAno), 'despesas, ano completo', '', null, '', '◔')}
        </div></div>
      ${a.alertas && a.alertas.length ? `<article class="nd-card nd-ovr-alertas"><div class="nd-card-cab"><h3>Pontos de atenção</h3><span class="nd-chip warn">${a.alertas.length}</span></div><ul>${a.alertas.map(t => `<li><span aria-hidden="true">⚠</span>${E(t)}</li>`).join('')}</ul></article>` : ''}
      <article class="nd-card nd-ovr-mes"><div class="nd-card-cab"><h3>Mês a mês <small>orçado × realizado</small></h3>
        <div class="nd-seg" role="group" aria-label="Visão mensal"><button type="button" data-mes="desp">Despesas</button><button type="button" data-mes="rec">Receitas</button><button type="button" data-mes="res">Resultado acumulado</button></div></div>
        <div class="nd-ovr-mes-cv"><canvas id="nd-ovr-mes"></canvas></div></article>`;
    orig.parentNode.insertBefore(sec, orig);
    bpOvr(O, sec, tReal, orcAno);
    if (window.ProagroNovo && ProagroNovo.contar) ProagroNovo.contar(sec);
    $$('[data-mes]', sec).forEach(b => { b.onclick = () => { modoMes = b.dataset.mes; mensal(O, a, sec); }; });
    $$('[data-ovr="acima"]', sec).forEach(el => clique(el, () => { const alvo = $$('#content h3').find(h => /^Despesas$/.test(h.textContent.trim())); if (alvo) alvo.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
    // minigráficos mensais e atalhos para a linha da categoria
    if (window.ProagroNovo && ProagroNovo.sparkline && a.porMes.length > 1) {
      const rot = a.porMes.map(x => x.mes);
      ProagroNovo.sparkline($('#nd-ovr-sp-var', sec), a.porMes.map(x => x.difDespesa), dif > 0 ? '#B23A2F' : '#3DAE43', rot);
      ProagroNovo.sparkline($('#nd-ovr-sp-rec', sec), a.porMes.map(x => x.receitaReal), '#3DAE43', rot);
    }
    $$('[data-cat]', sec).forEach(el => clique(el, () => {
      const tr = $$('#content tbody tr').find(t => t.firstElementChild && t.firstElementChild.textContent.trim() === el.dataset.cat); if (!tr) return;
      tr.scrollIntoView({ behavior: 'smooth', block: 'center' }); tr.classList.add('nd-ovr-pisca'); setTimeout(() => tr.classList.remove('nd-ovr-pisca'), 2200);
    }));
    mensal(O, a, sec);
  }

  // Business Plan: vendas previstas do ano (digitadas no Orçamento Anual) e as despesas como % do BP, contra a meta
  // (padrão 8%). Mostra o orçado do ano, o realizado até agora e a projeção do ano pelo ritmo atual.
  async function bpOvr(O, sec, tReal, orcAno) {
    const alvo = $('#ovr-bp', sec); if (!alvo || typeof api !== 'function') return;
    let bp; try { bp = await api('/api/budgets/' + O.year + '/bp'); } catch (e) { return; }
    if (!document.body.contains(alvo)) return;   // a tela já foi redesenhada enquanto o BP carregava
    const prev = Number(bp.vendas_previstas) || 0, meta = Number(bp.meta_pct) || 0;
    const real = bp.vendas_realizadas == null ? null : Number(bp.vendas_realizadas), temReal = real != null && isFinite(real) && real > 0;
    const vendas = temReal ? real : prev;   // base do percentual: o realizado, quando informado; senão a previsão do BP
    const hoje = new Date(), cur = hoje.getFullYear();
    const mesesDec = O.year < cur ? 12 : O.year === cur ? hoje.getMonth() + 1 : 0;
    const proj = temReal ? null : projetar(O).fechamento;   // com vendas realizadas (acumulado) não se projeta
    const pct2 = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + '%';
    const irOrcamento = () => { try { sessionStorage.setItem('orc-year', String(O.year)); } catch (e) { /* segue */ } location.hash = 'orcamento'; };
    const teto = vendas ? vendas * meta / 100 : null;
    const pOrc = prev ? orcAno / prev * 100 : null, pReal = vendas ? tReal / vendas * 100 : null, pProj = vendas && proj != null ? proj / vendas * 100 : null;
    const ref = pProj != null ? pProj : pReal;   // o status olha o ano inteiro (projeção) quando ele ainda está em curso
    const estado = ref == null ? '' : ref <= meta ? 'ok' : ref <= meta * 1.1 ? 'warn' : 'late';
    const rot = { ok: 'dentro da meta', warn: 'até 10% acima da meta', late: 'acima da meta', '': 'vendas não informadas' }[estado];
    const periodo = O.scope === 'ytd' ? 'Jan–' + MESES[O.maxM - 1] : 'ano completo';
    const brData = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; };
    const escala = 150, fill = pReal == null || !meta ? 0 : Math.min(escala, pReal / meta * 100) / escala * 100;
    const fillProj = pProj == null || pReal == null || !meta ? 0 : Math.max(0, Math.min(escala, pProj / meta * 100) / escala * 100 - fill);
    const disp = teto == null ? null : teto - tReal;
    const atingido = temReal && prev ? real / prev * 100 : null;
    alvo.hidden = false;
    alvo.innerHTML = `
      <article class="orc-bpc orc-vend ${temReal ? 'tem' : 'sem'}">
        <div class="orc-bp-top"><span class="orc-kpi-rot">Vendas · ${O.year}</span>
          <span class="orc-vend-bt"><button class="btn sm primary" data-ovr-vend type="button">${temReal ? 'Atualizar vendas' : 'Informar vendas realizadas'}</button> <button class="btn sm" data-ovr-bp type="button" title="Abre o Orçamento Anual para editar o BP">Editar BP</button></span></div>
        <div class="orc-vend-grid">
          <div class="orc-vend-c">
            <span class="orc-vend-r">Previsto no BP</span>
            <b class="orc-vend-v">${prev ? brl(prev) : '<span class="orc-bp-vazio">Não informado</span>'}</b>
            <small>meta de despesas: ${pct2(meta)}</small>
            ${temReal && prev ? `<small class="orc-vend-x">${real >= prev ? 'BP superado em' : 'Falta realizar'} <b>${brl(Math.abs(prev - real))}</b></small>` : ''}
          </div>
          <div class="orc-vend-c orc-vend-real">
            <span class="orc-vend-r">Realizado${temReal ? ' · até ' + (brData(bp.vendas_realizadas_ate) || 'hoje') : ''}</span>
            <b class="orc-vend-v">${temReal ? brl(real) : '<span class="orc-bp-vazio">Informe o valor</span>'}</b>
            <small>${temReal ? (bp.vendas_realizadas_qtd ? bp.vendas_realizadas_qtd + ' apólices emitidas' : 'acumulado do ano') : 'acumulado do ano até hoje'}</small>
            ${temReal && bp.vendas_realizadas_qtd ? `<small class="orc-vend-x">Ticket médio <b>${brl(real / bp.vendas_realizadas_qtd)}</b> / apólice</small>` : ''}
          </div>
          <div class="orc-vend-c orc-vend-ating">
            <span class="orc-vend-r">Atingimento do BP</span>
            <b class="orc-vend-v">${atingido != null ? pct2(atingido) : '—'}</b>
            <small>${atingido != null ? 'do BP já realizado' : (temReal ? 'informe o BP para comparar' : 'aparece ao informar as vendas')}</small>
          </div>
        </div>
        <div class="orc-vend-bar" title="Vendas realizadas em relação ao previsto no BP"><i style="width:${atingido == null ? 0 : Math.min(100, atingido).toFixed(1)}%"></i></div>
        <div class="orc-kpi-det">${vendas ? `Teto de despesas (${pct2(meta)} das vendas ${temReal ? 'realizadas' : 'previstas'}): <b>${brl(teto)}</b>` : 'Informe o BP (em Orçamento Anual) ou as vendas realizadas para medir as despesas contra a meta.'}${bp.observacao ? ` · ${E(bp.observacao)}` : ''}${temReal && bp.vendas_meses ? ' <button class="btn sm" data-ovr-meses type="button">Vendas por mês</button>' : ''}</div>
      </article>
      <article class="orc-bpc orc-bp-pct orc-dsp ${estado}">
        <div class="orc-bp-top"><span class="orc-kpi-rot">Despesas realizadas sobre ${temReal ? 'as vendas realizadas' : 'o BP'} · ${periodo}</span><span class="orc-st ${estado}">${rot}</span></div>
        ${pReal == null ? `<div class="orc-bp-val">—<small>meta: até ${pct2(meta)}</small></div>` : `<div class="orc-vend-grid orc-dsp-grid">
          <div class="orc-vend-c orc-dsp-pct">
            <span class="orc-vend-r">% sobre ${temReal ? 'as vendas' : 'o BP'}</span>
            <b class="orc-vend-v">${pct2(pReal)}</b>
            <small>meta: até <b>${pct2(meta)}</b></small>
          </div>
          <div class="orc-vend-c">
            <span class="orc-vend-r">Despesas realizadas</span>
            <b class="orc-vend-v">${brl(tReal)}</b>
            <small>${periodo}</small>
          </div>
          <div class="orc-vend-c ${disp >= 0 ? 'pos' : 'neg'}">
            <span class="orc-vend-r">${disp >= 0 ? 'Ainda cabem na meta' : 'Acima do teto'}</span>
            <b class="orc-vend-v">${brl(Math.abs(disp))}</b>
            <small>teto da meta: <b>${brl(teto)}</b></small>
          </div>
        </div>`}
        <div class="orc-m" aria-hidden="true"><i style="width:${fill.toFixed(1)}%"></i>${fillProj ? `<em style="left:${fill.toFixed(1)}%;width:${fillProj.toFixed(1)}%"></em>` : ''}<u style="left:66.67%" title="Meta"></u></div>
        <div class="orc-kpi-det">${pReal == null ? 'Sem vendas informadas, não há como calcular o percentual.'
          : `${pOrc != null ? `Orçado do ano: <b>${pct2(pOrc)}</b> do BP` : ''}${temReal ? '' : `${pOrc != null ? ' · ' : ''}Base: previsão do BP (informe as vendas realizadas para o cálculo real)`}${pProj != null && mesesDec < 12 ? ` · Projeção do ano pelo ritmo atual: <b class="${pProj <= meta ? 'orc-bom' : 'orc-ruim'}">${pct2(pProj)}</b> (${brl(proj)})` : ''}`}</div>
      </article>`;
    $$('[data-ovr-vend]', alvo).forEach(b => clique(b, () => vendasModal(O, bp, sec, tReal, orcAno)));
    $$('[data-ovr-meses]', alvo).forEach(b => clique(b, () => mesesModal(O, bp)));
    $$('[data-ovr-bp]', alvo).forEach(b => clique(b, irOrcamento));
  }

  // Vendas realizadas do ano até o momento: importadas da planilha de gestão de propostas (gestao_propostas.xlsx) ou digitadas à mão.
  // Valor vazio volta a usar a previsão do BP. Regra da planilha em public/vendas-planilha.js.
  const brDataIso = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; };
  function vendasModal(O, bp, sec, tReal, orcAno) {
    const d = new Date(), hojeISO = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    let imp = null;   // leitura da planilha ainda não salva
    openModal('Vendas realizadas ' + O.year, `
      <div class="field"><label for="vr-file">Importar da planilha de gestão de propostas (.xlsx)</label><input type="file" id="vr-file" accept=".xlsx,.xls"></div>
      <div id="vr-conf" class="orc-vi-conf"></div>
      ${fld('vr-valor', 'Vendas realizadas até o momento (R$)', 'number', bp.vendas_realizadas == null ? '' : bp.vendas_realizadas, 'step="0.01" min="0"')}
      ${fld('vr-ate', 'Posição em (data)', 'date', bp.vendas_realizadas_ate || hojeISO)}
      <p class="hint">A planilha conta as propostas da safra <strong>${O.year}/${O.year}</strong> ou <strong>${O.year}/${O.year + 1}</strong> com situação <strong>Aprovada</strong> ou <strong>Suscrito</strong>, pelo <strong>prêmio total</strong> (emitido), e mostra o detalhe mês a mês antes de você salvar. Canceladas e Rejeitadas ficam de fora. Também dá para digitar o acumulado à mão; salvar vazio volta a usar a previsão do BP.</p>`,
      [{ label: 'Cancelar', onClick: closeModal },
       { label: 'Salvar', cls: 'primary', onClick: async () => {
          const v = $('#vr-valor').value;
          if (v !== '' && (!isFinite(Number(v)) || Number(v) < 0)) return modalError('Informe um valor válido.');
          const comDetalhe = imp && v !== '' && Math.abs(Number(v) - imp.total) < 0.005;
          const body = { valor: v === '' ? null : Number(v), ate: $('#vr-ate').value };
          if (comDetalhe) { body.meses = { valores: imp.valores, qtds: imp.qtds }; body.qtd = imp.qtd; body.fonte = 'Planilha de gestão de propostas'; }
          try {
            await api('/api/budgets/' + O.year + '/bp/vendas-realizadas', { method: 'PUT', body });
            closeModal(); toast(v === '' ? 'Voltou a usar a previsão do BP.' : 'Vendas realizadas salvas.');
            bpOvr(O, sec, tReal, orcAno);
          } catch (e) { modalError(e.message); }
       } }], { wide: true });
    const mostra = r => {
      const box = $('#vr-conf'); if (!box) return;
      const ign = Object.entries(r.ignoradas).map(([k, g]) => E(k) + ': ' + g.qtd + ' (' + brl(g.total) + ')').join(' · ');
      const linhas = r.valores.map((x, i) => `<tr><td>${MESES[i]}</td><td class="num">${r.qtds[i]}</td><td class="num">${brl(x)}</td></tr>`).join('');
      box.innerHTML = `<div class="alert-item ok">✅ ${r.qtd} propostas · prêmio total <b>${brl(r.total)}</b>${r.ate ? ' · última emissão em ' + brDataIso(r.ate) : ''}</div>
        <table class="orc-vi-t"><thead><tr><th>Mês de emissão</th><th class="num">Apólices</th><th class="num">Prêmio total</th></tr></thead><tbody>${linhas}</tbody></table>
        ${ign ? `<p class="hint">Fora da conta: ${ign}.</p>` : ''}
        ${r.avisos.length ? `<div class="alert-item warn">⚠️ ${r.avisos.slice(0, 5).map(E).join('<br>⚠️ ')}</div>` : ''}`;
    };
    $('#vr-file').onchange = async e => {
      const f = e.target.files && e.target.files[0], box = $('#vr-conf'); imp = null; box.innerHTML = '';
      const antigo = $('#modal-body .form-msg'); if (antigo) antigo.remove();
      if (!f) return;
      if (typeof XLSX === 'undefined' || typeof window.vendasPlanilhaLer !== 'function') return modalError('O leitor de planilhas não carregou. Recarregue a página (Ctrl+F5) e tente de novo.');
      box.innerHTML = '<p class="hint">Lendo a planilha…</p>';
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
        const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { raw: true, defval: '' });
        const r = window.vendasPlanilhaLer(linhas, O.year);
        if (!r.ok) { box.innerHTML = ''; return modalError(r.erro); }
        imp = r; $('#vr-valor').value = r.total; if (r.ate) $('#vr-ate').value = r.ate; mostra(r);
      } catch (err) { box.innerHTML = ''; modalError('Não consegui ler a planilha: ' + err.message); }
    };
    $('#vr-valor').addEventListener('input', () => {
      if (!imp) return; const v = Number($('#vr-valor').value), box = $('#vr-conf'); if (!box) return;
      if (Math.abs(v - imp.total) < 0.005) mostra(imp); else box.innerHTML = '<div class="alert-item warn">⚠️ Valor alterado à mão: o detalhe mês a mês da planilha não será salvo.</div>';
    });
  }

  // Vendas por mês (da planilha importada): prêmio e nº de apólices por mês de emissão, % do ano e acumulado.
  function mesesModal(O, bp) {
    const m = bp.vendas_meses; if (!m || !m.valores) return;
    const tot = m.valores.reduce((t, x) => t + x, 0), maior = Math.max(1, ...m.valores); let acum = 0;
    const linhas = m.valores.map((x, i) => {
      acum += x;
      return `<tr><td>${MESES[i]}</td><td class="num">${(m.qtds && m.qtds[i]) || 0}</td><td class="num">${brl(x)}</td><td class="num">${tot ? p1(x / tot * 100) : '—'}</td><td class="num">${brl(acum)}</td><td><div class="orc-vm-b"><i style="width:${(x / maior * 100).toFixed(1)}%"></i></div></td></tr>`;
    }).join('');
    openModal('Vendas por mês · ' + O.year, `
      <table class="orc-vi-t orc-vm"><thead><tr><th>Mês de emissão</th><th class="num">Apólices</th><th class="num">Prêmio total</th><th class="num">% do ano</th><th class="num">Acumulado</th><th></th></tr></thead>
      <tbody>${linhas}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${(m.qtds || []).reduce((t, q) => t + q, 0)}</td><td class="num">${brl(tot)}</td><td class="num">100%</td><td></td><td></td></tr></tfoot></table>
      <p class="hint">${bp.vendas_realizadas_fonte ? E(bp.vendas_realizadas_fonte) + ' · ' : ''}posição em ${brDataIso(bp.vendas_realizadas_ate)}. Mês = data de emissão da apólice.</p>`,
      [{ label: 'Fechar', cls: 'primary', onClick: closeModal }], { wide: true });
  }

  function mensal(O, a, sec) {
    $$('[data-mes]', sec).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mes === modoMes)));
    graficos.forEach(g => { try { g.destroy(); } catch (e) { /* já destruído */ } }); graficos = [];
    const cv = $('#nd-ovr-mes', sec); if (!cv || !window.Chart) return; const m = a.porMes, rot = m.map(x => x.mes.slice(0, 3));
    const claro = !(window.ProagroTema && ProagroTema.tema === 'escuro'), orcCor = claro ? 'rgba(31,78,120,.35)' : 'rgba(106,165,219,.45)';
    let cfg;
    if (modoMes === 'res') {
      cfg = { type: 'line', data: { labels: rot, datasets: [
        { label: 'Resultado acumulado orçado', data: m.map(x => x.acumuladoOrc), borderColor: claro ? '#1F4E78' : '#6AA5DB', borderDash: [7, 5], borderWidth: 2.5, tension: .3, pointRadius: 0, pointHoverRadius: 6, fill: false },
        { label: 'Resultado acumulado realizado', data: m.map(x => x.acumuladoReal), borderColor: '#3DAE43', borderWidth: 3, tension: .3, pointRadius: 3, pointHoverRadius: 7, fill: false }] } };
    } else {
      const desp = modoMes === 'desp', orc = m.map(x => desp ? x.despesaOrc : x.receitaOrc), real = m.map(x => desp ? x.despesaReal : x.receitaReal);
      const ruim = (r, o) => (desp ? r > o : r < o);
      cfg = { type: 'bar', data: { labels: rot, datasets: [
        { label: 'Orçado', data: orc, backgroundColor: orcCor, borderRadius: 8, borderSkipped: false, maxBarThickness: 26 },
        { label: 'Realizado', data: real, backgroundColor: real.map((r, i) => (ruim(r, orc[i]) ? '#B23A2F' : '#3DAE43')), borderRadius: 8, borderSkipped: false, maxBarThickness: 26 }] } };
    }
    cfg.options = { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } }, tooltip: { padding: 14, callbacks: { label: c => ' ' + c.dataset.label + ': ' + brl(c.parsed.y) } } },
      scales: { x: { grid: { display: false }, border: { display: false } }, y: { border: { display: false }, ticks: { maxTicksLimit: 6, callback: v => moeda(v) } } } };
    graficos.push(typeof makeChart === 'function' ? makeChart(cv, cfg) : new Chart(cv, cfg));
  }

  function tabelas(O) {
    const tbs = $$('#content .table-wrap table'); if (tbs.length < 2) return;
    [[tbs[0], O.rec, true], [tbs[1], O.desp, false]].forEach(([t, rows, receita]) => {
      $$('tbody tr:not(.ovr-sub)', t).forEach((tr, i) => {
        const r = rows[i], td = tr.children[4]; if (!r || !td || td.querySelector('.nd-ovr-pct')) return;
        if (r.pct == null) { td.innerHTML = '<span class="nd-ovr-sem">—</span>'; return; }
        const ok = receita ? r.dif >= 0 : r.dif <= 0, aviso = !ok && Math.abs(r.dif) / (r.orc || 1) <= 0.1, tom = ok ? 'ok' : aviso ? 'warn' : 'late';
        td.innerHTML = `<div class="nd-ovr-pct ${tom}"><span title="A marca é o 100% do orçado"><i style="width:${(Math.min(r.pct, 150) / 150 * 100).toFixed(1)}%"></i></span><b>${p1(r.pct)}</b></div>`;
      });
      const h = t.closest('.table-wrap').previousElementSibling; if (h && h.tagName === 'H3') h.classList.add('nd-ovr-h');
    });
  }

  function aplica() {
    if (!novo()) return; const O = window.ProagroOvr, c = $('#content'); if (!O || !c || !$('#v-year', c)) return;
    c.classList.add('nd-ovr-page'); barraSuperior(); hero(O); tabelas(O);
  }
  document.addEventListener('proagro:ovr', aplica);
  window.ProagroNovo = Object.assign(window.ProagroNovo || {}, { orcado: aplica });
})();
