// Propósito: gera de verdade (com ExcelJS) as abas do Orçamento (BP, previsto x realizado, ano anterior) e relê o arquivo para conferir conteúdo, ordem das abas e erros.
// Entradas: public/app.js, public/orcamento-extra.js; precisa de exceljs (npm i exceljs numa pasta temporária; passe a pasta em EXCELJS_DIR). Saídas: resumo no console e .xlsx em EXCELJS_OUT.
// Como executar: EXCELJS_DIR=<pasta com node_modules> EXCELJS_OUT=<arquivo.xlsx> node scripts/2026-12-16_testa_orcamento_excel_real.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const ExcelJS = require(path.join(process.env.EXCELJS_DIR, 'node_modules', 'exceljs'));
const { orcamentoExtra } = require('../public/orcamento-extra');
const src = fs.readFileSync('public/app.js', 'utf8').replace(/\r\n/g, '\n');
const pega = (ini, fim) => { const i = src.indexOf(ini), j = src.indexOf(fim, i); if (i < 0 || j < i) throw new Error(ini); return src.slice(i, j); };
const codigo = [pega('const MESES =', '\n'), pega('const APORTE_MONEY_FMT', '\n'), pega('const APORTE_XL = {', 'function aporteXlCabecalho('), pega('function aporteXlCabecalho(', 'function aporteXlCorpo(') ,
  pega('function aporteXlCorpo(', 'function aporteXlTotal('), pega('function aporteXlTotal(', '\n}\n') + '\n}\n', pega('function orcNotaXl', 'async function exportOrcamentoExcel')].join('\n');
const ctx = { COMPANY_INFO: { legal_name: 'ProAgro' }, COMPANY_LEGAL_NAME: 'ProAgro', brl: v => 'R$ ' + (Number(v) || 0).toFixed(2), console };
vm.createContext(ctx); vm.runInContext(codigo + '\nthis.aba=orcBpExcelAba; this.abas=orcExtraExcelAbas;', ctx);
(async () => {
  const linhas = []; ['Folha', 'RH / Benefícios', 'Viáticos', 'Aluguel'].forEach((c, k) => { for (let m = 1; m <= 12; m++) linhas.push({ type: 'despesa', category: c, month: m, amount: (k + 1) * 100000 }); });
  const a = { ano: 2027 };
  a.extra = orcamentoExtra({ ano: 2027, linhas, bp: { vendas_previstas: 159000000, meta_pct: 8 }, subs: [{ category: 'Viáticos', sub: 'Hospedagem', month: 1, amount: 50000 }], rotulos: { hospedagem: 'Hospedagem' }, actuals: { despesas: [{ month: 1, category: 'Viáticos', total: 70000 }, { month: 2, category: 'Viáticos', total: 80000 }], receitas: [], viaticos: { comprovado: 140000, reembolsado: 10000, repassado: 0, por_categoria: [{ month: 1, categoria: 'hospedagem', total: 40000 }, { month: 2, categoria: 'alimentacao', total: 30000 }], aguardando_comprovacao: { solicitacoes: 3, valor_liberado: 9000 } } }, prev: { ok: true, despesa: { Folha: 900000 }, receita: {} }, hoje: new Date(2027, 2, 16) });
  const wb = new ExcelJS.Workbook();
  ctx.aba(wb, a, 'sub', null); ctx.abas(wb, a, "sub", null, true);
  const out = process.env.EXCELJS_OUT || 'orc_teste.xlsx'; await wb.xlsx.writeFile(out);
  const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.readFile(out);
  wb2.eachSheet(ws => console.log('ABA', ws.id, ws.name, 'linhas', ws.rowCount));
  const wv = wb2.getWorksheet('Viáticos'); if (!wv) throw new Error('sem aba Viáticos'); wv.eachRow((r, n) => { if (n > 6 && n < 40) console.log('V', n, r.values.slice(1, 8).join(' | ').slice(0, 150)); });
const ws = wb2.getWorksheet('Despesas x BP');
  for (let r = 7; r <= 16; r++) console.log(r, ws.getRow(r).values.slice(1).map(v => v && v.richText ? '[rt]' : v).join(' | ').slice(0, 160));
})().catch(e => { console.error('ERRO', e); process.exit(1); });
