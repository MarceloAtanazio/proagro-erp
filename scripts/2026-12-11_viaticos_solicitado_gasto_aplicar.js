// Propósito: acrescenta a análise "Solicitado × gasto" (por categoria, colaborador, OT e mês) ao Painel do período de Viáticos
//            e aos Fechamentos em PDF e Excel (public/app.js, public/tema-viaticos.js, public/tema-viaticos.css).
// Entradas: os três arquivos acima. Saídas: os mesmos arquivos alterados (idempotente: não reaplica se já estiver aplicado).
// Como executar: node scripts/2026-12-11_viaticos_solicitado_gasto_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };

// ---------------------------------------------------------------- app.js
edita('public/app.js', s => {
  if (s.includes('function viaticosSolGastoLinhas')) return s;
  // 1) itens de despesa passam a carregar a OT e a chave da categoria
  s = troca(s, "      status: VIA_STATUS_LABEL[s.status], data: d.data, categoria: DESP_CAT_LABEL[d.categoria] || d.categoria,\n      descricao: d.descricao || '', valor: d.valor",
    "      status: VIA_STATUS_LABEL[s.status], data: d.data, categoria: DESP_CAT_LABEL[d.categoria] || d.categoria,\n      descricao: d.descricao || '', valor: d.valor, solId: s.id, catKey: d.categoria");
  // 2) funções da análise, antes da agregação do fechamento
  const funcoes = `// ============================================================
// SOLICITADO x GASTO por categoria
// "Solicitado" = a previsão de cada OT por categoria (previsao_por_categoria, recalculada pelo servidor); "gasto" = as despesas
// comprovadas. A comprovação é única por família (OT de origem + complementares): as despesas moram na OT de origem, então a análise
// por OT agrupa a família inteira sob a OT de origem. OTs canceladas não entram no solicitado. Reembolso de km fica de fora (não é despesa
// comprovada). Diferença = solicitado − gasto: negativa = gastou mais do que pediu.
// ============================================================
const SG_DIMS = [['categoria', 'Categoria'], ['colaborador', 'Colaborador'], ['ot', 'OT'], ['mes', 'Mês']];
const sgArred = x => Math.round((Number(x) || 0) * 100) / 100;
function viaticosSolGastoLinhas(sols, itens) {
  const raizDe = s => s.familia_raiz_id || s.id;
  const porId = new Map(sols.map(s => [s.id, s]));
  const fams = new Map(), mapa = new Map();
  const infoFam = s => {
    const id = raizDe(s);
    if (!fams.has(id) || s.id === id) fams.set(id, { ot: s.ordem_trabalho || ('#' + s.id), colaborador: s.colaborador_name || '—', mes: String(s.data_inicio || '').slice(0, 7) });
    return id;
  };
  const soma = (fam, cat, campo, v) => { const k = fam + '|' + cat, o = mapa.get(k) || { fam, cat, solicitado: 0, gasto: 0 }; o[campo] += v; mapa.set(k, o); };
  sols.forEach(s => {
    if (s.status === 'cancelada') return;
    const fam = infoFam(s);
    const prev = s.previsao_por_categoria && typeof s.previsao_por_categoria === 'object' ? Object.entries(s.previsao_por_categoria).filter(([, v]) => vlr(v) > 0) : [];
    if (prev.length) prev.forEach(([c, v]) => soma(fam, c, 'solicitado', vlr(v)));
    else if (viaTotalSolicitado(s) > 0) soma(fam, 'sem_detalhe', 'solicitado', viaTotalSolicitado(s));
  });
  itens.forEach(i => { const s = porId.get(i.solId); if (s) soma(infoFam(s), i.catKey || 'outro', 'gasto', vlr(i.valor)); });
  return [...mapa.values()].map(o => {
    const f = fams.get(o.fam);
    return { fam: o.fam, ot: f.ot, colaborador: f.colaborador, mes: f.mes, cat: o.cat,
      categoria: o.cat === 'sem_detalhe' ? 'Sem detalhamento' : (DESP_CAT_LABEL[o.cat] || o.cat), solicitado: sgArred(o.solicitado), gasto: sgArred(o.gasto) };
  });
}
function viaticosSolGastoAgrupar(linhas, dim) {
  const mesRot = m => (m && m.length === 7 ? m.slice(5) + '/' + m.slice(0, 4) : '—');
  const chave = { categoria: l => l.categoria, colaborador: l => l.colaborador, ot: l => String(l.fam), mes: l => l.mes || '—' }[dim];
  const rotulo = { categoria: l => l.categoria, colaborador: l => l.colaborador, ot: l => 'OT ' + l.ot + ' — ' + l.colaborador, mes: l => mesRot(l.mes) }[dim];
  const filho = dim === 'categoria' ? l => l.colaborador : l => l.categoria;
  const mk = (rot, sol, gas) => ({ rotulo: rot, solicitado: sgArred(sol), gasto: sgArred(gas), dif: sgArred(sol - gas), uso: sol > 0 ? gas / sol : null });
  const grupos = new Map();
  linhas.forEach(l => {
    const k = chave(l), g = grupos.get(k) || { k, rot: rotulo(l), sol: 0, gas: 0, fil: new Map() };
    g.sol += l.solicitado; g.gas += l.gasto;
    const f = g.fil.get(filho(l)) || { sol: 0, gas: 0 }; f.sol += l.solicitado; f.gas += l.gasto; g.fil.set(filho(l), f);
    grupos.set(k, g);
  });
  const lista = [...grupos.values()].map(g => ({ chave: g.k, ...mk(g.rot, g.sol, g.gas),
    filhos: [...g.fil.entries()].map(([r, f]) => mk(r, f.sol, f.gas)).sort((a, b) => Math.max(b.gasto, b.solicitado) - Math.max(a.gasto, a.solicitado)) }));
  return dim === 'mes' ? lista.sort((a, b) => String(a.chave).localeCompare(String(b.chave)))
    : lista.sort((a, b) => Math.max(b.gasto, b.solicitado) - Math.max(a.gasto, a.solicitado));
}
function viaticosSolGasto(sols, itens) {
  const linhas = viaticosSolGastoLinhas(sols, itens);
  const sol = linhas.reduce((a, l) => a + l.solicitado, 0), gas = linhas.reduce((a, l) => a + l.gasto, 0);
  return { linhas, total: { solicitado: sgArred(sol), gasto: sgArred(gas), dif: sgArred(sol - gas), uso: sol > 0 ? gas / sol : null },
    por: Object.fromEntries(SG_DIMS.map(([d]) => [d, viaticosSolGastoAgrupar(linhas, d)])) };
}
const sgUso = u => (u == null ? '—' : Math.round(u * 100) + '%');

`;
  s = troca(s, 'async function buildViaticosFechamento(sols, periodo = {}) {', funcoes + 'async function buildViaticosFechamento(sols, periodo = {}) {');
  s = troca(s, '  return { sols, itens, kpis, porStatus, porColaborador, porCategoria, matriz, periodo };',
    '  return { sols, itens, kpis, porStatus, porColaborador, porCategoria, matriz, periodo, solGasto: viaticosSolGasto(sols, itens) };');

  // 3) PDF: quatro quadros logo depois de "Gastos por categoria"
  const pdf = `    // ---- 3b. Solicitado x gasto (categoria, colaborador, OT e mes) ----
    const sg = f.solGasto, MS = { halign: 'right' };
    if (sg.linhas.length) {
      SG_DIMS.forEach(([dim, rot]) => {
        const lista = sg.por[dim]; if (!lista.length) return;
        doc.autoTable(relatorioTabelaEstilo(rodape, {
          startY: secao('Solicitado × gasto por ' + rot.toLowerCase() + (dim === 'mes' ? ' (mês de início da OT)' : '') + (dim === 'categoria' ? ' — diferença = solicitado − gasto' : '')),
          head: [[rot, 'Solicitado', 'Gasto', 'Diferença', '% usado']],
          body: lista.map(l => [l.rotulo, brl(l.solicitado), brl(l.gasto), brl(l.dif), sgUso(l.uso)]),
          foot: [['Total', brl(sg.total.solicitado), brl(sg.total.gasto), brl(sg.total.dif), sgUso(sg.total.uso)]],
          footStyles: { fillColor: REL_VERDE_CLARO, textColor: REL_VERDE, fontStyle: 'bold', fontSize: 8 },
          columnStyles: { 1: MS, 2: MS, 3: MS, 4: MS },
          didParseCell: hook => { if (hook.section === 'body' && hook.column.index === 3 && lista[hook.row.index].dif < 0) hook.cell.styles.textColor = REL_VERMELHO; }
        }));
      });
    }

    // ---- 4. Quadro colaborador x categoria ----`;
  s = troca(s, '    // ---- 4. Quadro colaborador x categoria ----', pdf);

  // 4) Excel (ExcelJS): quatro abas de resumo + uma de detalhe filtravel
  const xl = `    // ---------- Abas: Solicitado x gasto ----------
    if (f.solGasto.linhas.length) {
      const sg = f.solGasto, alinhaSG = ['left', R, R, R, R];
      [['categoria', 'Categoria', 'Solic x Gasto Categoria'], ['colaborador', 'Colaborador', 'Solic x Gasto Pessoa'], ['ot', 'OT', 'Solic x Gasto OT'], ['mes', 'Mês (início da OT)', 'Solic x Gasto Mês']].forEach(([dim, rot, nome]) => {
        const lista = sg.por[dim], wsx = wb.addWorksheet(nome, { views: [{ showGridLines: false }] });
        let l = aporteXlCabecalho(wb, wsx, sub, idLogo, [dim === 'ot' ? 46 : 32, 18, 18, 18, 12], 'Solicitado × gasto por ' + rot.replace(' (início da OT)', '').toLowerCase());
        aporteXlCabecalhoColunas(wsx, l, [rot, 'Solicitado', 'Gasto', 'Diferença (solic. − gasto)', '% usado'], alinhaSG); l++;
        const ini = l;
        l = aporteXlCorpo(wsx, l, lista.map(x => [x.rotulo, x.solicitado, x.gasto, x.dif, x.uso]), [1, 2, 3], alinhaSG);
        lista.forEach((_, i) => { wsx.getCell(ini + i, 5).numFmt = '0%'; });
        aporteXlTotal(wsx, l, ['Total', sg.total.solicitado, sg.total.gasto, sg.total.dif, sg.total.uso], [1, 2, 3], alinhaSG);
        wsx.getCell(l, 5).numFmt = '0%';
      });
      const wsd = wb.addWorksheet('Solic x Gasto Detalhe', { views: [{ showGridLines: false }] });
      const alD = ['left', 'left', C, 'left', R, R, R];
      let ld = aporteXlCabecalho(wb, wsd, sub, idLogo, [12, 30, 11, 22, 16, 16, 16], 'Solicitado × gasto — detalhe por OT e categoria (filtre por qualquer coluna)');
      aporteXlCabecalhoColunas(wsd, ld, ['OT', 'Colaborador', 'Mês', 'Categoria', 'Solicitado', 'Gasto', 'Diferença'], alD);
      const cabD = ld; ld++;
      const detalhe = sg.linhas.slice().sort((a, b) => String(a.ot).localeCompare(String(b.ot), 'pt-BR', { numeric: true }) || a.categoria.localeCompare(b.categoria, 'pt-BR'));
      ld = aporteXlCorpo(wsd, ld, detalhe.map(x => [x.ot, x.colaborador, x.mes ? x.mes.slice(5) + '/' + x.mes.slice(0, 4) : '—', x.categoria, x.solicitado, x.gasto, sgArred(x.solicitado - x.gasto)]), [4, 5, 6], alD);
      aporteXlTotal(wsd, ld, ['Total', '', '', '', sg.total.solicitado, sg.total.gasto, sg.total.dif], [4, 5, 6], alD);
      wsd.views = [{ state: 'frozen', ySplit: cabD, showGridLines: false }];
      wsd.autoFilter = { from: { row: cabD, column: 1 }, to: { row: ld - 1, column: 7 } };
    }

    // ---------- Aba 4: Pessoa x Categoria ----------`;
  s = troca(s, '    // ---------- Aba 4: Pessoa x Categoria ----------', xl);

  // 5) Excel sem formatacao (reserva)
  s = troca(s, "  add('Extrato', [['Colaborador', 'OT', 'Período', 'Data', 'Categoria', 'Descrição', 'Valor'],",
    "  if (f.solGasto && f.solGasto.linhas.length) add('Solic x Gasto Detalhe', [['OT', 'Colaborador', 'Mês', 'Categoria', 'Solicitado', 'Gasto', 'Diferença'],\n    ...f.solGasto.linhas.map(x => [x.ot, x.colaborador, x.mes, x.categoria, x.solicitado, x.gasto, sgArred(x.solicitado - x.gasto)])], [4, 5, 6]);\n  add('Extrato', [['Colaborador', 'OT', 'Período', 'Data', 'Categoria', 'Descrição', 'Valor'],");
  return s;
});

// ---------------------------------------------------------------- tema-viaticos.js (painel)
edita('public/tema-viaticos.js', s => {
  if (s.includes('nd-pn-sg')) return s;
  // helper (antes de painelRender)
  const helper = `  // ---------- Solicitado × gasto (categoria | colaborador | OT | mês) ----------
  const SG_DIMS = [['categoria', 'Categoria'], ['colaborador', 'Colaborador'], ['ot', 'OT'], ['mes', 'Mês']];
  const sgDimAtual = () => { try { const d = sessionStorage.getItem('via-sg'); return SG_DIMS.some(x => x[0] === d) ? d : 'categoria'; } catch (e) { return 'categoria'; } };
  function sgTabela(sg, dim) {
    const lista = sg.por[dim], rot = SG_DIMS.find(x => x[0] === dim)[1];
    const barra = u => (u == null ? '<small>sem previsão</small>' : \`<span><i style="width:\${Math.min(100, u * 100).toFixed(0)}%"></i></span><small>\${pct(u)}</small>\`);
    const dif = v => \`<td class="num \${v < 0 ? 'neg' : ''}">\${v < 0 ? '−' + brl(-v) : brl(v)}</td>\`;
    const corpo = lista.map((l, i) => \`<tr class="sg-pai" data-k="\${i}" title="Clique para ver o detalhe"><td><span class="sg-seta">▸</span> <b>\${E(l.rotulo)}</b></td><td class="num">\${brl(l.solicitado)}</td><td class="num">\${brl(l.gasto)}</td>\${dif(l.dif)}<td class="nd-pn-prog \${l.uso != null && l.uso > 1 ? 'estouro' : ''}">\${barra(l.uso)}</td></tr>\`
      + l.filhos.map(c => \`<tr class="sg-filho" data-p="\${i}" hidden><td class="sg-nome">\${E(c.rotulo)}</td><td class="num">\${brl(c.solicitado)}</td><td class="num">\${brl(c.gasto)}</td>\${dif(c.dif)}<td class="nd-pn-prog \${c.uso != null && c.uso > 1 ? 'estouro' : ''}">\${barra(c.uso)}</td></tr>\`).join('')).join('');
    const t = sg.total;
    return \`<div class="nd-pn-rolagem"><table class="nd-pn-tb nd-pn-sgtb"><thead><tr><th>\${rot}</th><th class="num">Solicitado</th><th class="num">Gasto</th><th class="num">Diferença</th><th>% usado</th></tr></thead><tbody>\${corpo}
      <tr class="sg-total"><td><b>Total</b></td><td class="num"><b>\${brl(t.solicitado)}</b></td><td class="num"><b>\${brl(t.gasto)}</b></td>\${dif(t.dif)}<td class="nd-pn-prog">\${barra(t.uso)}</td></tr></tbody></table></div>\`;
  }
  function sgCard(sg) {
    if (!sg || !sg.linhas.length) return '';
    return \`<article class="nd-card nd-pn-largo nd-pn-sg"><div class="nd-card-cab"><h3>Solicitado × gasto</h3><span class="nd-chip">\${brl(sg.total.gasto)} de \${brl(sg.total.solicitado)}</span></div>
      <div class="nd-pn-seg" role="tablist" aria-label="Agrupar por">\${SG_DIMS.map(([d, r]) => \`<button type="button" role="tab" data-sgdim="\${d}" aria-selected="\${d === sgDimAtual()}">Por \${r.toLowerCase()}</button>\`).join('')}</div>
      <div id="nd-pn-sg-corpo">\${sgTabela(sg, sgDimAtual())}</div>
      <p class="nd-pn-nota">Solicitado = previsão de cada OT por categoria (OTs canceladas ficam fora); gasto = despesas comprovadas. Diferença = solicitado − gasto: em vermelho, gastou mais do que pediu. Despesa em categoria não prevista aparece com solicitado zero. Reembolso de km não entra. Clique numa linha para abrir o detalhe; o Excel do Fechamento traz uma aba filtrável por OT, pessoa, mês e categoria.</p></article>\`;
  }
  function sgLiga(p, sg) {
    const corpo = $('#nd-pn-sg-corpo', p); if (!corpo) return;
    const liga = () => corpo.querySelectorAll('.sg-pai').forEach(tr => { tr.onclick = () => { const abre = tr.classList.toggle('aberto'); corpo.querySelectorAll('.sg-filho[data-p="' + tr.dataset.k + '"]').forEach(f => { f.hidden = !abre; }); }; });
    liga();
    p.querySelectorAll('[data-sgdim]').forEach(b => { b.onclick = () => {
      try { sessionStorage.setItem('via-sg', b.dataset.sgdim); } catch (e) { /* sem sessionStorage */ }
      p.querySelectorAll('[data-sgdim]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
      corpo.innerHTML = sgTabela(sg, b.dataset.sgdim); liga();
    }; });
  }

  async function painelRender() {`;
  s = troca(s, '  async function painelRender() {', helper);
  // posiciona o card entre "situacao/categoria" e "quando se gastou"
  s = troca(s, "      ${tempo ? `<article class=\"nd-card nd-pn-largo\"><div class=\"nd-card-cab\"><h3>Quando se gastou", "      ${sgCard(f.solGasto)}\n      ${tempo ? `<article class=\"nd-card nd-pn-largo\"><div class=\"nd-card-cab\"><h3>Quando se gastou");
  s = troca(s, '    const mais = $(\'#nd-pn-mais\', p);', '    sgLiga(p, f.solGasto);\n    const mais = $(\'#nd-pn-mais\', p);');
  return s;
});

// ---------------------------------------------------------------- tema-viaticos.css
edita('public/tema-viaticos.css', s => s.includes('.nd-pn-seg') ? s : s.replace(/\n*$/, '\n') + `
/* Solicitado x gasto */
.nd-pn-seg { display: inline-flex; flex-wrap: wrap; gap: 4px; padding: 4px; border-radius: 999px; background: color-mix(in srgb, var(--muted) 10%, transparent); margin: 0 0 8px; }
.nd-pn-seg button { border: 0; background: transparent; color: var(--muted); font: 600 12.5px var(--font); padding: 7px 14px; border-radius: 999px; cursor: pointer; transition: background .2s, color .2s; }
.nd-pn-seg button[aria-selected="true"] { background: var(--card); color: var(--verde-700); box-shadow: var(--shadow); }
.nd-pn-sgtb .sg-pai { cursor: pointer; } .nd-pn-sgtb .sg-pai:hover td { background: color-mix(in srgb, var(--verde-500) 11%, transparent); }
.nd-pn-sgtb .sg-seta { display: inline-block; width: 12px; color: var(--muted); transition: transform .2s; } .nd-pn-sgtb .sg-pai.aberto .sg-seta { transform: rotate(90deg); }
.nd-pn-sgtb .sg-filho td { background: transparent; border-bottom: 1px dashed color-mix(in srgb, var(--muted) 25%, transparent); border-radius: 0; font-size: 12.5px; padding: 7px 12px; }
.nd-pn-sgtb .sg-filho[hidden] { display: none; } .nd-pn-sgtb .sg-nome { padding-left: 34px; color: var(--ink-2, var(--muted)); }
.nd-pn-sgtb .sg-total td { background: color-mix(in srgb, var(--verde-500) 12%, transparent); }
.nd-pn-sgtb td.nd-pn-prog { min-width: 170px; }
.nd-pn-prog.estouro i { background: var(--danger); }
`);
console.log('ok');
