// Propósito: relatórios do Orçamento Anual (PDF e Excel) ganham análises extras — despesas × Business Plan, previsto × realizado, comparativo com o ano anterior —
//            e a grade mensal do PDF deixa de quebrar os números (sem "R$" nas células, colunas ajustadas ao conteúdo, "valores em R$" no título).
// Entradas: public/app.js, public/index.html, public/orcamento-extra.js (cálculo puro) e blocos scripts/2026-12-16_orcamento_extra_{pdf,excel}.txt.
// Saídas: os arquivos alterados (idempotente). Como executar: node scripts/2026-12-16_orcamento_extra_aplicar.js (raiz do repo)
const fs = require('fs');
const bloco = n => fs.readFileSync(`scripts/2026-12-16_orcamento_extra_${n}.txt`, 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, '');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 90)); return s.replace(a, () => b); };

edita('public/index.html', s => s.includes('orcamento-extra.js') ? s : troca(s, '  <script src="/app.js"></script>\n', '  <script src="/app.js"></script>\n  <script src="/orcamento-extra.js"></script>\n'));

edita('public/app.js', s => {
  if (s.includes('orcExtraPdf')) return s;
  // helpers de PDF e Excel
  s = troca(s, "function exportOrcamentoCompletoPDF(a) {", bloco('pdf'));
  s = troca(s, "async function exportOrcamentoExcel(a, completo) {", bloco('excel'));
  // grade do PDF: números sem quebra
  s = troca(s, "    const colunasNum = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, M]));", "    // Colunas ajustadas ao conteúdo e sem \"R$\" nas células (o título diz \"valores em R$\"): os totais grandes deixam de quebrar em duas linhas.\n    const colunasNum = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, { halign: 'right', cellWidth: 'wrap' }]));\n    const n2 = v => brl(v).replace(/^R\\$\\s*/, '');");
  s = troca(s, "body: g.lista.map(c => [c.cat, ...c.meses.map(v => v ? brl(v) : '—'), brl(c.total), orcPct(c.pct)]),\n        foot: [['Total', ...g.totalMes.map(v => v ? brl(v) : '—'), brl(g.total), '100,0%']],", "body: g.lista.map(c => [c.cat, ...c.meses.map(v => v ? n2(v) : '—'), n2(c.total), orcPct(c.pct)]),\n        foot: [['Total', ...g.totalMes.map(v => v ? n2(v) : '—'), n2(g.total), '100,0%']],");
  s = troca(s, "    grade('Receitas orçadas — grade mensal', a.receitas);\n    grade('Despesas orçadas — grade mensal', a.despesas);", "    grade('Receitas orçadas — grade mensal (valores em R$)', a.receitas);\n    grade('Despesas orçadas — grade mensal (valores em R$)', a.despesas);");
  // PDF completo: seções novas antes da curva ABC
  s = troca(s, "    // ---- 4. Curva ABC ----\n    if (a.abc.length) {", "    // ---- 3b. Business Plan, previsto x realizado e ano anterior ----\n    orcExtraPdf(doc, a, secao, rodape, true);\n\n    // ---- 4. Curva ABC ----\n    if (a.abc.length) {");
  // PDF resumo: BP e projeção
  s = troca(s, "    bloco('Despesas orçadas', a.despesas);\n", "    bloco('Despesas orçadas', a.despesas);\n    orcExtraPdf(doc, a, secao, rodape, false);\n");
  // Excel
  s = troca(s, "    aporteXlTotal(ws1, L, ['Ano', k.receita, k.despesa, k.resultado, k.resultado, k.margem], [1, 2, 3, 4], ['left', R, R, R, R, R]);\n    ws1.getCell(L, 6).numFmt = PCT;\n", "    aporteXlTotal(ws1, L, ['Ano', k.receita, k.despesa, k.resultado, k.resultado, k.margem], [1, 2, 3, 4], ['left', R, R, R, R, R]);\n    ws1.getCell(L, 6).numFmt = PCT;\n    L += 3;\n    L = orcExtraExcelResumo(ws1, L, a.extra);\n");
  s = troca(s, "      // ---------- Curva ABC ----------\n      const ws4", "      orcExtraExcelAbas(wb, a, sub, idLogo);\n\n      // ---------- Curva ABC ----------\n      const ws4");
  // coleta dos dados extras ao gerar
  s = troca(s, "      const a = orcamentoAnalise(year, rows);\n      if (formato === 'excel')", "      const a = orcamentoAnalise(year, rows);\n      // Análises extras: BP, realizado do ano e realizado do ano anterior (quem não pode ler o realizado recebe só o que for possível).\n      let actuals = null; try { actuals = await api('/api/reports/actuals/' + year); } catch (e) { /* sem permissão para o realizado */ }\n      if (typeof orcamentoExtra === 'function') {\n        a.extra = orcamentoExtra({ ano: year, linhas: rows, bp, actuals, prev });\n        a.alertas = a.alertas.concat(a.extra.alertas);\n      }\n      if (formato === 'excel')");
  return s;
});
console.log('ok');
