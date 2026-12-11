// Propósito: testa em Node as funções puras da análise "Solicitado × gasto" de public/app.js (extraídas do próprio arquivo).
// Entradas: public/app.js. Saídas: "OK" no console ou erro de asserção. Como executar: node scripts/2026-12-11_testa_solicitado_gasto.js
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync('public/app.js', 'utf8').replace(/\r\n/g, '\n');
const a = src.indexOf('const SG_DIMS'), b = src.indexOf('async function buildViaticosFechamento');
const dep = "const vlr = x => Number(x) || 0; const DESP_CAT_LABEL = { alimentacao: 'Alimentação', hospedagem: 'Hospedagem', combustivel: 'Combustível', veiculo: 'Veículo Próprio', outro: 'Outro' };\n"
  + "function viaTotalSolicitado(s) { if (s && Number(s.valor_solicitado) > 0) return Number(s.valor_solicitado); return 0; }\n";
const f = new Function(dep + src.slice(a, b) + '; return { viaticosSolGasto, viaticosSolGastoAgrupar };')();
const sols = [
  { id: 1, familia_raiz_id: 1, ordem_trabalho: '100', colaborador_name: 'Ana', data_inicio: '2026-10-05', status: 'comprovado', valor_solicitado: 500, previsao_por_categoria: { hospedagem: 300, alimentacao: 200 } },
  { id: 2, familia_raiz_id: 1, ordem_trabalho: '100 - Compl', colaborador_name: 'Ana', data_inicio: '2026-10-07', status: 'comprovado', valor_solicitado: 100, previsao_por_categoria: { combustivel: 100 } },
  { id: 3, familia_raiz_id: 3, ordem_trabalho: '101', colaborador_name: 'Beto', data_inicio: '2026-11-02', status: 'liberado', valor_solicitado: 250, previsao_por_categoria: null },
  { id: 4, familia_raiz_id: 4, ordem_trabalho: '102', colaborador_name: 'Beto', data_inicio: '2026-11-09', status: 'cancelada', valor_solicitado: 999, previsao_por_categoria: { hospedagem: 999 } }
];
const itens = [
  { solId: 1, catKey: 'hospedagem', valor: 350 }, { solId: 1, catKey: 'alimentacao', valor: 150 }, { solId: 1, catKey: 'combustivel', valor: 80 },
  { solId: 1, catKey: 'veiculo', valor: 20 }, { solId: 3, catKey: 'alimentacao', valor: 60 }
];
const r = f.viaticosSolGasto(sols, itens);
assert.strictEqual(r.total.solicitado, 850);          // 500 + 100 + 250 (cancelada fora)
assert.strictEqual(r.total.gasto, 660);
assert.strictEqual(r.total.dif, 190);
const cat = Object.fromEntries(r.por.categoria.map(l => [l.rotulo, l]));
assert.strictEqual(cat['Hospedagem'].dif, -50);       // gastou 350 de 300
assert.strictEqual(cat['Veículo Próprio'].uso, null); // gasto sem previsão
assert.strictEqual(cat['Sem detalhamento'].solicitado, 250);
assert.strictEqual(r.por.ot.length, 2);               // família 1 (OT 100 + complementar) e OT 101
const ot100 = r.por.ot.find(l => l.rotulo.startsWith('OT 100'));
assert.strictEqual(ot100.solicitado, 600); assert.strictEqual(ot100.gasto, 600);
assert.deepStrictEqual(r.por.mes.map(l => l.rotulo), ['10/2026', '11/2026']);
assert.strictEqual(r.por.colaborador.find(l => l.rotulo === 'Ana').filhos.length, 4);
console.log('OK');
