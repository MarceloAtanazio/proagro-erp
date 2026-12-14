// Propósito: ajusta as regras do "Pagamento do mês" conforme o Marcelo (2026-12-14): Externo = Home office (todos os dias úteis); regime de confiança não recebe
//            o auxílio home office (nos modelos home office e externo); híbrido continua pelos dias fixos marcados no vínculo.
// Entradas: src/beneficios-mensal.js, public/app.js, scripts/2026-12-14_testa_beneficios_mensal.js. Saídas: os mesmos arquivos alterados.
// Como executar: node scripts/2026-12-14_beneficios_mensal_regras_v2.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };
edita('src/beneficios-mensal.js', s => {
  s = troca(s, "// o auxílio home office é pago nos dias úteis em casa: modelo home_office = todos; híbrido = os dias fixos da semana marcados no vínculo (home_office_dias, '1,3,5');\n// presencial/externo = nenhum.",
    "// o auxílio home office é pago nos dias úteis em casa: modelo home_office OU externo (equivalentes) = todos os dias úteis; híbrido = os dias fixos da semana marcados no vínculo\n// (home_office_dias, '1,3,5'); presencial = nenhum. Regime de CONFIANÇA não recebe o auxílio nos modelos home office e externo.");
  s = troca(s, "  const diasHO = modelo === 'home_office' ? cal.uteis.length : modelo === 'hibrido' ? cal.uteis.filter(d => sel.has(dow(d))).length : 0;",
    "  const confianca = v.regime === 'confianca', remoto = modelo === 'home_office' || modelo === 'externo';\n  const diasHO = remoto ? (confianca ? 0 : cal.uteis.length) : modelo === 'hibrido' ? cal.uteis.filter(d => sel.has(dow(d))).length : 0;");
  s = troca(s, "  if (ho > 0 && !diasHO && modelo !== 'hibrido') avisos.push('Tem valor de home office, mas o modelo de trabalho é ' + (modelo === 'externo' ? 'externo' : 'presencial') + ': o auxílio não foi contado.');\n  if (!ho && diasHO > 0) avisos.push('Modelo ' + (modelo === 'hibrido' ? 'híbrido' : 'home office') + ' sem valor de home office/dia no cadastro.');",
    "  if (ho > 0 && remoto && confianca) avisos.push('Regime de confiança não recebe o auxílio home office, mas há valor cadastrado: o auxílio não foi contado. Confira o cadastro.');\n  else if (ho > 0 && modelo === 'presencial') avisos.push('Tem valor de home office, mas o modelo de trabalho é presencial: o auxílio não foi contado.');\n  if (!ho && diasHO > 0) avisos.push('Modelo ' + (modelo === 'hibrido' ? 'híbrido' : modelo === 'externo' ? 'externo' : 'home office') + ' sem valor de home office/dia no cadastro.');");
  s = troca(s, "    modelo, dias_semana_ho:", "    modelo, regime: v.regime || 'regular', dias_semana_ho:");
  return s;
});
edita('public/app.js', s => {
  s = troca(s, "<td>${esc(RH_PM_MODELO[l.modelo] || l.modelo)}${l.dias_semana_ho ?", "<td>${esc(RH_PM_MODELO[l.modelo] || l.modelo)}${l.regime === 'confianca' ? '<small style=\"display:block;color:var(--muted)\">regime de confiança</small>' : ''}${l.dias_semana_ho ?");
  s = troca(s, "O vale-refeição vale para todos os dias úteis; o home office, para os dias em casa (home office = todos; híbrido = os dias marcados no vínculo).", "O vale-refeição vale para todos os dias úteis; o home office, para os dias em casa (home office e externo = todos os dias úteis; híbrido = os dias marcados no vínculo; regime de confiança não recebe).");
  return s;
});
edita('scripts/2026-12-14_testa_beneficios_mensal.js', s => {
  s = troca(s, "r = B.calcularColaborador({ ...base, modelo_trabalho: 'presencial' }, cal, []);\nassert.strictEqual(r.dias_ho, 0); assert.strictEqual(r.total, 627); assert(/modelo de trabalho é presencial/.test(r.avisos[0]));",
    "r = B.calcularColaborador({ ...base, modelo_trabalho: 'presencial' }, cal, []);\nassert.strictEqual(r.dias_ho, 0); assert.strictEqual(r.total, 627); assert(/modelo de trabalho é presencial/.test(r.avisos[0]));\n// externo = home office; regime de confiança não recebe o auxílio\nr = B.calcularColaborador({ ...base, modelo_trabalho: 'externo' }, cal, []); assert.deepStrictEqual([r.dias_ho, r.ho_total, r.avisos.length], [19, 190, 0]);\nr = B.calcularColaborador({ ...base, modelo_trabalho: 'externo', regime: 'confianca' }, cal, []); assert.deepStrictEqual([r.dias_ho, r.ho_total, r.total], [0, 0, 627]); assert(/confiança/.test(r.avisos[0]));\nr = B.calcularColaborador({ ...base, modelo_trabalho: 'home_office', regime: 'confianca', home_office_dia: null }, cal, []); assert.strictEqual(r.avisos.length, 0);");
  return s;
});
console.log('ok');
