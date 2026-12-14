// Propósito: acrescenta o vale-transporte ao "Pagamento do mês" do RH: valor por dia no vínculo (coluna vt_dia), pago só nos dias presenciais de quem tem vt_opcao='sim',
//            com o desconto do colaborador (até 6% do salário base, limitado ao VT) e o custo líquido da empresa. Tela, PDF e Excel.
// Entradas: src/beneficios-mensal.js, api/index.js, public/app.js, scripts/2026-12-14_testa_beneficios_mensal.js. Saídas: os mesmos arquivos alterados (idempotente). Coluna: supabase/migrations/2026-12-14-rh-vt-dia.sql.
// Como executar: node scripts/2026-12-14_vale_transporte_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };

edita('src/beneficios-mensal.js', s => {
  if (s.includes('vt_total')) return s;
  s = troca(s, "  const avisos = [];\n", `  // Vale-transporte: só quem tem vt_opcao = 'sim', nos dias presenciais (presencial = todos os dias úteis; híbrido = os dias úteis fora dos dias de home office; home office e externo = nenhum).
  const vtDia = Number(v.vt_dia) || 0, querVT = v.vt_opcao === 'sim';
  const diasVT = !querVT ? 0 : modelo === 'presencial' ? cal.uteis.length : modelo === 'hibrido' ? cal.uteis.filter(d => !sel.has(dow(d))).length : 0;
  const vtTotal = r2(diasVT * vtDia);
  const descontoVT = vtTotal > 0 ? r2(Math.min(0.06 * (Number(v.salario) || 0), vtTotal)) : 0;   // até 6% do salário base, nunca mais que o próprio VT
  const avisos = [];
  if (querVT && !vtDia) avisos.push('Quer vale-transporte, mas falta o valor por dia no vínculo.');
  if (querVT && vtDia && !diasVT) avisos.push('Quer vale-transporte, mas o modelo de trabalho (' + (modelo === 'externo' ? 'externo' : 'home office') + ') não tem dia presencial: o VT não foi contado.');
  if (!querVT && vtDia > 0) avisos.push('Tem valor de vale-transporte no vínculo, mas a opção não é "Deseja receber": o VT não foi contado.');
  if (querVT && vtTotal > 0 && !(Number(v.salario) > 0)) avisos.push('Sem salário base no vínculo: o desconto de 6% do vale-transporte não foi calculado.');
`);
  s = troca(s, "ho && diasHO ? `Home office:", "vtTotal ? `VT: ${diasVT} dia${diasVT > 1 ? 's' : ''} presencia${diasVT > 1 ? 'is' : 'l'} × ${brl(vtDia)}, desconto do colaborador ${brl(descontoVT)} (até 6% do salário)` : '', ho && diasHO ? `Home office:");
  s = troca(s, "ho_total: r2(diasHO * ho), total: r2(diasVR * vr + diasHO * ho),", "ho_total: r2(diasHO * ho), dias_vt: diasVT, vt_dia: vtDia, vt_total: vtTotal, desconto_vt: descontoVT, total: r2(diasVR * vr + diasHO * ho + vtTotal),");
  s = troca(s, "const soma = k => r2(linhas.reduce((s, l) => s + l[k], 0));", "const soma = k => r2(linhas.reduce((s, l) => s + (l[k] || 0), 0));");
  s = troca(s, "totais: { vr: soma('vr_total'), ho: soma('ho_total'), geral: soma('total'),", "totais: { vr: soma('vr_total'), ho: soma('ho_total'), vt: soma('vt_total'), desconto_vt: soma('desconto_vt'), geral: soma('total'),");
  return s;
});

edita('api/index.js', s => {
  if (s.includes("'vt_dia'")) return s;
  s = troca(s, "const RH_REMUNERACAO = ['salario', 'periculosidade_pct', 'vr_dia', 'home_office_dia'];", "const RH_REMUNERACAO = ['salario', 'periculosidade_pct', 'vr_dia', 'home_office_dia', 'vt_dia'];");
  s = troca(s, "'home_office_dias', 'vt_opcao',", "'home_office_dias', 'vt_opcao', 'vt_dia',");
  s = troca(s, "const RH_VINC_NUM = ['salario', 'periculosidade_pct', 'vr_dia', 'home_office_dia', 'gestor_id'];", "const RH_VINC_NUM = ['salario', 'periculosidade_pct', 'vr_dia', 'home_office_dia', 'vt_dia', 'gestor_id'];");
  s = troca(s, "(COALESCE(v.vr_dia,0) > 0 OR COALESCE(v.home_office_dia,0) > 0 OR v.modelo_trabalho IN ('hibrido','home_office'))", "(COALESCE(v.vr_dia,0) > 0 OR COALESCE(v.home_office_dia,0) > 0 OR v.vt_opcao = 'sim' OR v.modelo_trabalho IN ('hibrido','home_office'))");
  return s;
});

edita('public/app.js', s => {
  if (s.includes('vc-vt_dia')) return s;
  // vínculo: campo, envio e ficha
  s = troca(s, "${fldSel('vc-vt_opcao', 'Vale-transporte', [{ v: '', t: '—' }, { v: 'nao', t: 'Não deseja' }, { v: 'sim', t: 'Deseja receber' }], v.vt_opcao || '')}",
    "${fldSel('vc-vt_opcao', 'Vale-transporte', [{ v: '', t: '—' }, { v: 'nao', t: 'Não deseja' }, { v: 'sim', t: 'Deseja receber' }], v.vt_opcao || '')}\n      ${fld('vc-vt_dia', 'Vale-transporte/dia (R$, ida e volta)', 'number', v.vt_dia == null ? '' : v.vt_dia, 'step=\"0.01\" min=\"0\"' + (v.vt_opcao === 'sim' ? '' : ' disabled'))}");
  s = troca(s, "['salario', 'periculosidade_pct', 'vr_dia', 'home_office_dia', 'vt_opcao'].forEach", "['salario', 'periculosidade_pct', 'vr_dia', 'home_office_dia', 'vt_opcao', 'vt_dia'].forEach");
  s = troca(s, "        ${linha('Vale-transporte', rhTxt(v.vt_opcao))}", "        ${linha('Vale-transporte', rhTxt(v.vt_opcao))}\n        ${v.vt_opcao === 'sim' ? linha('Vale-transporte/dia', v.vt_dia != null ? brl(Number(v.vt_dia)) : '— não definido') : ''}");
  s = troca(s, "  if (novo) preencherBeneficios();", "  const ligarVT = () => { const o = $('#vc-vt_opcao'), d2 = $('#vc-vt_dia'); if (!o || !d2) return; d2.disabled = o.value !== 'sim'; if (o.value !== 'sim') d2.value = ''; };\n  if ($('#vc-vt_opcao')) $('#vc-vt_opcao').addEventListener('change', ligarVT);\n  if (novo) preencherBeneficios();");
  // tela
  s = troca(s, "<th class=\"num\">Home office</th><th class=\"num\">Total</th>", "<th class=\"num\">Home office</th><th class=\"num\">Dias VT</th><th class=\"num\">Vale-transporte</th><th class=\"num\">Total</th>");
  s = troca(s, "          <td class=\"num\"><b>${brl(l.total)}</b></td></tr>`).join('')}", "          <td class=\"num\">${l.dias_vt || '—'}</td><td class=\"num\">${l.vt_total ? brl(l.vt_total) + `<small style=\"display:block;color:var(--muted)\">${brl(l.vt_dia)}/dia · desc. ${brl(l.desconto_vt)}</small>` : '—'}</td>\n          <td class=\"num\"><b>${brl(l.total)}</b></td></tr>`).join('')}");
  s = troca(s, "          <div><small>Home office</small><b>${brl(r.totais.ho)}</b></div>", "          <div><small>Home office</small><b>${brl(r.totais.ho)}</b></div>\n          <div><small>Vale-transporte</small><b>${brl(r.totais.vt)}</b><span>desconto do colaborador: ${brl(r.totais.desconto_vt)} · líquido da empresa: ${brl(r.totais.vt - r.totais.desconto_vt)}</span></div>");
  s = troca(s, "Admissão, desligamento e férias no mês não alteram o valor:", "O vale-transporte vai só para quem tem a opção \"Deseja receber\", nos dias presenciais (híbrido = dias úteis fora do home office), com o valor por dia do vínculo; o desconto do colaborador é de até 6% do salário base, limitado ao VT. Admissão, desligamento e férias no mês não alteram o valor:");
  // PDF
  s = troca(s, "`Vale-refeição: ${brl(r.totais.vr)}  ·  Home office: ${brl(r.totais.ho)}  ·  TOTAL A PAGAR: ${brl(r.totais.geral)}`", "`Vale-refeição: ${brl(r.totais.vr)}  ·  Home office: ${brl(r.totais.ho)}  ·  Vale-transporte: ${brl(r.totais.vt)} (desconto do colaborador ${brl(r.totais.desconto_vt)})  ·  TOTAL A PAGAR: ${brl(r.totais.geral)}`");
  s = troca(s, "'Dias HO', 'HO/dia', 'Home office', 'Total']],", "'Dias HO', 'HO/dia', 'Home office', 'Dias VT', 'Vale-transporte', 'Total']],");
  s = troca(s, "brl(l.ho_total), brl(l.total)]),", "brl(l.ho_total), l.dias_vt || '—', l.vt_total ? brl(l.vt_total) : '—', brl(l.total)]),");
  s = troca(s, "brl(r.totais.ho), brl(r.totais.geral)]],", "brl(r.totais.ho), '', brl(r.totais.vt), brl(r.totais.geral)]],");
  s = troca(s, "7: M, 8: M, 9: M }", "7: M, 8: M, 9: { halign: 'center' }, 10: M, 11: M }");
  // Excel
  s = troca(s, "const al = ['left', 'left', 'left', C, R, R, C, R, R, R];", "const al = ['left', 'left', 'left', C, R, R, C, R, R, C, R, R];");
  s = troca(s, "[32, 22, 22, 11, 12, 16, 11, 12, 16, 16], 'Pagamento de benefícios", "[32, 22, 22, 11, 12, 16, 11, 12, 16, 11, 16, 16], 'Pagamento de benefícios");
  s = troca(s, "'Dias HO', 'HO/dia', 'Home office', 'Total'], al);", "'Dias HO', 'HO/dia', 'Home office', 'Dias VT', 'Vale-transporte', 'Total'], al);");
  s = troca(s, "l.ho_dia, l.ho_total, l.total]), [4, 5, 7, 8, 9], al);", "l.ho_dia, l.ho_total, l.dias_vt, l.vt_total, l.total]), [4, 5, 7, 8, 10, 11], al);");
  s = troca(s, "r.totais.ho, r.totais.geral], [5, 8, 9], al);", "r.totais.ho, '', r.totais.vt, r.totais.geral], [5, 8, 10, 11], al);");
  return s;
});

edita('scripts/2026-12-14_testa_beneficios_mensal.js', s => s.includes('vt_total') ? s : s.replace("console.log('OK');", `// vale-transporte: só com opção 'sim'; presencial = todos os dias úteis; híbrido = dias fora do home office; remoto = nenhum; desconto = min(6% do salário, VT)
const vt = { ...base, vt_opcao: 'sim', vt_dia: 12, salario: 3000 };
r = B.calcularColaborador({ ...vt, modelo_trabalho: 'presencial' }, cal, []); assert.deepStrictEqual([r.dias_vt, r.vt_total, r.desconto_vt, r.total], [19, 228, 180, 627 + 228]);
r = B.calcularColaborador({ ...vt, modelo_trabalho: 'presencial', salario: 2000 }, cal, []); assert.strictEqual(r.desconto_vt, 120);
r = B.calcularColaborador({ ...vt, modelo_trabalho: 'presencial', salario: 1000 }, cal, []); assert.strictEqual(r.desconto_vt, 60);
r = B.calcularColaborador({ ...vt, modelo_trabalho: 'hibrido', home_office_dias: '1,3,5' }, cal, []); assert.deepStrictEqual([r.dias_vt, r.vt_total], [8, 96]);   // 19 úteis - 11 de home office
r = B.calcularColaborador({ ...vt, modelo_trabalho: 'externo' }, cal, []); assert.strictEqual(r.vt_total, 0); assert(r.avisos.some(a => /não tem dia presencial/.test(a)));
r = B.calcularColaborador({ ...base, vt_opcao: 'nao', vt_dia: 12, modelo_trabalho: 'presencial' }, cal, []); assert.strictEqual(r.vt_total, 0); assert(r.avisos.some(a => /não é "Deseja receber"/.test(a)));
r = B.calcularColaborador({ ...base, vt_opcao: 'sim', modelo_trabalho: 'presencial' }, cal, []); assert(r.avisos.some(a => /falta o valor por dia/.test(a)));
console.log('OK');`));
console.log('ok');
