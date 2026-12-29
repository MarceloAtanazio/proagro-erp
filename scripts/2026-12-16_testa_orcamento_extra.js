// Propósito: testa public/orcamento-extra.js (análises extras do orçamento: BP, previsto x realizado, ano anterior).
// Entradas: nenhuma. Saídas: "OK" ou erro. Como executar: node scripts/2026-12-16_testa_orcamento_extra.js (raiz do repo)
const assert = require('assert');
const { orcamentoExtra, mesesDecorridos, projecaoDoAno: projecao } = require('../public/orcamento-extra');
const projecaoDoAno = (...a) => { const { mediaMes, fechamento } = projecao(...a); return { mediaMes, fechamento }; };
const linhas = [];
for (let m = 1; m <= 12; m++) { linhas.push({ type: 'despesa', category: 'Aluguel', month: m, amount: 1000 }, { type: 'despesa', category: 'Folha', month: m, amount: 9000 }, { type: 'receita', category: 'Comissões', month: m, amount: 20000 }); }
// ano futuro: sem realizado
let x = orcamentoExtra({ ano: 2027, linhas, bp: { vendas_previstas: 1000000, meta_pct: 8 }, actuals: { despesas: [], receitas: [] }, hoje: new Date(2026, 11, 16) });
assert.strictEqual(x.nowM, 0); assert.strictEqual(x.exec, null);
assert.strictEqual(x.bp.orcado, 120000); assert.strictEqual(x.bp.teto, 80000); assert.strictEqual(x.bp.estado, 'late'); assert.ok(Math.abs(x.bp.pct - 12) < 1e-9);
assert.strictEqual(x.bp.folga, -40000); assert.strictEqual(x.bp.mensal[0].tetoMes, 80000 / 12); assert.strictEqual(x.bp.mensal[11].acumulada, 120000);
assert.strictEqual(x.bp.porCategoria[0].cat, 'Folha'); assert.ok(Math.abs(x.bp.porCategoria[0].pctBP - 10.8) < 1e-9);
assert.ok(x.alertas.some(a => /acima da meta/.test(a)));
// dentro da meta
x = orcamentoExtra({ ano: 2027, linhas, bp: { vendas_previstas: 2000000, meta_pct: 8 }, hoje: new Date(2026, 11, 16) });
assert.strictEqual(x.bp.estado, 'ok'); assert.strictEqual(x.bp.folga, 40000);
// sem BP
x = orcamentoExtra({ ano: 2027, linhas, bp: null }); assert.strictEqual(x.bp, null); assert.ok(x.alertas.some(a => /não informado/.test(a)));
// ano corrente: março decorrido
const actuals = { despesas: [{ month: 1, category: 'Aluguel', total: 1000 }, { month: 2, category: 'Aluguel', total: 1000 }, { month: 3, category: 'Folha', total: 12000 }, { month: 2, category: 'Extra', total: 500 }, { month: 4, category: 'Folha', total: 99999 }], receitas: [{ month: 1, category: 'Comissões', total: 15000 }] };
x = orcamentoExtra({ ano: 2027, linhas, bp: { vendas_previstas: 1000000, meta_pct: 8, vendas_realizadas: 300000 }, actuals, hoje: new Date(2027, 2, 10) });
assert.strictEqual(x.nowM, 3);
const e = x.exec; assert.strictEqual(e.ate, 3);
const folha = e.despesas.find(l => l.cat === 'Folha'); assert.strictEqual(folha.orc, 27000); assert.strictEqual(folha.real, 12000); assert.strictEqual(folha.situacao, 'Dentro do orçado');   // abril ignorado
const alu = e.despesas.find(l => l.cat === 'Aluguel'); assert.strictEqual(alu.real, 2000); assert.strictEqual(alu.orc, 3000);
assert.strictEqual(e.despesas.find(l => l.cat === 'Extra').situacao, 'Sem orçamento'); assert.strictEqual(e.semOrcamento.length, 1);
assert.strictEqual(e.totDespesa.real, 14500); assert.strictEqual(e.mensal.length, 3);
assert.strictEqual(e.projecao.mediaMes, 1250); assert.strictEqual(e.projecao.fechamento, 14500 + 1250 * 9);   // janeiro e fevereiro fechados; março, em curso, já passou da média
assert.ok(Math.abs(e.vendasReal.pctDespesa - 14500 / 300000 * 100) < 1e-9);
assert.strictEqual(e.receitas[0].situacao, 'Abaixo do orçado');   // 15000 de 60000: -75%
// situação acima / atenção
const y = orcamentoExtra({ ano: 2026, linhas: [{ type: 'despesa', category: 'A', month: 1, amount: 100 }, { type: 'despesa', category: 'B', month: 1, amount: 100 }], bp: null, actuals: { despesas: [{ month: 1, category: 'A', total: 105 }, { month: 1, category: 'B', total: 150 }], receitas: [] }, hoje: new Date(2026, 11, 1) });
assert.strictEqual(y.exec.despesas.find(l => l.cat === 'A').situacao, 'Atenção (±10%)'); assert.strictEqual(y.exec.despesas.find(l => l.cat === 'B').situacao, 'Acima do orçado');
// ano anterior
x = orcamentoExtra({ ano: 2027, linhas, bp: null, prev: { ok: true, despesa: { Aluguel: 10000, Folha: 100000 }, receita: {} } });
assert.strictEqual(x.anoAnterior.ano, 2026); assert.strictEqual(x.anoAnterior.despesas.anterior, 110000); assert.ok(Math.abs(x.anoAnterior.despesas.lista.find(l => l.cat === 'Folha').pct - 8) < 1e-9);
assert.strictEqual(mesesDecorridos(2025, new Date(2026, 5, 1)), 12);
// projeção do ano: média dos meses fechados, sem o mês em curso
const mes = (...v) => v.concat(Array(12 - v.length).fill(0)), dia = (a, m, d) => new Date(a, m - 1, d);
assert.deepStrictEqual(projecaoDoAno(mes(80), 2027, dia(2027, 1, 5)), { mediaMes: null, fechamento: null });                      // janeiro: nada fechado
assert.deepStrictEqual(projecaoDoAno(mes(), 2027, dia(2027, 6, 5)), { mediaMes: null, fechamento: null });                        // sem despesa
assert.deepStrictEqual(projecaoDoAno(mes(100), 2027, dia(2027, 2, 1)), { mediaMes: 100, fechamento: 1200 });                      // virada do mês
assert.deepStrictEqual(projecaoDoAno(mes(100, 100, 100, 30), 2027, dia(2027, 4, 9)), { mediaMes: 100, fechamento: 1200 });        // mês em curso pela metade não derruba
assert.deepStrictEqual(projecaoDoAno(mes(100, 100, 100, 150), 2027, dia(2027, 4, 29)), { mediaMes: 100, fechamento: 1250 });      // mês em curso já acima da média
assert.deepStrictEqual(projecaoDoAno(mes(0, 0, 100, 200, 50), 2027, dia(2027, 5, 2)), { mediaMes: 150, fechamento: 1500 });       // empresa começou em março
assert.deepStrictEqual(projecaoDoAno(mes(0, 0, 100, 0, 50), 2027, dia(2027, 5, 2)), { mediaMes: 50, fechamento: 500 });           // mês parado no meio conta como zero
assert.deepStrictEqual(projecaoDoAno(Array(12).fill(100), 2027, dia(2027, 12, 30)), { mediaMes: 100, fechamento: 1200 });         // dezembro
assert.deepStrictEqual(projecaoDoAno(mes(0, 0, 100, 200), 2026, dia(2027, 3, 1)), { mediaMes: 30, fechamento: 300 });             // ano passado: fecha no realizado
assert.deepStrictEqual(projecaoDoAno(mes(100), 2028, dia(2027, 3, 1)), { mediaMes: null, fechamento: null });                     // ano futuro
const usados = (...a) => { const p = projecao(...a); return [p.de, p.ate]; };   // quais meses entraram na média
assert.deepStrictEqual(usados(mes(80), 2027, dia(2027, 1, 5)), [0, 0]); assert.deepStrictEqual(usados(mes(0, 0, 100, 200, 50), 2027, dia(2027, 5, 2)), [2, 4]); assert.deepStrictEqual(usados(mes(0, 0, 100, 200), 2026, dia(2027, 3, 1)), [2, 12]);
const jan = orcamentoExtra({ ano: 2027, linhas, bp: { vendas_previstas: 1000000, meta_pct: 8 }, actuals: { despesas: [{ month: 1, category: 'Viáticos', total: 80 }], receitas: [] }, hoje: dia(2027, 1, 5) });
assert.strictEqual(jan.exec.projecao.fechamento, null); assert.strictEqual(jan.exec.projecao.difTeto, null); assert.strictEqual(jan.viaticos.fechamento, null); assert.strictEqual(jan.viaticos.pctProj, null);
assert.ok(!jan.alertas.some(t => /ritmo atual/.test(t)));
console.log('OK');
