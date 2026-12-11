'use strict';
/* RH > Férias — regras de negócio PURAS (sem banco, sem Express), usadas por api/index.js (via src/) e testadas em Node:
   scripts/2026-12-11_testa_ferias_regras.js.

   O ERP já tinha: período aquisitivo gerado sozinho (12 meses), prazo de gozo (concessivo) e o registro do gozo. Aqui entram: programação x gozo realizado, abono em dias dentro
   da própria programação, adiantamento do 13º, pagamento (a lei manda pagar até 2 dias antes do início, art. 145), prazos legais (aviso de 30 dias, art. 135; pedido de abono até 15 dias
   antes do fim do período aquisitivo, art. 143 §1º; início vedado nos 2 dias que antecedem feriado ou descanso semanal, art. 134 §3º; parcelamento, art. 134 §1º), custo estimado e
   conflito de cobertura (duas pessoas da mesma equipe de férias ao mesmo tempo).
   Datas sempre em ISO 'AAAA-MM-DD' (texto). Dinheiro em reais (número). */

const DIA = 86400000;
const d10 = v => (v instanceof Date ? v.toISOString() : String(v == null ? '' : v)).slice(0, 10);
const ms = i => { const [y, m, d] = d10(i).split('-').map(Number); return Date.UTC(y, m - 1, d); };
const iso = n => new Date(n).toISOString().slice(0, 10);
const soma = (i, n) => iso(ms(i) + n * DIA);
const dif = (a, b) => Math.round((ms(b) - ms(a)) / DIA);          // b - a, em dias
const dow = i => new Date(ms(i)).getUTCDay();                       // 0 = domingo
const r2 = v => Math.round(v * 100) / 100;
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const brData = i => { const [a, m, d] = d10(i).split('-'); return `${d}/${m}/${a}`; };
const brl = v => 'R$ ' + num(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const AVISO_VENCER_DIAS = 90;          // período que vence em até 90 dias entra em "a vencer"
const AVISO_COMPLETA_DIAS = 60;        // período aquisitivo que completa em até 60 dias: hora de planejar
const AVISO_PAGAMENTO_DIAS = 15;       // pagamento que vence em até 15 dias aparece como alerta

/* ---------------- feriados nacionais (para a regra do início vedado) ---------------- */
function pascoa(ano) {   // algoritmo de Meeus/Jones/Butcher
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}
const _cacheFeriados = {};
function feriadosNacionais(ano) {
  if (_cacheFeriados[ano]) return _cacheFeriados[ano];
  const fixos = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '12-25'];
  if (ano >= 2024) fixos.push('11-20');   // Consciência Negra, feriado nacional desde a Lei 14.759/2023
  const s = new Set(fixos.map(x => `${ano}-${x}`));
  s.add(soma(pascoa(ano), -2));            // Sexta-feira Santa
  return (_cacheFeriados[ano] = s);
}
const ehFeriado = i => feriadosNacionais(Number(d10(i).slice(0, 4))).has(d10(i));
const ehRepouso = i => dow(i) === 0 || ehFeriado(i);   // domingo (descanso semanal) ou feriado

// art. 134 §3º CLT: é vedado iniciar as férias nos 2 dias que antecedem feriado ou dia de repouso semanal
function inicioVedado(inicio) { return ehRepouso(soma(inicio, 1)) || ehRepouso(soma(inicio, 2)); }

/* ---------------- estado de cada parcela ---------------- */
const ehAbonoLegado = g => !!g.abono_pecuniario;                    // linha antiga: a "parcela" inteira foi convertida em dinheiro
const diasDescanso = g => (ehAbonoLegado(g) ? 0 : num(g.dias));
const diasAbonoDe = g => (ehAbonoLegado(g) ? num(g.dias) : 0) + num(g.abono_dias);
const ativo = g => !g.cancelado_em;
function estadoGozo(g, hoje) {
  if (g.cancelado_em) return g.substituido_por ? 'substituida' : 'cancelada';
  if (ehAbonoLegado(g)) return 'abono';
  if (d10(g.fim) < hoje) return 'realizada';
  if (d10(g.inicio) <= hoje) return 'em_gozo';
  return 'programada';
}

/* ---------------- saldo e situação do período aquisitivo ---------------- */
function resumoPeriodo(periodo, gozos, hoje) {
  const todos = gozos || [], ativos = todos.filter(ativo);
  const usados = ativos.reduce((s, g) => s + num(g.dias) + num(g.abono_dias), 0);
  const abono = ativos.reduce((s, g) => s + diasAbonoDe(g), 0);
  const est = g => estadoGozo(g, hoje);
  const realizados = ativos.filter(g => est(g) === 'realizada').reduce((s, g) => s + diasDescanso(g), 0);
  const emGozo = ativos.filter(g => est(g) === 'em_gozo').reduce((s, g) => s + diasDescanso(g), 0);
  const programados = ativos.filter(g => est(g) === 'programada').reduce((s, g) => s + diasDescanso(g), 0);
  const saldo = Math.max(0, num(periodo.dias_direito) - usados);
  const completo = d10(periodo.periodo_fim) <= hoje;
  const limite = d10(periodo.limite_gozo);
  let status;
  if (!completo) status = 'em_aquisicao';
  else if (saldo === 0) status = (emGozo + programados) > 0 ? 'programado' : 'quitado';
  else if (limite < hoje) status = 'vencido';
  else if (limite <= soma(hoje, AVISO_VENCER_DIAS)) status = 'a_vencer';
  else status = 'em_dia';
  // programação que começa depois do prazo de gozo = férias fora do período concessivo (a lei manda pagar em dobro)
  const foraPrazo = ativos.some(g => est(g) === 'programada' && !ehAbonoLegado(g) && d10(g.inicio) > limite);
  return { ...periodo, dias_usados: usados, dias_abono: abono, dias_realizados: realizados, dias_em_gozo: emGozo, dias_programados: programados,
    saldo, status, fora_prazo: foraPrazo, gozos: todos };
}

/* ---------------- custo estimado ---------------- */
// Bruto estimado: remuneração (salário + periculosidade) / 30 por dia, mais 1/3 constitucional sobre férias e abono; 13º adiantado = metade da remuneração.
// NÃO inclui INSS/IR, nem médias de horas extras/variáveis, nem encargos patronais — é para provisão e fluxo de caixa, não para a folha.
function custoDoGozo(g, v) {
  const salario = num(v && v.salario);
  if (!salario) return null;
  const base = salario * (1 + num(v.periculosidade_pct) / 100), diaria = base / 30;
  const ferias = diaria * diasDescanso(g), abono = diaria * diasAbonoDe(g), terco = (ferias + abono) / 3;
  const adiant13 = g.adiantamento_13 ? base / 2 : 0;
  return { base: r2(base), diaria: r2(diaria), ferias: r2(ferias), abono: r2(abono), terco: r2(terco), adiantamento_13: r2(adiant13),
    total: r2(ferias + abono + terco), total_com_13: r2(ferias + abono + terco + adiant13) };
}

/* ---------------- alertas de uma parcela já gravada ---------------- */
function alertasDoGozo(g, periodo, hoje, opcoes) {
  const out = [], est = estadoGozo(g, hoje);
  if (est !== 'programada' && est !== 'em_gozo') return out;
  const inicio = d10(g.inicio);
  if (est === 'programada') {
    const vence = soma(inicio, -2);   // art. 145: pagar até 2 dias antes do início
    if (!g.pago_em) {
      if (vence < hoje) out.push({ tipo: 'pagamento', nivel: 'late', texto: `Pagamento das férias atrasado: deveria ter sido feito até ${brData(vence)}.` });
      else if (vence <= soma(hoje, AVISO_PAGAMENTO_DIAS)) out.push({ tipo: 'pagamento', nivel: 'warn', texto: `Pagar as férias até ${brData(vence)} (2 dias antes do início).` });
    }
    if (!g.comprovante_anexo_id && !(opcoes && opcoes.ignoraComprovante)) out.push({ tipo: 'comprovante', nivel: 'info', texto: 'Sem o comprovante do Flash anexado.' });
    if (g.comprovante_em && dif(d10(g.comprovante_em), inicio) < 30) out.push({ tipo: 'aviso30', nivel: 'warn', texto: 'Férias comunicadas com menos de 30 dias de antecedência (art. 135 CLT).' });
    if (inicioVedado(inicio)) out.push({ tipo: 'inicio_vedado', nivel: 'warn', texto: 'O início cai nos 2 dias que antecedem feriado ou descanso semanal (art. 134 §3º CLT).' });
  }
  if (periodo && inicio > d10(periodo.limite_gozo)) out.push({ tipo: 'fora_prazo', nivel: 'late', texto: `Começa depois do prazo de gozo (${brData(periodo.limite_gozo)}): fora do período concessivo, a lei manda pagar em dobro.` });
  return out;
}

/* ---------------- validação de uma programação nova ---------------- */
// Devolve { erros, avisos }. Erro impede gravar; aviso só informa (a decisão é de quem está no RH).
function avaliarProgramacao({ periodo, vinculo, inicio, fim, abonoDias, comprovanteEm, gozosVinculo, ignorarIds, hoje }) {
  const erros = [], avisos = [];
  const ign = new Set((ignorarIds || []).map(Number));
  const outros = (gozosVinculo || []).filter(g => ativo(g) && !ign.has(Number(g.id)));
  const abonoN = Math.max(0, Math.floor(num(abonoDias)));
  if (!inicio || !fim) return { erros: ['Faltam as datas de início e fim.'], avisos };
  const dias = dif(inicio, fim) + 1;
  if (dias < 1) erros.push('O fim não pode ser antes do início.');
  else if (dias < 5) erros.push('A menor parcela permitida é de 5 dias corridos.');
  if (inicio <= d10(periodo.periodo_fim)) erros.push(`O período aquisitivo só termina em ${brData(periodo.periodo_fim)}: as férias só podem começar depois disso.`);
  if (vinculo && vinculo.desligamento && fim > d10(vinculo.desligamento)) erros.push('A pessoa já foi desligada: férias depois disso são indenizadas na rescisão.');

  const doPeriodo = outros.filter(g => Number(g.periodo_id) === Number(periodo.id));
  const usados = doPeriodo.reduce((s, g) => s + num(g.dias) + num(g.abono_dias), 0);
  const direito = num(periodo.dias_direito);
  if (usados + dias + abonoN > direito) erros.push(`O período tem ${Math.max(0, direito - usados)} dia(s) de saldo; a programação usa ${dias + abonoN} (${dias} de descanso${abonoN ? ` + ${abonoN} de abono` : ''}).`);
  const tetoAbono = Math.floor(direito / 3), jaAbono = doPeriodo.reduce((s, g) => s + diasAbonoDe(g), 0);
  if (abonoN && jaAbono + abonoN > tetoAbono) erros.push(`O abono pecuniário não pode passar de 1/3 do período (${tetoAbono} dias).`);
  const parcelas = doPeriodo.filter(g => !ehAbonoLegado(g));
  if (parcelas.length >= 3) erros.push('Este período já tem 3 parcelas de férias, o máximo permitido em lei.');
  const choque = outros.filter(g => !ehAbonoLegado(g) && inicio <= d10(g.fim) && fim >= d10(g.inicio));
  if (choque.length) erros.push(`Sobrepõe outras férias da pessoa (${choque.map(g => brData(g.inicio) + ' a ' + brData(g.fim)).join('; ')}).`);

  // avisos legais
  const limite = d10(periodo.limite_gozo);
  if (inicio > limite) avisos.push({ nivel: 'late', texto: `Começa depois do prazo de gozo (${brData(limite)}): fora do período concessivo, a lei manda pagar em dobro.` });
  else if (fim > limite) avisos.push({ nivel: 'warn', texto: `Termina depois do prazo de gozo (${brData(limite)}).` });
  const todasParcelas = parcelas.concat([{ dias }]);
  if (todasParcelas.length > 1 && !todasParcelas.some(g => num(g.dias) >= 14)) avisos.push({ nivel: 'warn', texto: 'Quando as férias são parceladas, uma das parcelas precisa ter no mínimo 14 dias (art. 134 §1º CLT).' });
  if (inicioVedado(inicio)) avisos.push({ nivel: 'warn', texto: 'O início cai nos 2 dias que antecedem feriado ou descanso semanal (art. 134 §3º CLT).' });
  if (comprovanteEm && dif(d10(comprovanteEm), inicio) < 30) avisos.push({ nivel: 'warn', texto: 'Comunicada com menos de 30 dias de antecedência (art. 135 CLT).' });
  if (abonoN && comprovanteEm && d10(comprovanteEm) > soma(d10(periodo.periodo_fim), -15)) avisos.push({ nivel: 'info', texto: 'O abono deve ser requerido até 15 dias antes do fim do período aquisitivo (art. 143 §1º CLT): vale se a empresa concordou.' });
  return { erros, avisos, dias };
}

/* ---------------- conferência de um comprovante importado ---------------- */
const soDigitos = s => String(s || '').replace(/\D/g, '');
// `candidatos`: [{ vinculo, periodos, gozos }] das pessoas ativas cujo CPF bate. Devolve tudo que a tela de conferência mostra.
function conferirComprovante(dados, candidatos, hoje) {
  const res = { erros: [], avisos: [], colaborador: null, periodo_id: null, existentes: [], acao_sugerida: 'criar', abono_dias_sugerido: 0, dias: null, custo: null, vinculo_id: null };
  if (!dados) { res.erros.push('Comprovante não lido.'); return res; }
  const alvo = (candidatos || [])[0];
  if (!alvo) { res.erros.push(`Nenhum colaborador ativo com o CPF ${dados.cpf || '(não lido)'}.`); return res; }
  const { vinculo, periodos, gozos } = alvo;
  res.colaborador = { id: vinculo.colaborador_id, nome: vinculo.colaborador_nome }; res.vinculo_id = vinculo.id;
  if (dados.admissao && d10(vinculo.admissao) !== dados.admissao) res.avisos.push({ nivel: 'warn', texto: `Admissão no Flash: ${brData(dados.admissao)}; no ERP: ${brData(vinculo.admissao)}.` });

  // período aquisitivo: o do ERP que tem o mesmo início; senão, o que contém as datas das férias
  let periodo = periodos.find(p => d10(p.periodo_inicio) === dados.aquisitivoInicio);
  if (!periodo) periodo = periodos.find(p => d10(p.periodo_inicio) <= dados.inicio && dados.inicio <= d10(p.limite_gozo));
  if (!periodo) { res.erros.push(`Não achei no ERP o período aquisitivo ${brData(dados.aquisitivoInicio)} a ${brData(dados.aquisitivoFim)}.`); return res; }
  res.periodo_id = periodo.id;
  if (d10(periodo.periodo_inicio) !== dados.aquisitivoInicio || d10(periodo.periodo_fim) !== dados.aquisitivoFim)
    res.avisos.push({ nivel: 'warn', texto: `Período aquisitivo no Flash: ${brData(dados.aquisitivoInicio)} a ${brData(dados.aquisitivoFim)}; no ERP: ${brData(periodo.periodo_inicio)} a ${brData(periodo.periodo_fim)}.` });
  if (dados.empregador && dados.cnpj && vinculo.cnpj_empresa && soDigitos(vinculo.cnpj_empresa) !== soDigitos(dados.cnpj)) res.avisos.push({ nivel: 'warn', texto: 'O CNPJ do comprovante é diferente do da empresa.' });

  // o que já existe nesse período (ativo): idêntico, ou conflito que exige decisão
  const doPeriodo = (gozos || []).filter(g => ativo(g) && Number(g.periodo_id) === Number(periodo.id) && !ehAbonoLegado(g));
  const iguais = doPeriodo.filter(g => d10(g.inicio) === dados.inicio && d10(g.fim) === dados.fim);
  const choque = doPeriodo.filter(g => dados.inicio <= d10(g.fim) && dados.fim >= d10(g.inicio));
  res.existentes = choque.map(g => ({ id: g.id, inicio: d10(g.inicio), fim: d10(g.fim), dias: g.dias, abono_dias: num(g.abono_dias), adiantamento_13: !!g.adiantamento_13, origem: g.origem || 'manual', comprovante_em: g.comprovante_em ? d10(g.comprovante_em) : null }));
  if (iguais.length && iguais.every(g => (g.origem === 'flash') && !!g.adiantamento_13 === !!dados.adiantamento13 && g.comprovante_em && d10(g.comprovante_em) === dados.geradoEm)) res.acao_sugerida = 'ignorar';
  else if (choque.length) res.acao_sugerida = 'decidir';
  else res.acao_sugerida = 'criar';

  // abono: o PDF só diz Sim/Não; os dias saem do que sobra do período (até 1/3)
  const dias = dif(dados.inicio, dados.fim) + 1; res.dias = dias;
  const outrosAtivos = (gozos || []).filter(g => ativo(g) && Number(g.periodo_id) === Number(periodo.id) && !choque.some(c => c.id === g.id));
  const usadosFora = outrosAtivos.reduce((s, g) => s + num(g.dias) + num(g.abono_dias), 0);
  const direito = num(periodo.dias_direito);
  let abonoSug = 0;
  if (dados.abono) {
    const teto = Math.floor(direito / 3) - outrosAtivos.reduce((s, g) => s + diasAbonoDe(g), 0);
    abonoSug = Math.max(0, Math.min(teto, direito - usadosFora - dias));
    if (!abonoSug) res.avisos.push({ nivel: 'warn', texto: 'O comprovante marca abono pecuniário, mas não sobra saldo para converter em dinheiro.' });
    else res.avisos.push({ nivel: 'info', texto: `O Flash só diz "abono: Sim", sem os dias: usei ${abonoSug} (o que sobra do período, até 1/3). Ajuste se for diferente.` });
  }
  res.abono_dias_sugerido = abonoSug;

  const av = avaliarProgramacao({ periodo, vinculo, inicio: dados.inicio, fim: dados.fim, abonoDias: abonoSug, comprovanteEm: dados.geradoEm,
    gozosVinculo: gozos, ignorarIds: choque.map(g => g.id), hoje });
  // se houver conflito a decidir, os choques são tratados pela decisão do usuário; sem ela os erros de sobreposição valem
  res.erros.push(...av.erros);
  res.avisos.push(...av.avisos);
  res.custo = custoDoGozo({ dias, abono_dias: abonoSug, adiantamento_13: dados.adiantamento13 }, vinculo);
  return res;
}

/* ---------------- painel: tudo que a tela de Férias precisa ---------------- */
function conflitosDeCobertura(itens, hoje) {
  // itens: [{ equipe, equipeNome, colaborador_id, nome, inicio, fim }] só de descanso ativo; acha janelas em que 2+ pessoas da MESMA equipe estão fora
  const porEquipe = {};
  itens.forEach(i => { (porEquipe[i.equipe] ||= []).push(i); });
  const out = [];
  Object.values(porEquipe).forEach(lista => {
    if (new Set(lista.map(i => i.colaborador_id)).size < 2) return;
    const pontos = [...new Set(lista.flatMap(i => [i.inicio, soma(i.fim, 1)]))].sort();
    let atual = null;
    const fecha = () => { if (atual) { out.push(atual); atual = null; } };
    for (let k = 0; k < pontos.length - 1; k++) {
      const a = pontos[k], b = soma(pontos[k + 1], -1);
      const quem = lista.filter(i => i.inicio <= a && i.fim >= b);
      const ids = [...new Set(quem.map(i => i.colaborador_id))];
      if (ids.length >= 2 && b >= hoje) {
        const chave = ids.slice().sort().join(',');
        if (atual && atual.chave === chave && soma(atual.fim, 1) === a) atual.fim = b;
        else { fecha(); atual = { chave, equipe: lista[0].equipeNome, inicio: a, fim: b, pessoas: ids.map(id => ({ id, nome: lista.find(i => i.colaborador_id === id).nome })) }; }
      } else fecha();
    }
    fecha();
  });
  return out.map(({ chave, ...c }) => c).sort((x, y) => x.inicio.localeCompare(y.inicio));
}

function montarPainel({ hoje, vinculos, periodos, gozos, verCusto, nomeGestor }) {
  const gozosPor = {}; (gozos || []).forEach(g => { (gozosPor[g.periodo_id] ||= []).push(g); });
  const resumos = (periodos || []).map(p => resumoPeriodo(p, gozosPor[p.id] || [], hoje));
  const resPorColab = {}; resumos.forEach(r => { (resPorColab[r.colaborador_id] ||= []).push(r); });
  const ORDEM = { vencido: 0, a_vencer: 1, em_dia: 2, programado: 3, em_aquisicao: 4, quitado: 5 };
  const nomeEquipe = v => (v.gestor_id ? 'Equipe de ' + ((nomeGestor && nomeGestor[v.gestor_id]) || 'gestor ' + v.gestor_id) : (v.departamento || 'Sem equipe definida'));
  const chaveEquipe = v => (v.gestor_id ? 'g' + v.gestor_id : 'd' + (v.departamento || '-'));

  const agenda = [], descanso = [];
  const pessoas = (vinculos || []).map(v => {
    const meus = (resPorColab[v.colaborador_id] || []).filter(r => Number(r.vinculo_id) === Number(v.id)).sort((a, b) => ORDEM[a.status] - ORDEM[b.status] || d10(a.periodo_inicio).localeCompare(d10(b.periodo_inicio)));
    const parcelas = [];
    meus.forEach(r => (r.gozos || []).forEach(g => parcelas.push({ g, r })));
    const vivas = parcelas.filter(({ g }) => ativo(g) && !ehAbonoLegado(g));
    const futuras = vivas.filter(({ g }) => ['programada', 'em_gozo'].includes(estadoGozo(g, hoje))).sort((a, b) => d10(a.g.inicio).localeCompare(d10(b.g.inicio)));
    const enriquece = ({ g, r }) => {
      const estado = estadoGozo(g, hoje), custo = verCusto ? custoDoGozo(g, v) : null;
      return { id: g.id, periodo_id: g.periodo_id, inicio: d10(g.inicio), fim: d10(g.fim), dias: num(g.dias), abono_dias: num(g.abono_dias), adiantamento_13: !!g.adiantamento_13,
        origem: g.origem || 'manual', estado, comprovante_em: g.comprovante_em ? d10(g.comprovante_em) : null, comprovante_anexo_id: g.comprovante_anexo_id || null,
        pago_em: g.pago_em ? d10(g.pago_em) : null, pagar_ate: soma(d10(g.inicio), -2), valor_pago: verCusto && g.valor_pago != null ? num(g.valor_pago) : null,
        alertas: alertasDoGozo(g, r, hoje), custo, dias_para_inicio: dif(hoje, d10(g.inicio)) };
    };
    const proxima = futuras[0] ? enriquece(futuras[0]) : null;
    futuras.forEach(f => { const e = enriquece(f); agenda.push({ colaborador_id: v.colaborador_id, nome: v.colaborador_nome, ...e }); });
    vivas.forEach(({ g }) => descanso.push({ equipe: chaveEquipe(v), equipeNome: nomeEquipe(v), colaborador_id: v.colaborador_id, nome: v.colaborador_nome, inicio: d10(g.inicio), fim: d10(g.fim) }));
    const alertas = [];
    meus.forEach(r => { if (r.status === 'vencido') alertas.push({ tipo: 'vencido', nivel: 'late', texto: `Período ${brData(r.periodo_inicio)} vencido com ${r.saldo} dia(s) de saldo.` });
      else if (r.status === 'a_vencer') alertas.push({ tipo: 'a_vencer', nivel: 'warn', texto: `Período ${brData(r.periodo_inicio)} vence em ${brData(r.limite_gozo)} com ${r.saldo} dia(s) sem programar.` });
      else if (r.status === 'em_aquisicao' && dif(hoje, d10(r.periodo_fim)) <= AVISO_COMPLETA_DIAS && r.saldo > 0) alertas.push({ tipo: 'completa', nivel: 'info', texto: `O período aquisitivo completa em ${brData(r.periodo_fim)}: já dá para planejar.` });
      if (r.fora_prazo) alertas.push({ tipo: 'fora_prazo', nivel: 'late', texto: 'Há programação depois do prazo de gozo (pagamento em dobro).' }); });
    if (proxima) proxima.alertas.forEach(a => alertas.push(a));
    return { colaborador_id: v.colaborador_id, colaborador_nome: v.colaborador_nome, vinculo_id: v.id, departamento: v.departamento || null, cargo: v.cargo || null,
      gestor_id: v.gestor_id || null, equipe: nomeEquipe(v), periodo_em_destaque: meus[0] || null, total_periodos: meus.length, proxima,
      em_ferias_hoje: vivas.some(({ g }) => estadoGozo(g, hoje) === 'em_gozo'), alertas };
  });

  const completos = resumos.filter(r => ['vencido', 'a_vencer', 'em_dia'].includes(r.status));
  const ate90 = soma(hoje, 90);
  const programadas90 = agenda.filter(a => a.estado === 'programada' && a.inicio <= ate90);
  const naoPagas = agenda.filter(a => a.estado === 'programada' && !a.pago_em && a.pagar_ate <= soma(hoje, AVISO_PAGAMENTO_DIAS));
  const custo90 = verCusto ? r2(programadas90.reduce((s, a) => s + (a.custo ? a.custo.total_com_13 : 0), 0)) : null;
  const dobro = verCusto ? r2(resumos.filter(r => r.status === 'vencido').reduce((s, r) => {
    const v = (vinculos || []).find(x => Number(x.id) === Number(r.vinculo_id)); const c = v ? custoDoGozo({ dias: r.saldo }, v) : null; return s + (c ? c.total : 0); }, 0)) : null;
  return {
    hoje, pessoas,
    contagem: { vencido: resumos.filter(r => r.status === 'vencido').length, a_vencer: resumos.filter(r => r.status === 'a_vencer').length },
    kpis: {
      vencido: resumos.filter(r => r.status === 'vencido').length, a_vencer: resumos.filter(r => r.status === 'a_vencer').length,
      a_programar: completos.length, em_ferias_hoje: pessoas.filter(p => p.em_ferias_hoje).map(p => ({ id: p.colaborador_id, nome: p.colaborador_nome })),
      programadas_90d: programadas90.length, dias_programados_90d: programadas90.reduce((s, a) => s + a.dias, 0),
      pagamentos_pendentes: naoPagas.length, pagamentos_atrasados: naoPagas.filter(a => a.pagar_ate < hoje).length,
      custo_programado_90d: custo90, risco_dobra: dobro
    },
    agenda: agenda.sort((a, b) => a.inicio.localeCompare(b.inicio)),
    conflitos: conflitosDeCobertura(descanso, hoje),
    calendario: pessoas.map(p => {
      const meus = (resPorColab[p.colaborador_id] || []).filter(r => Number(r.vinculo_id) === Number(p.vinculo_id));
      return { colaborador_id: p.colaborador_id, nome: p.colaborador_nome, equipe: p.equipe,
        parcelas: meus.flatMap(r => (r.gozos || []).filter(g => ativo(g) && !ehAbonoLegado(g)).map(g => ({ id: g.id, inicio: d10(g.inicio), fim: d10(g.fim), dias: num(g.dias), abono_dias: num(g.abono_dias), estado: estadoGozo(g, hoje) }))),
        limites: meus.filter(r => r.saldo > 0 && ['vencido', 'a_vencer', 'em_dia', 'em_aquisicao'].includes(r.status)).map(r => ({ limite: d10(r.limite_gozo), saldo: r.saldo, status: r.status })) };
    })
  };
}

module.exports = { d10, soma, dif, ehFeriado, feriadosNacionais, inicioVedado, estadoGozo, resumoPeriodo, custoDoGozo, alertasDoGozo, avaliarProgramacao, conferirComprovante,
  conflitosDeCobertura, montarPainel, AVISO_VENCER_DIAS, brl };
