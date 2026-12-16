// Propósito: análise de Viáticos categoria × mês também do ORÇADO (12 meses) com % de cada categoria sobre o mês — antes só existia para o realizado e, em ano sem realizado (ex.: 2027), nada aparecia.
// Entradas: public/orcamento-extra.js e public/app.js. Saídas: ambos alterados (idempotente). Como executar: node scripts/2026-12-16_orcamento_viaticos_orcado_categoria_mes.js
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = fn(s.replace(/\r\n/g, '\n')); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };

edita('public/orcamento-extra.js', s => {
  if (s.includes('orcMeses')) return s;
  s = troca(s, "categorias.push({ cat: nome, orcAno: soma(orcSub[nome]), orc: soma(orcSub[nome].slice(0, nowM)), real: soma(rm), meses: rm });", "categorias.push({ cat: nome, orcAno: soma(orcSub[nome]), orc: soma(orcSub[nome].slice(0, nowM)), real: soma(rm), meses: rm, orcMeses: orcSub[nome] });");
  s = troca(s, "categorias.push({ cat: rot[k] || k, orcAno: 0, orc: 0, real: soma(realCat[k]), meses: realCat[k], semOrcamento: true })", "categorias.push({ cat: rot[k] || k, orcAno: 0, orc: 0, real: soma(realCat[k]), meses: realCat[k], orcMeses: Array(12).fill(0), semOrcamento: true })");
  s = troca(s, "categorias.push({ cat: 'Orçado sem detalhamento', orcAno: orcAno - sOrcAno, orc: orcYtd - sOrc, real: 0, meses: Array(12).fill(0), nota: true });", "categorias.push({ cat: 'Orçado sem detalhamento', orcAno: orcAno - sOrcAno, orc: orcYtd - sOrc, real: 0, meses: Array(12).fill(0), orcMeses: orcMes.map((x, i) => x - soma(categorias.map(c => c.orcMeses[i]))), nota: true });");
  s = troca(s, "categorias.push({ cat: 'Reembolsos pagos (Contas a Pagar)', orcAno: 0, orc: 0, real: real - sReal, meses: rm, nota: true });", "categorias.push({ cat: 'Reembolsos pagos (Contas a Pagar)', orcAno: 0, orc: 0, real: real - sReal, meses: rm, orcMeses: Array(12).fill(0), nota: true });");
  return s;
});

edita('public/app.js', s => {
  if (s.includes('Orçado de Viáticos por categoria e mês')) return s;
  // PDF
  s = troca(s, "  if (v.temRealizado && v.categorias.some(c => c.real)) {\n    const col = Object.fromEntries(",
    "  // orçado por categoria e mês, e % de cada categoria sobre o total do mês (vale também para ano sem realizado)\n" +
    "  const linhasO = v.categorias.filter(c => c.orcAno > 0.004);\n" +
    "  if (linhasO.length) {\n" +
    "    const colO = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [i + 1, { halign: 'right', cellWidth: 'wrap' }]));\n" +
    "    const estO = { font: 'helvetica', fontSize: 6.8, cellPadding: 1.4, textColor: [40, 46, 42], lineColor: [225, 231, 227], lineWidth: 0.15 };\n" +
    "    const totO = v.mensal.map(m => m.orc), parteO = (x, t) => t > 0.004 ? (x / t * 100).toFixed(1).replace('.', ',') + '%' : '—';\n" +
    "    doc.autoTable(relatorioTabelaEstilo(rodape, {\n" +
    "      startY: secao('Orçado de Viáticos por categoria e mês (valores em R$)'),\n" +
    "      head: [['Categoria', ...MESES_, 'Ano']], body: linhasO.map(c => [c.cat, ...c.orcMeses.map(n2), n2(c.orcAno)]),\n" +
    "      foot: [['Total', ...totO.map(n2), n2(v.orcAno)]], footStyles: { ...foot, fontSize: 6.8 }, styles: estO, columnStyles: colO\n" +
    "    }));\n" +
    "    doc.autoTable(relatorioTabelaEstilo(rodape, {\n" +
    "      startY: secao('Orçado: participação de cada categoria no total do mês (% sobre o mês)'),\n" +
    "      head: [['Categoria', ...MESES_, 'Ano']], body: linhasO.map(c => [c.cat, ...c.orcMeses.map((x, i) => parteO(x, totO[i])), parteO(c.orcAno, v.orcAno)]),\n" +
    "      foot: [['Total', ...totO.map(t => t > 0.004 ? '100,0%' : '—'), v.orcAno > 0.004 ? '100,0%' : '—']], footStyles: { ...foot, fontSize: 6.8 }, styles: estO, columnStyles: colO\n" +
    "    }));\n" +
    "  }\n" +
    "  if (v.temRealizado && v.categorias.some(c => c.real)) {\n    const col = Object.fromEntries(");
  s = troca(s, "doc.autoTable(relatorioTabelaEstilo(rodape, {\n      startY: secao('Realizado de Viáticos por categoria e mês (valores em R$)'),", "doc.autoTable(relatorioTabelaEstilo(rodape, {\n      startY: secao('Realizado de Viáticos por categoria e mês (valores em R$)'),");
  // Excel
  s = troca(s, "  if (v.temRealizado && v.categorias.some(c => c.real)) {\n    const cab = ['Categoria', ...MES.slice(0, nm), 'Total'], n = cab.length;",
    "  const linhasO = v.categorias.filter(c => c.orcAno > 0.004);\n" +
    "  if (linhasO.length) {\n" +
    "    const cabO = ['Categoria', ...MES, 'Ano'], nO = cabO.length, totO = v.mensal.map(m => m.orc), ptO = (x, t) => t > 0.004 ? x / t : null;\n" +
    "    L = orcExtraXlTabela(ws, L, 'Orçado de Viáticos por categoria e mês', nO, cabO, ['left', ...Array(nO - 1).fill(R)],\n" +
    "      linhasO.map(c => [c.cat, ...c.orcMeses, c.orcAno]), Array.from({ length: nO - 1 }, (_, i) => i + 1), [], ['Total', ...totO, v.orcAno]);\n" +
    "    L = orcExtraXlTabela(ws, L, 'Orçado: participação de cada categoria no total do mês (% sobre o mês)', nO, cabO, ['left', ...Array(nO - 1).fill(R)],\n" +
    "      linhasO.map(c => [c.cat, ...c.orcMeses.map((x, i) => ptO(x, totO[i])), ptO(c.orcAno, v.orcAno)]), [], Array.from({ length: nO - 1 }, (_, i) => i + 1),\n" +
    "      ['Total', ...totO.map(t => t > 0.004 ? 1 : null), v.orcAno > 0.004 ? 1 : null]);\n" +
    "  }\n" +
    "  if (v.temRealizado && v.categorias.some(c => c.real)) {\n    const cab = ['Categoria', ...MES.slice(0, nm), 'Total'], n = cab.length;");
  return s;
});
console.log('ok');
