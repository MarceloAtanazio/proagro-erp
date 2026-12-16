// Propósito: teste de fumaça das funções de desenho (PDF e Excel) das análises extras do orçamento, com doc/planilha simulados (sem jsPDF/ExcelJS).
// Entradas: public/app.js e public/orcamento-extra.js. Saídas: "OK" ou erro. Como executar: node scripts/2026-12-16_testa_orcamento_extra_render.js
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync('public/app.js', 'utf8');
const pega = (ini, fim) => { const i = src.indexOf(ini), j = src.indexOf(fim, i); assert(i >= 0 && j > i, ini); return src.slice(i, j); };
const codigo = pega('function orcBpPdf(', 'function exportOrcamentoCompletoPDF') + pega('function orcNotaXl', 'async function exportOrcamentoExcel');
const { orcamentoExtra } = require('../public/orcamento-extra');
let tabelas = 0, celulas = {};
const doc = { lastAutoTable: { finalY: 50 }, autoTable(o) { tabelas++; this.lastAutoTable = { finalY: 60 }; (o.body || []).forEach(l => l.forEach(c => assert(c !== undefined && c !== 'NaN'))); o.didParseCell && (o.body || []).forEach((_, i) => o.didParseCell({ section: 'body', column: { index: 5 }, row: { index: i }, cell: { styles: {} } })); },
  setFont() {}, setFillColor() {}, setDrawColor() {}, setLineWidth() {}, roundedRect() {}, rect() {}, line() {}, getTextWidth: () => 20, addPage() {}, setFontSize() {}, setTextColor() {}, text() {}, splitTextToSize: t => [t], internal: { pageSize: { getWidth: () => 297, getHeight: () => 210 } } };
const ws = { mergeCells() {}, getRow: () => ({}), getCell: (l, c) => (celulas[l + ',' + c] = celulas[l + ',' + c] || { font: {} }), };
const ctx = { brl: v => 'R$ ' + (Number(v) || 0).toFixed(2), REL_VERDE: [0, 0, 0], REL_VERDE_CLARO: [0, 0, 0], REL_CINZA: [0, 0, 0], REL_VERMELHO: [0, 0, 0], REL_MARGIN: 12, relatorioSecao: () => 70, relatorioTabelaEstilo: (r, e) => e,
  aporteXlTituloTabela() {}, aporteXlCabecalhoColunas() {}, aporteXlCorpo: (w, L, l) => L + l.length, aporteXlTotal() {}, APORTE_MONEY_FMT: 'x', XL_FONTE: 'A', APORTE_XL: {}, aporteXlCabecalho: () => 5, console };
vm.createContext(ctx); vm.runInContext(codigo + '\nthis.orcExtraPdf=orcExtraPdf; this.orcBpPdf=orcBpPdf; this.orcBpExcelAba=orcBpExcelAba; this.orcExtraExcelAbas=orcExtraExcelAbas;', ctx);
const linhas = []; for (let m = 1; m <= 12; m++) { linhas.push({ type: 'despesa', category: 'Viáticos', month: m, amount: 50 }, { type: 'despesa', category: 'Folha', month: m, amount: 9000 }, { type: 'receita', category: 'Comissões', month: m, amount: 20000 }); }
const a = { ano: 2026 };
a.extra = orcamentoExtra({ ano: 2026, linhas, bp: { vendas_previstas: 1e6, meta_pct: 8, vendas_realizadas: 500000 }, subs: [{ category: 'Folha', sub: 'X', month: 1, amount: 1 }], rotulos: {}, actuals: { despesas: [{ month: 1, category: 'Folha', total: 9500 }, { month: 1, category: 'Viáticos', total: 100 }], receitas: [{ month: 1, category: 'Comissões', total: 1 }], viaticos: { comprovado: 100, reembolsado: 0, repassado: 0, por_categoria: [{ month: 1, categoria: 'hospedagem', total: 100 }], aguardando_comprovacao: { solicitacoes: 1, valor_liberado: 5 } } }, prev: { ok: true, despesa: { Folha: 90000 }, receita: {} }, hoje: new Date(2026, 5, 1) });
const secao = t => 40;
ctx.orcExtraPdf(doc, a, secao, () => {}, true); const n1 = tabelas;
ctx.orcExtraPdf(doc, a, secao, () => {}, false);
assert(n1 >= 5, 'tabelas completo: ' + n1); assert(tabelas - n1 >= 1);
a.extra = orcamentoExtra({ ano: 2027, linhas, bp: null, hoje: new Date(2026, 5, 1) }); ctx.orcExtraPdf(doc, a, secao, () => {}, true);
let abas=0; const wb={addWorksheet(){abas++;return ws;}};
a.extra = orcamentoExtra({ ano: 2026, linhas, bp: { vendas_previstas: 1e6, meta_pct: 8 }, actuals: { despesas: [{ month: 1, category: 'Folha', total: 9500 }], receitas: [] }, prev: { ok: true, despesa: { Folha: 90000 }, receita: {} }, hoje: new Date(2026, 5, 1) });
ctx.orcExtraExcelAbas(wb, a, "sub", 1, true); assert.strictEqual(abas, 3);
a.extra = orcamentoExtra({ ano: 2026, linhas, bp: { vendas_previstas: 1e6, meta_pct: 8 }, actuals: null, hoje: new Date(2026, 5, 1) });
ctx.orcBpPdf(doc, a, () => {}, 49); const n2 = tabelas;
ctx.orcBpExcelAba(wb, a, 'sub', 1); assert.strictEqual(abas, 4);
console.log('OK', n1, abas);
