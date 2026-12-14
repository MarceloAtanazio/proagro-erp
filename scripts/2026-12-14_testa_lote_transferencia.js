// Propósito: testa em Node o lote Santander com títulos por transferência (dados bancários), com dados fictícios.
// Entradas: src/lote-santander.js, src/bancos.js. Saídas: "OK" ou erro de asserção. Como executar: node scripts/2026-12-14_testa_lote_transferencia.js
const assert = require('assert'), lote = require('../src/lote-santander');
const base = { status: 'pendente', due_date: '2099-01-10', amount: 1500.5, description: 'Serviço', supplier_name: 'Fornecedor Teste Ltda', supplier_doc: '54.443.394/0001-81', payment_method: 'transferencia' };
const out = lote.montarLote([
  { ...base, id: 1, supplier_banco_numero: '237', supplier_agencia: '1234-5', supplier_conta: '98765-4', supplier_conta_tipo: 'corrente' },
  { ...base, id: 2, supplier_banco_numero: '' },
  { ...base, id: 3, supplier_banco_numero: '999', supplier_agencia: '1', supplier_conta: '2' },
  { ...base, id: 4, supplier_banco_numero: '999', supplier_banco_ispb: '12345678', supplier_agencia: '1', supplier_conta: '2', supplier_conta_tipo: 'poupanca' }
], { hoje: '2026-12-14' });
assert.strictEqual(out.transf.qtd, 2); assert.deepStrictEqual(out.transf.ids, [1, 4]); assert.strictEqual(out.pix.qtd, 0);
assert.strictEqual(out.problemas.length, 2);
assert(/sem dados bancários/.test(out.problemas.find(p => p.id === 2).motivo)); assert(/sem ISPB/.test(out.problemas.find(p => p.id === 3).motivo));
const l = out.transf.csv.split('\r\n')[1].split(';');
assert.strictEqual(l[0], 'Dados bancários'); assert.strictEqual(l[2], ''); assert.strictEqual(l[3], '60746948'); assert.strictEqual(l[4], '237'); assert.strictEqual(l[5], '1234-5'); assert.strictEqual(l[6], '98765-4'); assert.strictEqual(l[7], 'Conta corrente');
assert.strictEqual(l[11], '1500.50');
console.log('OK');
