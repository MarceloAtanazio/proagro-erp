// Cálculo mensal dos benefícios pagos por dia (vale-refeição e auxílio home office). Funções puras, sem banco.
// Regras (definidas pelo Marcelo em 2026-12-14): dia útil = segunda a sexta menos feriado nacional; o VR é pago em todos os dias úteis, em qualquer modelo;
// o auxílio home office é pago nos dias úteis em casa: modelo home_office OU externo (equivalentes) = todos os dias úteis; híbrido = os dias fixos da semana marcados no vínculo
// (home_office_dias, '1,3,5'); presencial = nenhum. Regime de CONFIANÇA não recebe o auxílio nos modelos home office e externo. Admissão, desligamento e férias no mês NÃO alteram o valor: viram avisos para conferência.
const { d10, ehFeriado } = require('./ferias-regras');
const r2 = x => Math.round((Number(x) || 0) * 100) / 100;
const dow = iso => new Date(d10(iso) + 'T12:00:00Z').getUTCDay();   // 0 = domingo
const NOMES_DIA = { 1: 'seg', 2: 'ter', 3: 'qua', 4: 'qui', 5: 'sex' };
const brData = iso => d10(iso).split('-').reverse().join('/');
const brl = v => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const NOMES_FERIADO = { '01-01': 'Confraternização Universal', '04-21': 'Tiradentes', '05-01': 'Dia do Trabalho', '09-07': 'Independência', '10-12': 'Nossa Senhora Aparecida', '11-02': 'Finados', '11-15': 'Proclamação da República', '11-20': 'Consciência Negra', '12-25': 'Natal' };
const nomeFeriado = iso => NOMES_FERIADO[iso.slice(5)] || 'Sexta-feira Santa';

function diasDoMes(mes) {
  const [a, m] = mes.split('-').map(Number), n = new Date(Date.UTC(a, m, 0)).getUTCDate(), out = [];
  for (let d = 1; d <= n; d++) out.push(`${mes}-${String(d).padStart(2, '0')}`);
  return out;
}
// { uteis: [ISO], feriados: [{ data, nome_dia }] (só os que caem de segunda a sexta) }
function calendarioMes(mes) {
  const dias = diasDoMes(mes), uteis = [], feriados = [], feriadosFimSemana = [], naoUteis = [];
  let fimSemana = 0;
  dias.forEach(d => {
    const w = dow(d);
    if (w === 0 || w === 6 || ehFeriado(d)) naoUteis.push({ data: d, dia: ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][w], feriado: ehFeriado(d) ? nomeFeriado(d) : null });
    if (w === 0 || w === 6) { fimSemana++; if (ehFeriado(d)) feriadosFimSemana.push({ data: d, dia: w === 0 ? 'dom' : 'sáb', nome: nomeFeriado(d) }); return; }
    if (ehFeriado(d)) feriados.push({ data: d, dia: NOMES_DIA[w], nome: nomeFeriado(d) }); else uteis.push(d);
  });
  return { mes, primeiro: dias[0], ultimo: dias[dias.length - 1], uteis, feriados, feriadosFimSemana, naoUteis,
    conta: { dias_mes: dias.length, fim_semana: fimSemana, dias_semana: dias.length - fimSemana, feriados: feriados.length, uteis: uteis.length } };
}
const diasHomeOffice = txt => new Set(String(txt || '').split(',').map(s => Number(s.trim())).filter(n => n >= 1 && n <= 5));

// Valores por dia vindos da aba Benefícios: VR = benefício ativo de categoria alimentação cobrado por dia; home office = benefício ativo por dia com "home office" no nome.
function valoresDoCatalogo(beneficios) {
  const dia = (beneficios || []).filter(b => b.ativo !== false && b.periodicidade === 'dia');
  const pega = b => b ? { id: b.id, nome: b.nome, valor: Number(b.custo_empresa) || 0 } : null;
  return { vr: pega(dia.find(b => b.categoria === 'alimentacao')), ho: pega(dia.find(b => /home[\s-]*office/i.test(b.nome))) };
}
// Troca os valores do vínculo pelos do catálogo (o que estava no vínculo fica em *_cadastro, para conferência). Sem item no catálogo, mantém o do vínculo.
function aplicarCatalogo(v, cat) {
  return { ...v, vr_cadastro: Number(v.vr_dia) || 0, ho_cadastro: Number(v.home_office_dia) || 0,
    vr_dia: cat && cat.vr ? cat.vr.valor : v.vr_dia, home_office_dia: cat && cat.ho ? cat.ho.valor : v.home_office_dia };
}

// v: vínculo { admissao, desligamento, modelo_trabalho, vr_dia, home_office_dia, home_office_dias, ... }; ferias: [{ inicio, fim }] (programações ativas do vínculo)
function calcularColaborador(v, cal, ferias, sobreaviso) {
  const modelo = v.modelo_trabalho || 'presencial', vr = Number(v.vr_dia) || 0, ho = Number(v.home_office_dia) || 0;
  const sel = diasHomeOffice(v.home_office_dias);
  const diasVR = cal.uteis.length;
  const confianca = v.regime === 'confianca', remoto = modelo === 'home_office' || modelo === 'externo';
  const diasHO = remoto ? (confianca ? 0 : cal.uteis.length) : modelo === 'hibrido' ? cal.uteis.filter(d => sel.has(dow(d))).length : 0;
  // Vale-transporte: só quem tem vt_opcao = 'sim', nos dias presenciais (presencial = todos os dias úteis; híbrido = os dias úteis fora dos dias de home office; home office e externo = nenhum).
  const vtDia = Number(v.vt_dia) || 0, querVT = v.vt_opcao === 'sim';
  const diasVT = !querVT ? 0 : modelo === 'presencial' ? cal.uteis.length : modelo === 'hibrido' ? cal.uteis.filter(d => !sel.has(dow(d))).length : 0;
  const vtTotal = r2(diasVT * vtDia);
  const descontoVT = vtTotal > 0 ? r2(Math.min(0.06 * (Number(v.salario) || 0), vtTotal)) : 0;   // até 6% do salário base, nunca mais que o próprio VT
  // Sobreaviso: cada dia marcado que NÃO é dia útil (fim de semana/feriado) soma um dia de VR e um de home office (sem VT). Dia útil marcado já é pago normalmente: vira aviso.
  const marcados = [...new Set((sobreaviso || []).map(d10))].filter(d => d >= cal.primeiro && d <= cal.ultimo);
  const diasSobre = marcados.filter(d => !cal.uteis.includes(d)).length, sobreEmUtil = marcados.filter(d => cal.uteis.includes(d));
  const avisos = [];
  if (sobreEmUtil.length) avisos.push('Sobreaviso marcado em dia útil (' + sobreEmUtil.map(brData).join(', ') + '): já é pago como dia útil, não foi somado de novo.');
  if (querVT && !vtDia) avisos.push('Quer vale-transporte, mas falta o valor por dia no vínculo.');
  if (querVT && vtDia && !diasVT) avisos.push('Quer vale-transporte, mas o modelo de trabalho (' + (modelo === 'externo' ? 'externo' : 'home office') + ') não tem dia presencial: o VT não foi contado.');
  if (!querVT && vtDia > 0) avisos.push('Tem valor de vale-transporte no vínculo, mas a opção não é "Deseja receber": o VT não foi contado.');
  if (querVT && vtTotal > 0 && !(Number(v.salario) > 0)) avisos.push('Sem salário base no vínculo: o desconto de 6% do vale-transporte não foi calculado.');
  if (!vr && !ho) avisos.push('Sem valor de vale-refeição nem de home office na aba Benefícios.');
  if (modelo === 'hibrido' && !sel.size) avisos.push('Híbrido sem os dias de home office definidos: marque-os no vínculo (senão o auxílio sai zerado).');
  const hoVinculo = v.ho_cadastro != null ? v.ho_cadastro : ho;   // o que está digitado no vínculo (o cálculo usa o da aba Benefícios)
  if (hoVinculo > 0 && remoto && confianca) avisos.push('Regime de confiança não recebe o auxílio home office, mas há valor cadastrado: o auxílio não foi contado. Confira o cadastro.');
  else if (hoVinculo > 0 && modelo === 'presencial') avisos.push('Tem valor de home office, mas o modelo de trabalho é presencial: o auxílio não foi contado.');
  if (!ho && diasHO > 0) avisos.push('Modelo ' + (modelo === 'hibrido' ? 'híbrido' : modelo === 'externo' ? 'externo' : 'home office') + ' sem valor de home office/dia na aba Benefícios.');
  if (d10(v.admissao) > cal.primeiro) avisos.push(`Admitido em ${brData(v.admissao)}: o cálculo conta o mês inteiro; confira o proporcional.`);
  if (v.desligamento && d10(v.desligamento) <= cal.ultimo) avisos.push(`Desligamento em ${brData(v.desligamento)}: o cálculo conta o mês inteiro; confira o proporcional.`);
  (ferias || []).forEach(f => {
    const ini = d10(f.inicio) > cal.primeiro ? d10(f.inicio) : cal.primeiro, fim = d10(f.fim) < cal.ultimo ? d10(f.fim) : cal.ultimo;
    if (ini > fim) return;
    const n = cal.uteis.filter(d => d >= ini && d <= fim).length;
    if (n) avisos.push(`Férias de ${brData(f.inicio)} a ${brData(f.fim)} (${n} ${n > 1 ? 'dias úteis' : 'dia útil'} neste mês): o cálculo não desconta; confira.`);
  });
  const dif = (usado, cad) => cad && Math.abs(cad - usado) > 0.004;
  const memoria = [diasSobre ? `Sobreaviso: ${diasSobre} dia${diasSobre > 1 ? 's' : ''} × (${brl(vr)} VR + ${brl(ho)} home office)` : '', vr ? `VR: ${diasVR} dias úteis × ${brl(vr)}` + (dif(vr, v.vr_cadastro) ? ` (o vínculo tinha ${brl(v.vr_cadastro)}/dia)` : '') : '', vtTotal ? `VT: ${diasVT} dia${diasVT > 1 ? 's' : ''} presencia${diasVT > 1 ? 'is' : 'l'} × ${brl(vtDia)}, desconto do colaborador ${brl(descontoVT)} (até 6% do salário)` : '', ho && diasHO ? `Home office: ${diasHO} dia${diasHO > 1 ? 's' : ''} × ${brl(ho)}` + (dif(ho, v.ho_cadastro) ? ` (o vínculo tinha ${brl(v.ho_cadastro)}/dia)` : '') : ''].filter(Boolean).join(' · ');
  return { dias_uteis: diasVR, dias_sobreaviso: diasSobre, vr_dia: vr, vr_total: r2((diasVR + diasSobre) * vr), dias_ho: diasHO, ho_dia: ho, ho_total: r2((diasHO + diasSobre) * ho), dias_vt: diasVT, vt_dia: vtDia, vt_total: vtTotal, desconto_vt: descontoVT, total: r2((diasVR + diasSobre) * vr + (diasHO + diasSobre) * ho + vtTotal),
    vr_cadastro: v.vr_cadastro || 0, ho_cadastro: v.ho_cadastro || 0, divergente: dif(vr, v.vr_cadastro) || dif(ho, v.ho_cadastro), modelo, regime: v.regime || 'regular', dias_semana_ho: [...sel].sort().map(n => NOMES_DIA[n]).join(', '), avisos, memoria };
}

function calcularMes(mes, vinculos, feriasPorVinculo, sobrePorVinculo) {
  const cal = calendarioMes(mes);
  const linhas = vinculos.map(v => ({ vinculo_id: v.id, colaborador_id: v.colaborador_id, nome: v.colaborador_nome, departamento: v.departamento || '', cargo: v.cargo || '',
    ...calcularColaborador(v, cal, (feriasPorVinculo || {})[v.id], (sobrePorVinculo || {})[v.id]) })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const soma = k => r2(linhas.reduce((s, l) => s + (l[k] || 0), 0));
  return { mes, dias_uteis: cal.uteis.length, feriados: cal.feriados, feriados_fim_semana: cal.feriadosFimSemana, conta: cal.conta, linhas,
    totais: { vr: soma('vr_total'), ho: soma('ho_total'), vt: soma('vt_total'), dias_sobreaviso: soma('dias_sobreaviso'), desconto_vt: soma('desconto_vt'), geral: soma('total'), pessoas: linhas.length, com_aviso: linhas.filter(l => l.avisos.length).length, divergentes: linhas.filter(l => l.divergente).length } };
}
module.exports = { valoresDoCatalogo, aplicarCatalogo, calendarioMes, diasHomeOffice, calcularColaborador, calcularMes };
