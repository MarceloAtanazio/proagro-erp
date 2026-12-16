// Propósito: acrescenta ao módulo public/orcamento-extra.js a análise detalhada de Viáticos (orçado × realizado por mês e por categoria, peso na despesa e no BP, projeção, situação dos comprovantes).
// Entradas: public/orcamento-extra.js. Saídas: arquivo alterado (idempotente). Como executar: node scripts/2026-12-16_orcamento_viaticos_modulo.js
const fs = require('fs');
const f = 'public/orcamento-extra.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
if (!s.includes('viaticosAnalise')) {
  const fn = `
  // Análise detalhada de Viáticos. Orçado = linha "Viáticos" do orçamento (e o detalhamento em sub-categorias, se houver);
  // realizado = mesmo critério da tela Orçado x Realizado (/api/reports/actuals): pagos em Contas a Pagar + comprovado nas viagens.
  function viaticosAnalise(o, nowM, orcD, orcDAno, bpb) {
    const CAT = 'Viáticos', act = o.actuals || null, bp = o.bp || null, rot = o.rotulos || {};
    const orcMes = orcD[CAT] || Array(12).fill(0), orcAno = soma(orcMes);
    const realMes = Array(12).fill(0);
    if (act) (act.despesas || []).filter(a => a.category === CAT && a.month <= nowM).forEach(a => { realMes[a.month - 1] += Number(a.total) || 0; });
    const real = soma(realMes), orcYtd = soma(orcMes.slice(0, nowM));
    if (!orcAno && !real) return null;
    const semAc = t => String(t || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();
    const chaveDe = {}; Object.keys(rot).forEach(k => { chaveDe[semAc(rot[k])] = k; chaveDe[semAc(k)] = k; });
    // orçado por sub-categoria (12 meses) e realizado por categoria de despesa de viagem (12 meses)
    const orcSub = {};
    (o.subs || []).filter(r => r.category === CAT).forEach(r => { (orcSub[r.sub] = orcSub[r.sub] || Array(12).fill(0))[r.month - 1] += Number(r.amount) || 0; });
    const realCat = {};
    if (act && act.viaticos) (act.viaticos.por_categoria || []).filter(r => r.month <= nowM).forEach(r => { (realCat[r.categoria] = realCat[r.categoria] || Array(12).fill(0))[r.month - 1] += Number(r.total) || 0; });
    const usadas = new Set(), categorias = [];
    Object.keys(orcSub).forEach(nome => {
      const chave = chaveDe[semAc(nome)] || null, rm = chave && !usadas.has(chave) && realCat[chave] ? realCat[chave] : Array(12).fill(0); if (chave) usadas.add(chave);
      categorias.push({ cat: nome, orcAno: soma(orcSub[nome]), orc: soma(orcSub[nome].slice(0, nowM)), real: soma(rm), meses: rm });
    });
    Object.keys(realCat).filter(k => !usadas.has(k)).forEach(k => categorias.push({ cat: rot[k] || k, orcAno: 0, orc: 0, real: soma(realCat[k]), meses: realCat[k], semOrcamento: true }));
    // fecha a conta com a linha do orçamento / o realizado total (reembolsos pagos em Contas a Pagar, orçado sem detalhamento)
    const sOrcAno = soma(categorias.map(c => c.orcAno)), sOrc = soma(categorias.map(c => c.orc)), sReal = soma(categorias.map(c => c.real));
    if (Math.abs(orcAno - sOrcAno) > 0.004) categorias.push({ cat: 'Orçado sem detalhamento', orcAno: orcAno - sOrcAno, orc: orcYtd - sOrc, real: 0, meses: Array(12).fill(0), nota: true });
    if (Math.abs(real - sReal) > 0.004) { const rm = realMes.map((v, i) => v - soma(categorias.map(c => c.meses[i]))); categorias.push({ cat: 'Reembolsos pagos (Contas a Pagar)', orcAno: 0, orc: 0, real: real - sReal, meses: rm, nota: true }); }
    categorias.forEach(c => { c.dif = c.real - c.orc; c.pct = c.orc ? c.real / c.orc * 100 : null; c.pctAnoUsado = c.orcAno ? c.real / c.orcAno * 100 : null; });
    categorias.sort((a, b) => (a.nota ? 1 : 0) - (b.nota ? 1 : 0) || b.orcAno - a.orcAno || b.real - a.real);
    let aO = 0, aR = 0;
    const mensal = MESES.map((mes, i) => { aO += orcMes[i]; aR += realMes[i]; const dec = i < nowM; return { mes, orc: orcMes[i], real: dec ? realMes[i] : null, dif: dec ? realMes[i] - orcMes[i] : null, pct: dec && orcMes[i] ? realMes[i] / orcMes[i] * 100 : null, acumOrc: aO, acumReal: dec ? aR : null }; });
    const v = act && act.viaticos ? act.viaticos : null, mediaMes = nowM ? real / nowM : 0, fech = mediaMes * 12;
    const r = {
      orcAno, orcYtd, real, dif: real - orcYtd, pct: orcYtd ? real / orcYtd * 100 : null, pctAnoUsado: orcAno ? real / orcAno * 100 : null,
      pesoDespesa: orcDAno ? orcAno / orcDAno * 100 : null,
      pctBP: bpb ? orcAno / bpb.vendas * 100 : null, pctTeto: bpb && bpb.teto ? orcAno / bpb.teto * 100 : null,
      mediaMes, fechamento: nowM ? fech : null, pctProj: nowM && orcAno ? fech / orcAno * 100 : null, difProj: nowM ? fech - orcAno : null,
      pctVendasReal: bp && Number(bp.vendas_realizadas) > 0 && real ? real / Number(bp.vendas_realizadas) * 100 : null,
      ctx: v ? { comprovado: v.comprovado, reembolsado: v.reembolsado, repassado: v.repassado, aguardando: v.aguardando_comprovacao || null } : null,
      categorias, mensal, nowM, temRealizado: !!act && nowM > 0, detalhado: Object.keys(orcSub).length > 0
    };
    return r;
  }

`;
  const a = "  function orcamentoExtra(o) {";
  if (!s.includes(a)) throw new Error('âncora não encontrada');
  s = s.replace(a, () => fn + a);
  const b = "    // ---------------- Comparativo com o ano anterior (realizado) ----------------";
  if (!s.includes(b)) throw new Error('âncora 2 não encontrada');
  s = s.replace(b, () => "    out.viaticos = viaticosAnalise(o, nowM, orcD, orcDAno, out.bp);\n    if (out.viaticos && out.viaticos.pctProj != null && out.viaticos.pctProj > 100) out.alertas.push(`Viáticos: no ritmo atual, o ano fecharia em ${out.viaticos.pctProj.toFixed(1).replace('.', ',')}% do orçado.`);\n\n" + b);
}
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
