// Propósito: testa o cálculo mensal de benefícios por dia (src/beneficios-mensal.js) com dados fictícios.
// Entradas: src/beneficios-mensal.js. Saídas: "OK" ou erro de asserção. Como executar: node scripts/2026-12-14_testa_beneficios_mensal.js
const r2 = x => Math.round(x * 100) / 100;
const assert = require('assert'), B = require('../src/beneficios-mensal');
// Novembro/2026: 21 dias de semana; feriados em dia de semana: 02/11 (seg, Finados) e 20/11 (sex, Consciência Negra) -> 19 úteis (bate com R$ 190 a R$ 10/dia pagos em nov/2026)
let c = B.calendarioMes('2026-11'); assert.strictEqual(c.uteis.length, 19); assert.deepStrictEqual(c.feriados.map(f => f.data), ['2026-11-02', '2026-11-20']);
// Janeiro/2027: 01/01 é sexta (feriado); 21 dias de semana - 1 = 20
c = B.calendarioMes('2027-01'); assert.strictEqual(c.uteis.length, 20);
const base = { id: 1, colaborador_id: 1, colaborador_nome: 'Fulano', admissao: '2025-01-10', vr_dia: 33, home_office_dia: 10 };
const cal = B.calendarioMes('2026-11');
let r = B.calcularColaborador({ ...base, modelo_trabalho: 'home_office' }, cal, []);
assert.deepStrictEqual([r.dias_uteis, r.vr_total, r.dias_ho, r.ho_total, r.total], [19, 627, 19, 190, 817]); assert.strictEqual(r.avisos.length, 0);
r = B.calcularColaborador({ ...base, modelo_trabalho: 'presencial' }, cal, []);
assert.strictEqual(r.dias_ho, 0); assert.strictEqual(r.total, 627); assert(/modelo de trabalho é presencial/.test(r.avisos[0]));
// externo = home office; regime de confiança não recebe o auxílio
r = B.calcularColaborador({ ...base, modelo_trabalho: 'externo' }, cal, []); assert.deepStrictEqual([r.dias_ho, r.ho_total, r.avisos.length], [19, 190, 0]);
r = B.calcularColaborador({ ...base, modelo_trabalho: 'externo', regime: 'confianca' }, cal, []); assert.deepStrictEqual([r.dias_ho, r.ho_total, r.total], [0, 0, 627]); assert(/confiança/.test(r.avisos[0]));
r = B.calcularColaborador({ ...base, modelo_trabalho: 'home_office', regime: 'confianca', home_office_dia: null }, cal, []); assert.strictEqual(r.avisos.length, 0);
// híbrido seg/qua/sex em nov/2026: segundas 9,16,23,30 (02 é feriado) = 4; quartas 4,11,18,25 = 4; sextas 6,13,27 (20 é feriado) = 3 -> 11
r = B.calcularColaborador({ ...base, modelo_trabalho: 'hibrido', home_office_dias: '1,3,5' }, cal, []);
assert.strictEqual(r.dias_ho, 11); assert.strictEqual(r.ho_total, 110); assert.strictEqual(r.dias_semana_ho, 'seg, qua, sex');
r = B.calcularColaborador({ ...base, modelo_trabalho: 'hibrido' }, cal, []); assert.strictEqual(r.dias_ho, 0); assert(/sem os dias/.test(r.avisos[0]));
// avisos: admissão no mês, desligamento, férias
r = B.calcularColaborador({ ...base, modelo_trabalho: 'home_office', admissao: '2026-11-10', desligamento: '2026-11-25' }, cal, [{ inicio: '2026-11-23', fim: '2026-11-30' }]);
assert.strictEqual(r.avisos.length, 3); assert(/Férias de 23\/11\/2026 a 30\/11\/2026 \(6 dias úteis/.test(r.avisos[2]));
const m = B.calcularMes('2026-11', [{ ...base, modelo_trabalho: 'home_office' }, { ...base, id: 2, colaborador_nome: 'Beltrana', modelo_trabalho: 'presencial', home_office_dia: null }], {});
assert.strictEqual(m.totais.vr, 1254); assert.strictEqual(m.totais.ho, 190); assert.strictEqual(m.totais.geral, 1444); assert.strictEqual(m.linhas[0].nome, 'Beltrana');
// catálogo: VR = alimentação por dia; HO = "Home-Office" por dia; inativo/mensal ignorados
const cat = B.valoresDoCatalogo([{ id: 5, nome: 'Auxílio Home-Office', categoria: 'bem_estar', periodicidade: 'dia', custo_empresa: 10, ativo: true }, { id: 1, nome: 'Flash Benefícios', categoria: 'alimentacao', periodicidade: 'dia', custo_empresa: 33, ativo: true },
  { id: 9, nome: 'Outro alimentação', categoria: 'alimentacao', periodicidade: 'mensal', custo_empresa: 500, ativo: true }, { id: 8, nome: 'Home Office antigo', categoria: 'bem_estar', periodicidade: 'dia', custo_empresa: 99, ativo: false }]);
assert.deepStrictEqual([cat.vr.valor, cat.ho.valor], [33, 10]);
let v2 = B.aplicarCatalogo({ ...base, vr_dia: 31, home_office_dia: null, modelo_trabalho: 'externo' }, cat); r = B.calcularColaborador(v2, cal, []);
assert.deepStrictEqual([r.vr_total, r.ho_total, r.divergente], [627, 190, true]); assert(/vínculo tinha R\$\s?31,00/.test(r.memoria));
assert.strictEqual(B.aplicarCatalogo({ ...base }, { vr: null, ho: null }).vr_dia, 33);
// dezembro/2026: 31 dias - 8 fins de semana = 23 - Natal (sex) = 22; Natal com nome
c = B.calendarioMes('2026-12'); assert.deepStrictEqual(c.conta, { dias_mes: 31, fim_semana: 8, dias_semana: 23, feriados: 1, uteis: 22 }); assert.strictEqual(c.feriados[0].nome, 'Natal');
// 2026: 01/05 é sexta e 07/09 é segunda; feriado em fim de semana vai para a lista própria (21/04/2029 é sábado)
c = B.calendarioMes('2029-04'); assert.strictEqual(c.feriadosFimSemana.length, 1); assert.strictEqual(c.feriados.length, 0);
// vale-transporte: só com opção 'sim'; presencial = todos os dias úteis; híbrido = dias fora do home office; remoto = nenhum; desconto = min(6% do salário, VT)
const vt = { ...base, vt_opcao: 'sim', vt_dia: 12, salario: 3000 };
r = B.calcularColaborador({ ...vt, modelo_trabalho: 'presencial' }, cal, []); assert.deepStrictEqual([r.dias_vt, r.vt_total, r.desconto_vt, r.total], [19, 228, 180, 627 + 228]);
r = B.calcularColaborador({ ...vt, modelo_trabalho: 'presencial', salario: 2000 }, cal, []); assert.strictEqual(r.desconto_vt, 120);
r = B.calcularColaborador({ ...vt, modelo_trabalho: 'presencial', salario: 1000 }, cal, []); assert.strictEqual(r.desconto_vt, 60);
r = B.calcularColaborador({ ...vt, modelo_trabalho: 'hibrido', home_office_dias: '1,3,5' }, cal, []); assert.deepStrictEqual([r.dias_vt, r.vt_total], [8, 96]);   // 19 úteis - 11 de home office
r = B.calcularColaborador({ ...vt, modelo_trabalho: 'externo' }, cal, []); assert.strictEqual(r.vt_total, 0); assert(r.avisos.some(a => /não tem dia presencial/.test(a)));
r = B.calcularColaborador({ ...base, vt_opcao: 'nao', vt_dia: 12, modelo_trabalho: 'presencial' }, cal, []); assert.strictEqual(r.vt_total, 0); assert(r.avisos.some(a => /não é "Deseja receber"/.test(a)));
r = B.calcularColaborador({ ...base, vt_opcao: 'sim', modelo_trabalho: 'presencial' }, cal, []); assert(r.avisos.some(a => /falta o valor por dia/.test(a)));
// quem vê só benefícios não pode receber o desconto (revelaria o salário): a regex da API tira o trecho da memória
r = B.calcularColaborador({ ...vt, modelo_trabalho: 'presencial' }, cal, []); assert(/desconto do colaborador/.test(r.memoria));
const semDesc = r.memoria.replace(/, desconto do colaborador [^(]*\(até 6% do salário\)/, ''); assert(!/desconto|180/.test(semDesc) && /VT: 19 dias presenciais/.test(semDesc));
// sobreaviso: dias não úteis marcados somam VR e HO (sem VT); dia útil marcado vira aviso
c = B.calendarioMes('2026-12'); assert.strictEqual(c.naoUteis.length, 9);   // 8 sáb/dom + Natal (sex)
assert.strictEqual(c.naoUteis.find(x => x.data === '2026-12-25').feriado, 'Natal');
const calD = B.calendarioMes('2026-12'), tec = { ...base, modelo_trabalho: 'externo', vt_opcao: 'sim', vt_dia: 12, salario: 3000 };
const semS = B.calcularColaborador(tec, calD, [], []), comS = B.calcularColaborador(tec, calD, [], ['2026-12-05', '2026-12-13', '2026-12-25']);
assert.strictEqual(comS.dias_sobreaviso, 3); assert.strictEqual(r2(comS.vr_total - semS.vr_total), 99); assert.strictEqual(r2(comS.ho_total - semS.ho_total), 30); assert.strictEqual(comS.vt_total, semS.vt_total);
const util = B.calcularColaborador(tec, calD, [], ['2026-12-07']); assert.strictEqual(util.dias_sobreaviso, 0); assert(util.avisos.some(a => /já é pago como dia útil/.test(a)));
assert.strictEqual(B.calcularMes('2026-12', [{ ...tec, id: 7 }], {}, { 7: ['2026-12-05'] }).totais.dias_sobreaviso, 1);
console.log('OK');
