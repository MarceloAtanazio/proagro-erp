// Propósito: deixa o Excel do Orçamento com as mesmas análises do PDF — Resumo ganha as tabelas "Receitas orçadas" e "Despesas orçadas" (total, %, média, meses com valor, maior mês),
//            e as abas do BP e de Previsto x Realizado ganham as mesmas notas explicativas do PDF.
// Entradas: public/app.js. Saídas: public/app.js alterado (idempotente). Como executar: node scripts/2026-12-16_orcamento_excel_igual_pdf.js
const fs = require('fs');
const f = 'public/app.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const troca = (a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); s = s.replace(a, () => b); };
if (!s.includes('orcNotaXl')) {
  // helper de nota (linha mesclada em itálico)
  troca("const orcXlPc = v =>", "// nota explicativa em itálico, linha mesclada, igual às notas do rodapé das tabelas do PDF\nfunction orcNotaXl(ws, L, nCols, texto) {\n  ws.mergeCells(L, 1, L, nCols);\n  const c = ws.getCell(L, 1); c.value = texto;\n  c.font = { name: XL_FONTE, size: 9, italic: true, color: { argb: APORTE_XL.muted } };\n  c.alignment = { wrapText: true, vertical: 'top' }; ws.getRow(L).height = 26;\n  return L + 2;\n}\nconst orcXlPc = v =>");
  // notas
  troca("  aporteXlTotal(ws, L, ['Ano', b.orcado, b.teto, b.pct / 100, b.orcado, b.teto, b.orcado - b.teto, ''], [1, 2, 4, 5, 6], ['left', R, R, R, R, R, R, 'left']);\n  ws.getCell(L, 4).numFmt = '0.0%';\n  L += 3;",
        "  aporteXlTotal(ws, L, ['Ano', b.orcado, b.teto, b.pct / 100, b.orcado, b.teto, b.orcado - b.teto, ''], [1, 2, 4, 5, 6], ['left', R, R, R, R, R, R, 'left']);\n  ws.getCell(L, 4).numFmt = '0.0%';\n  L += 1;\n  L = orcNotaXl(ws, L, 8, 'O BP é anual: o teto de cada mês é o teto anual ÷ 12. A barra mostra a despesa do mês; compare com o teto do mês na coluna ao lado.') + 1;");
  troca("    L2 = orcExtraXlTabela(ws2, L2, 'Despesas mês a mês', 7,", "    const notaPR = 'Realizado = despesas pagas no ano (Contas a Pagar) mais os Viáticos comprovados; o repasse à carteira Flash não conta como despesa. Mesma base da tela Orçado × Realizado.';\n    L2 = orcExtraXlTabela(ws2, L2, 'Despesas mês a mês', 7,");
  // nota no fim da aba previsto x realizado
  troca("      e.mensal.map(m => [m.mes, m.orc, m.real, m.dif, orcXlPc(m.pct), m.acumOrc, m.acumReal]), [1, 2, 3, 5, 6], [4], null);\n  }",
        "      e.mensal.map(m => [m.mes, m.orc, m.real, m.dif, orcXlPc(m.pct), m.acumOrc, m.acumReal]), [1, 2, 3, 5, 6], [4], null);\n    L2 = orcNotaXl(ws2, L2 - 1, 8, notaPR);\n  }");
  // Resumo: 6 colunas e tabelas de categorias, na mesma ordem do PDF (antes do resultado mês a mês)
  troca("[38, 20, 20, 20], `Orçamento ${a.ano} — Resumo`", "[38, 20, 20, 20, 20, 26], `Orçamento ${a.ano} — Resumo`");
  troca("    aporteXlTituloTabela(ws1, L, 'Resultado mês a mês', 6); L++;",
        "    const blocoCat = (titulo, g) => {\n      if (!g.lista.length) return;\n      aporteXlTituloTabela(ws1, L, titulo, 6); L++;\n      aporteXlCabecalhoColunas(ws1, L, ['Categoria', 'Total no ano', '% do total', 'Média mensal', 'Meses com valor', 'Maior mês'], ['left', R, R, R, C, 'left']); L++;\n      const i0 = L;\n      L = aporteXlCorpo(ws1, L, g.lista.map(c => [c.cat, c.total, c.pct, c.mediaAnual, `${c.mesesComValor}/12`, `${c.maiorMes} (${brl(c.maiorValor)})`]), [1, 3], ['left', R, R, R, C, 'left']);\n      g.lista.forEach((_, i) => { ws1.getCell(i0 + i, 3).numFmt = PCT; });\n      aporteXlTotal(ws1, L, ['Total', g.total, 1, g.total / 12, '', ''], [1, 3], ['left', R, R, R, C, 'left']);\n      ws1.getCell(L, 3).numFmt = PCT; L += 3;\n    };\n    blocoCat('Receitas orçadas', a.receitas);\n    blocoCat('Despesas orçadas', a.despesas);\n\n    aporteXlTituloTabela(ws1, L, 'Resultado mês a mês', 6); L++;");
}
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
