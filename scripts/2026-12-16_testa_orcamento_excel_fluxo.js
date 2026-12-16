// Propósito: teste de ponta a ponta da exportação Excel do Orçamento (exportOrcamentoExcel real + ExcelJS real): confere a ordem das abas e que o BP vem primeiro, no Resumo e no Completo.
// Entradas: public/app.js, public/orcamento-extra.js, exceljs (EXCELJS_DIR = pasta com node_modules). Saídas: lista de abas; erro se algo faltar. Como executar: EXCELJS_DIR=<pasta> node scripts/2026-12-16_testa_orcamento_excel_fluxo.js
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const ExcelJS = require(path.join(process.env.EXCELJS_DIR, 'node_modules', 'exceljs'));
const { orcamentoExtra } = require('../public/orcamento-extra');
const src = fs.readFileSync('public/app.js', 'utf8').replace(/\r\n/g, '\n');
const pega = (ini, fim) => { const i = src.indexOf(ini), j = src.indexOf(fim, i + 5); if (i < 0 || j < i) throw new Error(ini); return src.slice(i, j); };
const codigo = [pega('const MESES =', '\n'), pega('const APORTE_MONEY_FMT', '\n'), pega('const APORTE_XL = {', 'function aporteXlCabecalho('), pega('function aporteXlCabecalho(', 'function aporteXlCorpo('),
  pega('function aporteXlCorpo(', 'function aporteXlTotal('), pega('function aporteXlTotal(', '\n}\n') + '\n}\n', pega('function orcamentoAnalise(', '// Percentual com uma casa'), pega('function orcNotaXl', 'function exportOrcamentoExcelSimples')].join('\n');
let baixado = null;
const ctx = { ExcelJS, Buffer, COMPANY_INFO: {}, COMPANY_LEGAL_NAME: 'ProAgro', LOGO_PROAGRO_PNG: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', USER: { name: 'T' }, brl: v => String(v), todayISO: () => '2026-12-16', toast: m => console.log('toast:', m), console, Blob: class { constructor(p) { this.p = p; } },
  aporteBaixarPlanilha: (b, nome) => { baixado = nome; }, window: { ExcelJS }, orcPct: v => v };

vm.createContext(ctx); vm.runInContext(codigo + '\nthis.exp=exportOrcamentoExcel; this.analise=orcamentoAnalise;', ctx);
const rows = []; ['Folha', 'Viáticos', 'Aluguel'].forEach((c, k) => { for (let m = 1; m <= 12; m++) rows.push({ type: 'despesa', category: c, month: m, amount: (k + 1) * 100000, cost_center: '' }); }); for (let m = 1; m <= 12; m++) rows.push({ type: 'receita', category: 'Comissões', month: m, amount: 2e6, cost_center: '' });
(async () => {
  for (const completo of [false, true]) {
    const a = ctx.analise(2027, rows);
    a.extra = orcamentoExtra({ ano: 2027, linhas: rows, bp: { vendas_previstas: 159e6, meta_pct: 8 }, actuals: null, prev: { ok: true, despesa: {}, receita: {} }, subs: [], rotulos: {}, hoje: new Date(2026, 11, 16) });
    a.alertas = a.alertas.concat(a.extra.alertas);
    let nomes = []; const orig = ExcelJS.Workbook.prototype.addWorksheet; ExcelJS.Workbook.prototype.addWorksheet = function (n, o) { nomes.push(n); return orig.call(this, n, o); };
    await ctx.exp(a, completo); ExcelJS.Workbook.prototype.addWorksheet = orig;
    console.log(completo ? 'COMPLETO' : 'RESUMO', baixado, '->', nomes.join(' | '));
    assert.strictEqual(nomes[0], 'Despesas x BP'); assert(nomes.includes('Viáticos'));
  }
})().catch(e => { console.error('ERRO', e); process.exit(1); });
