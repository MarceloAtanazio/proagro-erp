// Propósito: testa rhFlashPlanilha (planilha de pedido do Flash) extraindo a função de public/app.js e relendo o .xlsx gerado com o ExcelJS.
// Entradas: EXCELJS_DIR (pasta com node_modules/exceljs). Saída: "OK". Execução: EXCELJS_DIR=<pasta> node scripts/2026-12-23_testa_beneficios_flash.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const ExcelJS = require(path.join(process.env.EXCELJS_DIR, 'node_modules/exceljs'));
const src = fs.readFileSync('public/app.js', 'utf8').replace(/\r\n/g, '\n');
const fatia = (i, f) => { const a = src.indexOf(i), b = src.indexOf(f, a); assert(a > 0 && b > a, i); return src.slice(a, b); };
const ctx = { ExcelJS, rhTxt: v => (v == null || v === '' ? '—' : String(v)) };
const codigo = fatia('function rhSoDigitos', '\nconst docPIS') + fatia('function rhFlashPlanilha', '\nasync function rhPagamentoMesFlash');
new Function('ctx', `with(ctx){ ${codigo}; ctx.f = rhFlashPlanilha; }`)(ctx);
const r = { linhas: [
  { nome: 'Ana Teste', cpf: '12345678909', vr_total: 660, vt_total: 452.8 },
  { nome: 'Beto Teste', cpf: null, vr_total: 825.5, vt_total: 0 },
  { nome: 'Caio Teste', cpf: '98765432100', vr_total: 0, vt_total: 0 },
  { nome: 'Dani Teste', cpf: '11122233344', vr_total: 0, vt_total: 100 }] };
const out = ctx.f(r, '12345678000190');
assert.deepStrictEqual(out.semCpf, ['Beto Teste']); assert.deepStrictEqual(out.ignorados, ['Caio Teste']); assert.strictEqual(out.linhas, 3);
(async () => {
  const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(await out.wb.xlsx.writeBuffer()); const ws = wb2.worksheets[0];
  assert.deepStrictEqual(ws.getRow(1).values.slice(1, 7), ['CNPJ', 'NOME COMPLETO', 'CPF', 'ALIMENTACAO E REFEICAO (R$)', 'VALE TRANSPORTE (R$)', 'REFEICAO (R$)']);
  assert.deepStrictEqual(ws.getRow(2).values.slice(1, 7), ['12.345.678/0001-90', 'Ana Teste', '123.456.789-09', 'R$660.00', 'R$452.80', 'R$0.00']);
  assert.deepStrictEqual(ws.getRow(3).values.slice(1, 7), ['12.345.678/0001-90', 'Beto Teste', '', 'R$825.50', 'R$0.00', 'R$0.00']);
  assert.strictEqual(ws.getRow(4).getCell(2).value, 'Dani Teste'); assert.strictEqual(ws.rowCount, 4);
  console.log('OK');
})().catch(e => { console.error(e); process.exit(1); });
