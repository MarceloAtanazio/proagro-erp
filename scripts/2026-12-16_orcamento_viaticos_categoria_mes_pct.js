// Propósito: análise de Viáticos categoria × mês com a participação (%) de cada categoria sobre o total do mês — grade de valores e grade de % — no PDF (Resumo e Completo) e no Excel.
// Entradas: public/app.js (funções orcViaticosPdf e orcViaticosExcelAba). Saídas: public/app.js alterado (idempotente). Como executar: node scripts/2026-12-16_orcamento_viaticos_categoria_mes_pct.js
const fs = require('fs');
const f = 'public/app.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const troca = (a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); s = s.replace(a, () => b); };
if (!s.includes('Participação de cada categoria no total do mês')) {
  // PDF: a grade de valores passa a sair também no Resumo; segue a grade de % sobre o mês
  troca("  if (completo && v.temRealizado && v.categorias.some(c => c.real)) {\n    const col =", "  if (v.temRealizado && v.categorias.some(c => c.real)) {\n    const col =");
  troca("      columnStyles: col\n    }));\n  }\n}\n",
    "      columnStyles: col\n    }));\n" +
    "    // participação de cada categoria no total do mês (cada coluna soma 100%)\n" +
    "    const parte = (x, tot) => tot > 0.004 ? (x / tot * 100).toFixed(1).replace('.', ',') + '%' : '—';\n" +
    "    doc.autoTable(relatorioTabelaEstilo(rodape, {\n" +
    "      startY: secao('Participação de cada categoria no total do mês (% sobre o mês)'),\n" +
    "      head: [['Categoria', ...MESES_.slice(0, v.nowM), 'Ano']],\n" +
    "      body: v.categorias.map(c => [c.cat, ...c.meses.slice(0, v.nowM).map((x, i) => parte(x, v.mensal[i].real)), parte(c.real, v.real)]),\n" +
    "      foot: [['Total', ...v.mensal.slice(0, v.nowM).map(m => m.real > 0.004 ? '100,0%' : '—'), v.real > 0.004 ? '100,0%' : '—']], footStyles: { ...foot, fontSize: 6.8 },\n" +
    "      styles: { font: 'helvetica', fontSize: 6.8, cellPadding: 1.4, textColor: [40, 46, 42], lineColor: [225, 231, 227], lineWidth: 0.15 },\n" +
    "      columnStyles: col\n    }));\n  }\n}\n");
  // Excel: grade de % logo após a grade de valores
  troca("      ['Total', ...v.mensal.slice(0, nm).map(m => m.real), v.real]);\n  }\n}",
    "      ['Total', ...v.mensal.slice(0, nm).map(m => m.real), v.real]);\n" +
    "    const pt = (x, tot) => tot > 0.004 ? x / tot : null;\n" +
    "    const cabP = ['Categoria', ...MES.slice(0, nm), 'Ano'];\n" +
    "    L = orcExtraXlTabela(ws, L, 'Participação de cada categoria no total do mês (% sobre o mês)', n, cabP, ['left', ...Array(n - 1).fill(R)],\n" +
    "      v.categorias.map(c => [c.cat, ...c.meses.slice(0, nm).map((x, i) => pt(x, v.mensal[i].real)), pt(c.real, v.real)]), [],\n" +
    "      Array.from({ length: n - 1 }, (_, i) => i + 1),\n" +
    "      ['Total', ...v.mensal.slice(0, nm).map(m => m.real > 0.004 ? 1 : null), v.real > 0.004 ? 1 : null]);\n  }\n}");
}
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
