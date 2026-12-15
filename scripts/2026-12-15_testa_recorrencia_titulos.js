// Propósito: testa src/recorrencia-titulos.js (vencimentos mensais de títulos recorrentes).
// Entradas: nenhuma. Saídas: "OK" no console ou erro. Como executar: node scripts/2026-12-15_testa_recorrencia_titulos.js (raiz do repo)
const assert = require('assert');
const { gerarVencimentos } = require('../src/recorrencia-titulos');
const v = (p, n, a) => gerarVencimentos(p, n, a).map(x => x.vencimento);
// 12 meses mantendo o dia 5
assert.deepStrictEqual(v('2027-01-05', 12, 'manter').slice(0, 3), ['2027-01-05', '2027-02-05', '2027-03-05']);
assert.strictEqual(v('2027-01-05', 12, 'manter')[11], '2027-12-05');
// dia 31 vira o último dia do mês curto e volta a 31 depois
assert.deepStrictEqual(v('2027-01-31', 4, 'manter'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
assert.strictEqual(v('2028-01-31', 2, 'manter')[1], '2028-02-29');   // bissexto
// virada de ano
assert.deepStrictEqual(v('2026-11-10', 3, 'manter'), ['2026-11-10', '2026-12-10', '2027-01-10']);
// fim de semana: 05/06/2027 é sábado → anterior = sexta 04/06; próximo = segunda 07/06
assert.strictEqual(v('2027-06-05', 1, 'anterior')[0], '2027-06-04');
assert.strictEqual(v('2027-06-05', 1, 'proximo')[0], '2027-06-07');
assert.strictEqual(v('2027-06-05', 1, 'manter')[0], '2027-06-05');
// feriado: 25/12/2027 é sábado (e Natal) → anterior 24/12 (sexta), próximo 27/12 (segunda)
assert.strictEqual(v('2027-12-25', 1, 'anterior')[0], '2027-12-24');
assert.strictEqual(v('2027-12-25', 1, 'proximo')[0], '2027-12-27');
// feriado em dia de semana: 01/01/2027 (sexta) → próximo = segunda 04/01
assert.strictEqual(v('2027-01-01', 1, 'proximo')[0], '2027-01-04');
// rótulos
assert.strictEqual(gerarVencimentos('2027-01-05', 2)[1].rotulo, 'fev/2027');
// limites
assert.throws(() => gerarVencimentos('2027-01-05', 0)); assert.throws(() => gerarVencimentos('2027-01-05', 37));
console.log('OK');
