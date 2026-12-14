// Propósito: mostra, acima do "Pagamento do mês", a conta dos dias úteis (dias do mês - fins de semana - feriados) e a lista de feriados nacionais considerados (com nome e dia da semana).
// Entradas: src/beneficios-mensal.js, public/app.js, scripts/2026-12-14_testa_beneficios_mensal.js. Saídas: os mesmos arquivos alterados (idempotente).
// Como executar: node scripts/2026-12-14_beneficios_aviso_dias_uteis.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };
edita('src/beneficios-mensal.js', s => {
  if (s.includes('NOMES_FERIADO')) return s;
  s = troca(s, "function diasDoMes(mes) {", "const NOMES_FERIADO = { '01-01': 'Confraternização Universal', '04-21': 'Tiradentes', '05-01': 'Dia do Trabalho', '09-07': 'Independência', '10-12': 'Nossa Senhora Aparecida', '11-02': 'Finados', '11-15': 'Proclamação da República', '11-20': 'Consciência Negra', '12-25': 'Natal' };\nconst nomeFeriado = iso => NOMES_FERIADO[iso.slice(5)] || 'Sexta-feira Santa';\n\nfunction diasDoMes(mes) {");
  s = troca(s, "  const dias = diasDoMes(mes), uteis = [], feriados = [];\n  dias.forEach(d => { const w = dow(d); if (w === 0 || w === 6) return; if (ehFeriado(d)) feriados.push({ data: d, dia: NOMES_DIA[w] }); else uteis.push(d); });\n  return { mes, primeiro: dias[0], ultimo: dias[dias.length - 1], uteis, feriados };",
`  const dias = diasDoMes(mes), uteis = [], feriados = [], feriadosFimSemana = [];
  let fimSemana = 0;
  dias.forEach(d => {
    const w = dow(d);
    if (w === 0 || w === 6) { fimSemana++; if (ehFeriado(d)) feriadosFimSemana.push({ data: d, dia: w === 0 ? 'dom' : 'sáb', nome: nomeFeriado(d) }); return; }
    if (ehFeriado(d)) feriados.push({ data: d, dia: NOMES_DIA[w], nome: nomeFeriado(d) }); else uteis.push(d);
  });
  return { mes, primeiro: dias[0], ultimo: dias[dias.length - 1], uteis, feriados, feriadosFimSemana,
    conta: { dias_mes: dias.length, fim_semana: fimSemana, dias_semana: dias.length - fimSemana, feriados: feriados.length, uteis: uteis.length } };`);
  s = troca(s, "return { mes, dias_uteis: cal.uteis.length, feriados: cal.feriados, linhas,", "return { mes, dias_uteis: cal.uteis.length, feriados: cal.feriados, feriados_fim_semana: cal.feriadosFimSemana, conta: cal.conta, linhas,");
  return s;
});
edita('public/app.js', s => {
  if (s.includes('rh-pm-aviso')) return s;
  s = troca(s, "      corpo.innerHTML = `<div class=\"rh-pm-kpis\">", "      const fer = x => brDate(x.data).slice(0, 5) + ' (' + x.dia + ') ' + esc(x.nome);\n      corpo.innerHTML = `<div class=\"rh-pm-aviso\"><b>Dias úteis de ${esc(rhPmMesRotulo(r.mes))}: ${r.conta.dias_mes} dias no mês − ${r.conta.fim_semana} sábados e domingos = ${r.conta.dias_semana} dias de semana − ${r.conta.feriados} feriado${r.conta.feriados === 1 ? '' : 's'} = ${r.conta.uteis}.</b>\n          <span>Feriados nacionais descontados (não contam para VR nem home office): ${r.feriados.length ? r.feriados.map(fer).join(' · ') : 'nenhum em dia de semana'}.${r.feriados_fim_semana.length ? ' Caem em fim de semana e não alteram a conta: ' + r.feriados_fim_semana.map(fer).join(' · ') + '.' : ''} Datas como 24/12 e 31/12 não são feriado nacional e contam como dia útil.</span></div>\n        <div class=\"rh-pm-kpis\">");
  s = troca(s, "<span>feriados: ${esc(feriados)}</span>", "<span>${r.conta.dias_semana} de semana − ${r.conta.feriados} feriado(s)</span>");
  // PDF e Excel: feriados com nome
  s = s.split("r.feriados.map(f => brDate(f.data).slice(0, 5) + ' (' + f.dia + ')')").join("r.feriados.map(f => brDate(f.data).slice(0, 5) + ' (' + f.dia + ') ' + f.nome)");
  return s;
});
fs.appendFileSync('public/styles.css', '\n.rh-pm-aviso { padding: 10px 14px; margin: 4px 0 12px; border-radius: 12px; background: color-mix(in srgb, #e0a82e 14%, transparent); font-size: 12.5px; line-height: 1.5; }\n.rh-pm-aviso b { display: block; margin-bottom: 2px; }\n.rh-pm-aviso span { color: var(--muted); }\n');
edita('scripts/2026-12-14_testa_beneficios_mensal.js', s => s.includes('conta.dias_semana') ? s : s.replace("console.log('OK');", "// dezembro/2026: 31 dias - 8 fins de semana = 23 - Natal (sex) = 22; Natal com nome\nc = B.calendarioMes('2026-12'); assert.deepStrictEqual(c.conta, { dias_mes: 31, fim_semana: 8, dias_semana: 23, feriados: 1, uteis: 22 }); assert.strictEqual(c.feriados[0].nome, 'Natal');\n// 2026: 01/05 é sexta e 07/09 é segunda; feriado em fim de semana vai para a lista própria (21/04/2029 é sábado)\nc = B.calendarioMes('2029-04'); assert.strictEqual(c.feriadosFimSemana.length, 1); assert.strictEqual(c.feriados.length, 0);\nconsole.log('OK');"));
console.log('ok');
