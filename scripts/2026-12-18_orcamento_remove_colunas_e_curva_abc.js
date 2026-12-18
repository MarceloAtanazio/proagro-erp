// Propósito: relatórios do Orçamento Anual (PDF e Excel) — remove as colunas "Teto do mês" e "% do BP do mês" da tabela mês a mês do BP e remove a curva ABC (seção do PDF, aba do Excel e do Excel simples).
// Entradas: public/app.js. Saídas: public/app.js alterado (idempotente). Como executar: node scripts/2026-12-18_orcamento_remove_colunas_e_curva_abc.js
const fs = require('fs');
const f = 'public/app.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const troca = (a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); s = s.replace(a, () => b); };
const corta = (ini, fim) => { const i = s.indexOf(ini); const j = s.indexOf(fim, i); if (i < 0 || j < i) throw new Error('corte não encontrado: ' + ini.slice(0, 60)); s = s.slice(0, i) + s.slice(j); };
if (s.includes("'Teto do mês', '% do BP do mês'")) {
  // PDF: tabela mês a mês do BP
  troca("head: [['Mês', 'Despesa orçada', 'Teto do mês', '% do BP do mês', 'Acumulada', 'Teto acumulado', 'Acumulada - teto', 'Mês × teto do mês']],\n    body: b.mensal.map(m => [m.mes, brl(m.despesa), brl(m.tetoMes), pc(m.pctBP), brl(m.acumulada), brl(m.tetoAcum), sg(m.difTetoAcum), '']),\n    columnStyles: { 1: M, 2: M, 3: M, 4: M, 5: M, 6: M, 7: { cellWidth: 40 } },\n    didParseCell: h => { if (h.section === 'body' && [3, 6].includes(h.column.index) &&",
        "head: [['Mês', 'Despesa orçada', 'Acumulada', 'Teto acumulado', 'Acumulada - teto', 'Mês × teto do mês']],\n    body: b.mensal.map(m => [m.mes, brl(m.despesa), brl(m.acumulada), brl(m.tetoAcum), sg(m.difTetoAcum), '']),\n    columnStyles: { 1: M, 2: M, 3: M, 4: M, 5: { cellWidth: 40 } },\n    didParseCell: h => { if (h.section === 'body' && h.column.index === 4 &&");
  troca("didDrawCell: h => { if (h.section === 'body' && h.column.index === 7) { const m = b.mensal[h.row.index]; barra(", "didDrawCell: h => { if (h.section === 'body' && h.column.index === 5) { const m = b.mensal[h.row.index]; barra(");
  // Excel: aba do BP
  troca("aporteXlTituloTabela(ws, L, 'Mês a mês: despesa orçada × teto do BP (teto anual ÷ 12)', 8); L++;\n  aporteXlCabecalhoColunas(ws, L, ['Mês', 'Despesa orçada', 'Teto do mês', '% do BP do mês', 'Acumulada', 'Teto acumulado', 'Acumulada − teto', 'Mês × teto'], ['left', R, R, R, R, R, R, 'left']); L++;",
        "aporteXlTituloTabela(ws, L, 'Mês a mês: despesa orçada × teto do BP (teto anual ÷ 12)', 6); L++;\n  aporteXlCabecalhoColunas(ws, L, ['Mês', 'Despesa orçada', 'Acumulada', 'Teto acumulado', 'Acumulada − teto', 'Mês × teto'], ['left', R, R, R, R, 'left']); L++;");
  troca("b.mensal.map(m => [m.mes, m.despesa, m.tetoMes, m.pctBP / 100, m.acumulada, m.tetoAcum, m.difTetoAcum, '█'.repeat(Math.max(1, Math.round(m.despesa / maxM * 24)))]), [1, 2, 4, 5, 6], ['left', R, R, R, R, R, R, 'left']);\n  b.mensal.forEach((m, i) => {\n    ws.getCell(iM + i, 4).numFmt = '0.0%';\n    ws.getCell(iM + i, 8).font =",
        "b.mensal.map(m => [m.mes, m.despesa, m.acumulada, m.tetoAcum, m.difTetoAcum, '█'.repeat(Math.max(1, Math.round(m.despesa / maxM * 24)))]), [1, 2, 3, 4], ['left', R, R, R, R, 'left']);\n  b.mensal.forEach((m, i) => {\n    ws.getCell(iM + i, 6).font =");
  troca("if (m.difTetoAcum > 0.004) ws.getCell(iM + i, 7).font =", "if (m.difTetoAcum > 0.004) ws.getCell(iM + i, 5).font =");
  troca("aporteXlTotal(ws, L, ['Ano', b.orcado, b.teto, b.pct / 100, b.orcado, b.teto, b.orcado - b.teto, ''], [1, 2, 4, 5, 6], ['left', R, R, R, R, R, R, 'left']);\n  ws.getCell(L, 4).numFmt = '0.0%';\n",
        "aporteXlTotal(ws, L, ['Ano', b.orcado, b.orcado, b.teto, b.orcado - b.teto, ''], [1, 2, 3, 4], ['left', R, R, R, R, 'left']);\n");
  troca("A barra mostra a despesa do mês; compare com o teto do mês na coluna ao lado.", "A barra mostra a despesa do mês (vermelha quando passa de 1/12 do teto anual).");
  // curva ABC
  corta("    // ---- 4. Curva ABC ----", "    // ---- 5. Sazonalidade ----");
  corta("      // ---------- Curva ABC ----------", "      // ---------- Sazonalidade ----------");
  corta("    add('Curva ABC', [['Classe'", "    add('Sazonalidade'");
  troca("resultado mês a mês com acumulado, curva ABC de concentração, sazonalidade", "resultado mês a mês com acumulado, sazonalidade");
}
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
