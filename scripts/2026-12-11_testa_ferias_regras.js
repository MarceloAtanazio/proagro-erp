// Propósito: testar as regras puras de férias (src/ferias-regras.js): saldo/status, validação da programação, conferência do comprovante do Flash, custo, conflito de cobertura e painel.
// Entradas: nenhuma (dados de exemplo no próprio arquivo, com datas do comprovante de teste, CPF e nome fictícios). Saídas: imprime "OK" ou a asserção que falhou.
// Como executar: node scripts/2026-12-11_testa_ferias_regras.js
const assert = require('assert');
const R = require('../src/ferias-regras.js');
const hoje = '2026-12-11';
// feriados
assert(R.ehFeriado('2027-04-21') && R.ehFeriado('2027-03-26') /* sexta santa 2027 */ && !R.ehFeriado('2027-03-22'));
// 2027-03-22 é segunda; início vedado = nos 2 dias antes de feriado/domingo => sexta e sábado. segunda não é vedada
assert.strictEqual(R.inicioVedado('2027-03-22'), false);
assert.strictEqual(R.inicioVedado('2027-03-26'), true);   // sexta: sábado 27 não é repouso (só domingo), domingo 28 sim (+2)
assert.strictEqual(R.inicioVedado('2027-03-25'), true);   // quinta: +1 = sexta santa
// caso real
const periodo = { id: 1, vinculo_id: 1, colaborador_id: 10, periodo_inicio: '2026-03-09', periodo_fim: '2027-03-08', limite_gozo: '2028-03-08', dias_direito: 30 };
const vinculo = { id: 1, colaborador_id: 10, colaborador_nome: 'Fulano', admissao: '2026-03-09', salario: 30000, periculosidade_pct: 0, gestor_id: null, departamento: 'Diretoria' };
const dados = { nome: 'Fulano', cpf: '529.982.247-25', admissao: '2026-03-09', inicio: '2027-03-22', fim: '2027-04-10', dias: 20, aquisitivoInicio: '2026-03-09', aquisitivoFim: '2027-03-08', abono: true, adiantamento13: true, geradoEm: '2026-12-11' };
let c = R.conferirComprovante(dados, [{ vinculo, periodos: [periodo], gozos: [] }], hoje);
assert.deepStrictEqual(c.erros, [], JSON.stringify(c.erros));
assert.strictEqual(c.acao_sugerida, 'criar'); assert.strictEqual(c.dias, 20); assert.strictEqual(c.abono_dias_sugerido, 10);
assert.strictEqual(c.custo.ferias, 20000); assert.strictEqual(c.custo.abono, 10000); assert.strictEqual(c.custo.terco, 10000); assert.strictEqual(c.custo.adiantamento_13, 15000); assert.strictEqual(c.custo.total_com_13, 55000);
assert(!c.avisos.some(a => /30 dias/.test(a.texto)));   // 11/12 -> 22/03 : bem mais de 30 dias
// CPF sem colaborador
assert(R.conferirComprovante(dados, [], hoje).erros.length === 1);
// período inexistente
assert(R.conferirComprovante({ ...dados, aquisitivoInicio: '2020-01-01', inicio: '2020-06-01' }, [{ vinculo, periodos: [periodo], gozos: [] }], hoje).erros.length === 1);
// já existe a mesma programação do flash => ignorar
const g1 = { id: 5, periodo_id: 1, inicio: '2027-03-22', fim: '2027-04-10', dias: 20, abono_dias: 10, adiantamento_13: true, origem: 'flash', comprovante_em: '2026-12-11' };
c = R.conferirComprovante(dados, [{ vinculo, periodos: [periodo], gozos: [g1] }], hoje);
assert.strictEqual(c.acao_sugerida, 'ignorar'); assert.deepStrictEqual(c.erros, []);
// reemissão com data diferente => decidir; sem erro de sobreposição
c = R.conferirComprovante({ ...dados, inicio: '2027-04-05', fim: '2027-04-24', geradoEm: '2026-12-20' }, [{ vinculo, periodos: [periodo], gozos: [g1] }], hoje);
assert.strictEqual(c.acao_sugerida, 'decidir'); assert.deepStrictEqual(c.erros, [], JSON.stringify(c.erros)); assert.strictEqual(c.existentes.length, 1);
// validação: parcela < 5 dias, antes de completar o período, saldo estourado
let a = R.avaliarProgramacao({ periodo, vinculo, inicio: '2027-03-22', fim: '2027-03-24', abonoDias: 0, gozosVinculo: [], hoje }); assert(a.erros.some(e => /5 dias/.test(e)));
a = R.avaliarProgramacao({ periodo, vinculo, inicio: '2027-03-01', fim: '2027-03-20', abonoDias: 0, gozosVinculo: [], hoje }); assert(a.erros.some(e => /aquisitivo/.test(e)));
a = R.avaliarProgramacao({ periodo, vinculo, inicio: '2027-03-22', fim: '2027-04-20', abonoDias: 5, gozosVinculo: [], hoje }); assert(a.erros.some(e => /saldo/.test(e)));
a = R.avaliarProgramacao({ periodo, vinculo, inicio: '2027-03-22', fim: '2027-04-10', abonoDias: 11, gozosVinculo: [], hoje }); assert(a.erros.some(e => /1\/3/.test(e)));
// resumo / status
const rs = (p, g) => R.resumoPeriodo(p, g, hoje);
assert.strictEqual(rs(periodo, []).status, 'em_aquisicao');
const pOk = { ...periodo, periodo_inicio: '2025-03-09', periodo_fim: '2026-03-08', limite_gozo: '2027-09-08' };
assert.strictEqual(rs(pOk, []).status, 'em_dia');
assert.strictEqual(rs({ ...pOk, limite_gozo: '2027-01-15' }, []).status, 'a_vencer');
assert.strictEqual(rs({ ...pOk, limite_gozo: '2026-12-01' }, []).status, 'vencido');
let r = rs(pOk, [{ id: 1, inicio: '2027-01-10', fim: '2027-01-29', dias: 20, abono_dias: 10 }]);
assert.strictEqual(r.status, 'programado'); assert.strictEqual(r.saldo, 0); assert.strictEqual(r.dias_programados, 20);
r = rs(pOk, [{ id: 1, inicio: '2026-06-01', fim: '2026-06-20', dias: 20, abono_dias: 10 }]); assert.strictEqual(r.status, 'quitado');
r = rs(pOk, [{ id: 1, inicio: '2027-01-10', fim: '2027-01-29', dias: 20, abono_dias: 10, cancelado_em: '2026-12-01' }]); assert.strictEqual(r.saldo, 30); // cancelada não conta
// legado: abono_pecuniario antigo
r = rs(pOk, [{ id: 1, inicio: '2026-05-01', fim: '2026-05-10', dias: 10, abono_pecuniario: true }]); assert.strictEqual(r.dias_abono, 10); assert.strictEqual(r.saldo, 20);
// conflito de cobertura
const cf = R.conflitosDeCobertura([
  { equipe: 'g1', equipeNome: 'Equipe X', colaborador_id: 1, nome: 'A', inicio: '2027-01-10', fim: '2027-01-30' },
  { equipe: 'g1', equipeNome: 'Equipe X', colaborador_id: 2, nome: 'B', inicio: '2027-01-20', fim: '2027-02-10' },
  { equipe: 'g2', equipeNome: 'Equipe Y', colaborador_id: 3, nome: 'C', inicio: '2027-01-20', fim: '2027-02-10' }], hoje);
assert.strictEqual(cf.length, 1); assert.strictEqual(cf[0].inicio, '2027-01-20'); assert.strictEqual(cf[0].fim, '2027-01-30'); assert.strictEqual(cf[0].pessoas.length, 2);
// painel
const p = R.montarPainel({ hoje, vinculos: [vinculo], periodos: [periodo], gozos: [{ ...g1, periodo_id: 1 }], verCusto: true, nomeGestor: {} });
assert.strictEqual(p.pessoas.length, 1); assert.strictEqual(p.agenda.length, 1); assert.strictEqual(p.kpis.programadas_90d, 0); assert(p.agenda[0].custo.total_com_13 === 55000);
const p2 = R.montarPainel({ hoje, vinculos: [vinculo], periodos: [periodo], gozos: [{ ...g1, periodo_id: 1 }], verCusto: false, nomeGestor: {} });
assert.strictEqual(p2.agenda[0].custo, null); assert.strictEqual(p2.kpis.custo_programado_90d, null);
console.log('OK');
