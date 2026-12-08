// Propósito: cria a aba "Visão executiva" no Orçamento Anual: manchete em texto, gráfico mensal (receita x despesa + resultado acumulado), para onde vai o orçamento (centro de custo e categoria, com Pareto),
//   crescimento vs ano anterior, composição de Viáticos e pontos de atenção automáticos. Tudo recalculado a cada digitação.
// Entradas: public/app.js, public/styles.css, public/tema-orcamento.css (idempotente). Saídas: os mesmos arquivos alterados.
// Como executar: node scripts/2026-12-08_orcamento_visao_executiva.js (na raiz do projeto).
const fs = require('fs');
function arq(f) { const s = fs.readFileSync(f, 'utf8'); return { s, eol: s.includes('\r\n') ? '\r\n' : '\n' }; }
let { s, eol } = arq('public/app.js');
if (s.includes('orcExecHTML')) { console.log('já aplicado'); process.exit(0); }
const troca = (a, b) => { if (!s.includes(a) || s.split(a).length !== 2) throw new Error('trecho não único/encontrado: ' + a.slice(0, 80)); s = s.replace(a, () => b); };

troca("const aba = ['despesa', 'receita', 'resultado'].includes(sessionStorage.getItem('orc-aba')) ? sessionStorage.getItem('orc-aba') : 'despesa';",
      "const aba = ['exec', 'despesa', 'receita', 'resultado'].includes(sessionStorage.getItem('orc-aba')) ? sessionStorage.getItem('orc-aba') : 'exec';");
troca("      <button type=\"button\" data-aba=\"despesa\" aria-pressed=\"${aba === 'despesa'}\">",
      "      <button type=\"button\" data-aba=\"exec\" aria-pressed=\"${aba === 'exec'}\">Visão executiva</button>\n      <button type=\"button\" data-aba=\"despesa\" aria-pressed=\"${aba === 'despesa'}\">");
troca("    ${painel('despesa')}\n    ${painel('receita')}",
      "    <section class=\"orc-painel\" data-painel=\"exec\" ${aba === 'exec' ? '' : 'hidden'}><div id=\"orc-exec\"></div></section>\n    ${painel('despesa')}\n    ${painel('receita')}");

const funcao = String.raw`  // ---------- Visão executiva ----------
  const orcExecHTML = x => {
    const { R, D, res, ac, tR, tD, tRes } = x;
    if (!tD && !tR) return '<div class="empty">Ainda não há valores orçados em ' + year + '. Preencha as abas Despesas e Receitas ou use "Copiar de ' + (year - 1) + '…".</div>';
    const cats = catsOrd('despesa').map(k => ({ k, v: soma(catMeses('despesa', k)) })).filter(a => a.v > 0);
    const ccMap = {}; Object.keys(st.despesa).forEach(cat => Object.keys(st.despesa[cat]).forEach(cc => { ccMap[cc] = (ccMap[cc] || 0) + soma(st.despesa[cat][cc]); }));
    const ccs = Object.entries(ccMap).map(([k, v]) => ({ k: ccLabel(k), v })).filter(a => a.v > 0).sort((a, b) => b.v - a.v);
    const pvD = prev.ok ? soma(Object.values(prev.despesa)) : 0;
    const top = cats[0];
    const fmtV = v => brl(v);
    const sgn = v => (v < 0 ? '−' : '+');

    // manchete
    const manchete = 'Em <b>' + year + '</b> o plano prevê gastar <b>' + fmtV(tD) + '</b> (' + fmtV(tD / 12) + ' por mês) para uma receita de <b>' + fmtV(tR) + '</b>: ' +
      (tRes >= 0 ? 'sobra de <b class="orc-bom">' : 'déficit de <b class="orc-ruim">') + fmtV(Math.abs(tRes)) + '</b>' + (tR ? ' (margem ' + pct1(tRes / tR * 100) + ')' : '') + '. ' +
      (top && tD ? '<b>' + esc(top.k) + '</b> sozinha pesa ' + pct1(top.v / tD * 100) + ' das despesas. ' : '') +
      (pvD ? 'O gasto planejado ' + (tD >= pvD ? 'cresce' : 'cai') + ' <b class="' + (tD >= pvD ? 'orc-ruim' : 'orc-bom') + '">' + pct1(Math.abs((tD / pvD - 1) * 100)) + '</b> sobre o realizado de ' + (year - 1) + ' (' + fmtV(pvD) + ').' : '');

    // gráfico mensal
    const W = 960, H = 260, pl = 6, pr = 6, pt = 22, pb = 34, gw = (W - pl - pr) / 12, maxV = Math.max(1, ...R, ...D);
    const y = v => pt + (H - pt - pb) * (1 - v / maxV);
    const lo = Math.min(0, ...ac), hi = Math.max(0, ...ac), ya = v => pt + (H - pt - pb) * (1 - (v - lo) / ((hi - lo) || 1));
    const iPico = D.indexOf(Math.max(...D));
    const barras = MESES.map((m, i) => {
      const x0 = pl + i * gw, bw = gw * 0.3, xr = x0 + gw * 0.17, xd = xr + bw + 3;
      return '<g><title>' + m + ': receitas ' + fmtV(R[i]) + ' · despesas ' + fmtV(D[i]) + ' · resultado ' + fmtV(res[i]) + '</title>' +
        '<rect x="' + xr.toFixed(1) + '" y="' + y(R[i]).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0, H - pb - y(R[i])).toFixed(1) + '" rx="3" class="ex-r"/>' +
        '<rect x="' + xd.toFixed(1) + '" y="' + y(D[i]).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0, H - pb - y(D[i])).toFixed(1) + '" rx="3" class="ex-d' + (i === iPico && tD ? ' pico' : '') + '"/>' +
        '<text x="' + (x0 + gw / 2).toFixed(1) + '" y="' + (H - pb + 16) + '" class="ex-m">' + m + '</text>' +
        '<text x="' + (x0 + gw / 2).toFixed(1) + '" y="' + (H - pb + 29) + '" class="ex-rs ' + (res[i] < -0.004 ? 'neg' : 'pos') + '">' + (Math.abs(res[i]) < 0.5 ? '—' : sgn(res[i]) + brlK(Math.abs(res[i]))) + '</text></g>';
    }).join('');
    const pontos = ac.map((v, i) => (pl + i * gw + gw / 2).toFixed(1) + ',' + ya(v).toFixed(1)).join(' ');
    const zero = lo < 0 ? '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + ya(0).toFixed(1) + '" y2="' + ya(0).toFixed(1) + '" class="ex-zero"/>' : '';
    const grafico = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="orc-ex-svg" role="img" aria-label="Receitas, despesas e resultado acumulado mês a mês">' +
      '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + (H - pb) + '" y2="' + (H - pb) + '" class="ex-base"/>' + barras + zero +
      '<polyline points="' + pontos + '" class="ex-ac"/>' + ac.map((v, i) => '<circle cx="' + (pl + i * gw + gw / 2).toFixed(1) + '" cy="' + ya(v).toFixed(1) + '" r="3" class="ex-acp"><title>Resultado acumulado até ' + MESES[i] + ': ' + fmtV(v) + '</title></circle>').join('') +
      (tD ? '<text x="' + (pl + iPico * gw + gw / 2).toFixed(1) + '" y="' + Math.max(12, y(D[iPico]) - 6).toFixed(1) + '" class="ex-pico">pico</text>' : '') + '</svg>';

    // rankings
    const ranking = (lista, total, comDelta) => {
      const maxSh = Math.max(1, ...lista.map(a => a.v / (total || 1) * 100));
      let cum = 0, marcou = false;
      return lista.map(a => {
        const sh = total ? a.v / total * 100 : 0; cum += sh;
        const pv = comDelta ? prev.despesa[a.k] || 0 : 0, d = pv > 0 ? (a.v / pv - 1) * 100 : null;
        const badge = !comDelta || !prev.ok ? '' : d == null ? '<span class="orc-ex-d novo" title="Sem realizado em ' + (year - 1) + '">novo</span>' : '<span class="orc-ex-d ' + (d > 0.05 ? 'up' : d < -0.05 ? 'down' : '') + '" title="vs realizado ' + (year - 1) + ': ' + fmtV(pv) + '">' + (Math.abs(d) < 0.05 ? '=' : sgn(d) + pct1(Math.abs(d))) + '</span>';
        const marca = !marcou && cum >= 80 ? (marcou = true, '<div class="orc-ex-p80">80% do gasto está nas linhas acima</div>') : '';
        return '<div class="orc-ex-row"><span class="orc-ex-n" title="' + esc(a.k) + '">' + esc(a.k) + '</span><span class="orc-ex-b"><i style="width:' + (sh / maxSh * 100).toFixed(1) + '%"></i></span><b>' + fmtV(a.v) + '</b><em>' + pct1(sh) + '</em>' + badge + '</div>' + marca;
      }).join('');
    };
    const catTop = cats.slice(0, 8), catResto = cats.slice(8);
    const listaCats = catResto.length ? catTop.concat([{ k: 'Demais ' + catResto.length + ' categorias', v: soma(catResto.map(a => a.v)) }]) : catTop;

    // crescimento vs ano anterior
    let mov = '';
    if (prev.ok) {
      const ks = [...new Set([...Object.keys(prev.despesa), ...cats.map(a => a.k)])];
      const L = ks.map(k => { const p = prev.despesa[k] || 0, v = (cats.find(a => a.k === k) || { v: 0 }).v; return { k, p, v, dif: v - p }; }).filter(a => Math.abs(a.dif) > 0.5).sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif)).slice(0, 8);
      const mx = Math.max(1, ...L.map(a => Math.abs(a.dif)));
      mov = L.length ? L.map(a => '<div class="orc-ex-mv"><span class="orc-ex-n" title="' + esc(a.k) + '">' + esc(a.k) + '</span><span class="orc-ex-dv"><u></u>' +
        '<i class="' + (a.dif > 0 ? 'up' : 'down') + '" style="' + (a.dif > 0 ? 'left:50%;' : 'right:50%;') + 'width:' + (Math.abs(a.dif) / mx * 50).toFixed(1) + '%"></i></span>' +
        '<b class="' + (a.dif > 0 ? 'orc-ruim' : 'orc-bom') + '">' + sgn(a.dif) + fmtV(Math.abs(a.dif)) + '</b><small>' + (a.p ? fmtV(a.p) : '—') + ' → ' + (a.v ? fmtV(a.v) : '—') + '</small></div>').join('')
        : '<div class="orc-ex-vazio">Sem variações em relação ao realizado de ' + (year - 1) + '.</div>';
    }

    // Viáticos por sub-categoria
    let viat = '';
    const vs = {}; Object.keys(subs).filter(k => k.startsWith('Viáticos\u0001')).forEach(k => Object.entries(subs[k]).forEach(([nm, v]) => { vs[nm] = (vs[nm] || 0) + soma(v); }));
    const vl = Object.entries(vs).map(([nm, v]) => ({ nm, v })).filter(a => a.v > 0).sort((a, b) => b.v - a.v), vt = soma(vl.map(a => a.v));
    if (vt) viat = '<section class="orc-ex-card"><h4>Viáticos por sub-categoria <small>' + fmtV(vt) + '</small></h4><div class="orc-comp">' + vl.map((a, i) => '<i style="width:' + (a.v / vt * 100).toFixed(2) + '%;background:' + ORC_CORES[i % ORC_CORES.length] + '" title="' + esc(a.nm) + ': ' + pct1(a.v / vt * 100) + '"></i>').join('') + '</div>' +
      '<div class="orc-comp-leg">' + vl.map((a, i) => '<span><b style="background:' + ORC_CORES[i % ORC_CORES.length] + '"></b>' + esc(a.nm) + ' <em>' + pct1(a.v / vt * 100) + '</em> · ' + fmtV(a.v) + '</span>').join('') + '</div></section>';

    // pontos de atenção
    const at = [];
    if (x.estadoBP === 'late' || x.estadoBP === 'warn') at.push(['late', 'Despesas em ' + pct1(x.pctBP) + ' do Business Plan, ' + (x.estadoBP === 'late' ? 'acima' : 'até 10% acima') + ' da meta de ' + pct1(x.meta) + ' (excesso de ' + fmtV(Math.abs(x.folga)) + ').']);
    else if (x.estadoBP === '') at.push(['info', 'Business Plan não informado: sem ele não dá para medir as despesas contra a meta.']);
    const neg = MESES.filter((m, i) => res[i] < -0.004);
    if (neg.length) at.push(['late', neg.length + ' mês(es) com resultado negativo: ' + neg.join(', ') + '.']);
    for (let i = 1, n = 0; i < 12 && n < 3; i++) {
      if (D[i] > D[i - 1] * 1.25 && D[i] - D[i - 1] > tD * 0.04) {
        const dif = cats.map(a => ({ k: a.k, d: catMeses('despesa', a.k)[i] - catMeses('despesa', a.k)[i - 1] })).sort((a, b) => b.d - a.d)[0];
        at.push(['warn', 'Em ' + MESES[i] + ' as despesas sobem ' + (D[i - 1] ? pct1((D[i] / D[i - 1] - 1) * 100) : '—') + ' sobre ' + MESES[i - 1] + ' (+' + fmtV(D[i] - D[i - 1]) + ')' + (dif && dif.d > 0 ? ', principalmente por ' + esc(dif.k) + '.' : '.')]); n++;
      }
    }
    if (prev.ok) {
      cats.filter(a => prev.despesa[a.k] > 0 && a.v / prev.despesa[a.k] > 1.3 && a.v - prev.despesa[a.k] > 10000).slice(0, 3)
        .forEach(a => at.push(['warn', esc(a.k) + ' cresce ' + pct1((a.v / prev.despesa[a.k] - 1) * 100) + ' sobre ' + (year - 1) + ' (+' + fmtV(a.v - prev.despesa[a.k]) + ').']));
      const semOrc = Object.keys(prev.despesa).filter(k => prev.despesa[k] > 0 && !st.despesa[k]);
      if (semOrc.length) at.push(['warn', 'Teve gasto em ' + (year - 1) + ' e não está orçada: ' + semOrc.slice(0, 4).map(esc).join(', ') + (semOrc.length > 4 ? ' e mais ' + (semOrc.length - 4) : '') + '.']);
    }
    if (top && tD && top.v / tD > 0.5) at.push(['info', 'Concentração: ' + esc(top.k) + ' representa ' + pct1(top.v / tD * 100) + ' do orçamento de despesas; pequenas variações nela mexem no total.']);
    const vazias = ['despesa', 'receita'].reduce((q, t) => q + Object.keys(st[t]).reduce((z, k) => z + Object.values(st[t][k]).filter(v => !soma(v)).length, 0), 0);
    if (vazias) at.push(['info', vazias + ' linha(s) sem nenhum valor orçado.']);
    const atencao = at.length ? at.map(([t, m]) => '<li class="' + t + '"><i></i><span>' + m + '</span></li>').join('') : '<li class="ok"><i></i><span>Nenhum ponto de atenção: o plano está equilibrado nos critérios acompanhados.</span></li>';

    return '<div class="orc-ex-manchete">' + manchete + '</div>' +
      '<section class="orc-ex-card orc-ex-wide"><h4>Mês a mês <small><span class="lg r"></span>receitas <span class="lg d"></span>despesas <span class="lg a"></span>resultado acumulado</small></h4>' + grafico + '<p class="orc-ex-nota">Abaixo de cada mês: resultado do mês (receitas − despesas). A linha mostra o resultado acumulado no ano.</p></section>' +
      '<div class="orc-ex-grid">' +
      '<section class="orc-ex-card"><h4>Para onde vai o orçamento <small>por centro de custo</small></h4>' + ranking(ccs, tD, false) + '</section>' +
      '<section class="orc-ex-card"><h4>Maiores categorias <small>' + (prev.ok ? 'com variação vs ' + (year - 1) : 'do orçamento de despesas') + '</small></h4>' + ranking(listaCats, tD, true) + '</section>' +
      (prev.ok ? '<section class="orc-ex-card"><h4>Quem mais mudou <small>realizado ' + (year - 1) + ' → orçado ' + year + '</small></h4>' + mov + '</section>' : '') +
      '<section class="orc-ex-card"><h4>Pontos de atenção</h4><ul class="orc-ex-at">' + atencao + '</ul></section>' +
      '</div>' + viat;
  };
  const brlK = v => { const a = Math.abs(v); return a >= 1e6 ? (a / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi' : a >= 1e3 ? Math.round(a / 1e3).toLocaleString('pt-BR') + ' mil' : Math.round(a).toLocaleString('pt-BR'); };

`;
troca("  function recalc() {\n    const tot = {};", funcao + "  function recalc() {\n    const tot = {};");
troca("    // ---- barra de alterações não salvas ----",
      "    c.querySelector('#orc-exec').innerHTML = orcExecHTML({ R, D, res, ac, tR, tD, tRes, pctBP, meta, estadoBP, folga });\n\n    // ---- barra de alterações não salvas ----");
fs.writeFileSync('public/app.js', s.split('\n').join(eol).replace(/\r\r/g, '\r'));

const css = `
/* Orçamento: Visão executiva */
.orc-ex-manchete { font-size: 15.5px; line-height: 1.6; padding: 18px 22px; margin-bottom: 14px; border-radius: 18px; border: 1px solid var(--line, #ddd); background: linear-gradient(135deg, color-mix(in srgb, var(--verde-500, #2e7d32) 9%, var(--card, #fff)), var(--card, #fff) 70%); color: var(--ink-2, inherit); }
.orc-ex-manchete b { color: var(--ink, inherit); }
.orc-ex-card { background: var(--card, #fff); border: 1px solid var(--line, #ddd); border-radius: 18px; padding: 18px 20px; min-width: 0; }
.orc-ex-card h4 { margin: 0 0 12px; font-size: 14px; display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.orc-ex-card h4 small { font-weight: 500; font-size: 11.5px; color: var(--muted, #888); }
.orc-ex-wide { margin-bottom: 14px; }
.orc-ex-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-bottom: 14px; }
@media (max-width: 1000px) { .orc-ex-grid { grid-template-columns: 1fr; } }
.orc-ex-svg { width: 100%; height: auto; display: block; }
.orc-ex-svg .ex-r { fill: #2e7d32; } .orc-ex-svg .ex-d { fill: #f9a825; } .orc-ex-svg .ex-d.pico { fill: #e53935; }
.orc-ex-svg .ex-base { stroke: var(--line, #ccc); } .orc-ex-svg .ex-zero { stroke: var(--muted, #999); stroke-dasharray: 4 4; opacity: .6; }
.orc-ex-svg .ex-ac { fill: none; stroke: #1e88e5; stroke-width: 2.2; } .orc-ex-svg .ex-acp { fill: #1e88e5; }
.orc-ex-svg text { font-size: 11px; fill: var(--muted, #888); text-anchor: middle; }
.orc-ex-svg .ex-m { font-weight: 600; } .orc-ex-svg .ex-rs { font-size: 10px; } .orc-ex-svg .ex-rs.neg { fill: #e53935; } .orc-ex-svg .ex-rs.pos { fill: #2e7d32; }
.orc-ex-svg .ex-pico { fill: #e53935; font-weight: 700; }
.orc-ex-nota { margin: 6px 0 0; font-size: 11.5px; color: var(--muted, #888); }
.lg { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin: 0 4px 0 10px; } .lg.r { background: #2e7d32; } .lg.d { background: #f9a825; } .lg.a { background: #1e88e5; }
.orc-ex-row { display: grid; grid-template-columns: minmax(90px, 1.3fr) minmax(60px, 1fr) auto 52px auto; gap: 10px; align-items: center; padding: 6px 0; font-size: 13px; }
.orc-ex-n { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.orc-ex-b { height: 8px; border-radius: 999px; background: color-mix(in srgb, var(--muted, #888) 16%, transparent); overflow: hidden; }
.orc-ex-b i { display: block; height: 100%; border-radius: 999px; background: var(--verde-500, #2e7d32); }
.orc-ex-row b { font-variant-numeric: tabular-nums; text-align: right; } .orc-ex-row em { font-style: normal; color: var(--muted, #888); text-align: right; font-variant-numeric: tabular-nums; }
.orc-ex-d { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: color-mix(in srgb, var(--muted, #888) 14%, transparent); min-width: 54px; text-align: center; }
.orc-ex-d.up { color: #c62828; background: color-mix(in srgb, #e53935 12%, transparent); } .orc-ex-d.down { color: #2e7d32; background: color-mix(in srgb, #2e7d32 12%, transparent); } .orc-ex-d.novo { color: #1e88e5; background: color-mix(in srgb, #1e88e5 12%, transparent); }
.orc-ex-p80 { font-size: 10.5px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted, #888); border-top: 1px dashed var(--line, #ccc); margin: 4px 0; padding-top: 4px; }
.orc-ex-mv { display: grid; grid-template-columns: minmax(90px, 1.1fr) 1.2fr auto; grid-template-areas: "n bar v" "n bar s"; gap: 0 12px; align-items: center; padding: 6px 0; font-size: 13px; }
.orc-ex-mv .orc-ex-n { grid-area: n; } .orc-ex-mv .orc-ex-dv { grid-area: bar; } .orc-ex-mv b { grid-area: v; text-align: right; font-variant-numeric: tabular-nums; } .orc-ex-mv small { grid-area: s; text-align: right; color: var(--muted, #888); font-size: 11px; }
.orc-ex-dv { position: relative; height: 10px; border-radius: 999px; background: color-mix(in srgb, var(--muted, #888) 12%, transparent); }
.orc-ex-dv u { position: absolute; left: 50%; top: -3px; bottom: -3px; width: 1px; background: var(--muted, #888); opacity: .6; }
.orc-ex-dv i { position: absolute; top: 0; bottom: 0; border-radius: 999px; } .orc-ex-dv i.up { background: #e53935; } .orc-ex-dv i.down { background: #2e7d32; }
.orc-ex-at { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.orc-ex-at li { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; line-height: 1.45; padding: 9px 12px; border-radius: 12px; background: color-mix(in srgb, var(--muted, #888) 8%, transparent); }
.orc-ex-at li i { flex: none; width: 9px; height: 9px; border-radius: 50%; margin-top: 5px; background: var(--muted, #888); }
.orc-ex-at li.late i { background: #e53935; } .orc-ex-at li.warn i { background: #f9a825; } .orc-ex-at li.ok i { background: #2e7d32; } .orc-ex-at li.info i { background: #1e88e5; }
.orc-ex-vazio { font-size: 13px; color: var(--muted, #888); }
`;
for (const f of ['public/styles.css', 'public/tema-orcamento.css']) {
  const o = arq(f); if (!o.s.includes('Orçamento: Visão executiva')) fs.writeFileSync(f, o.s + css.split('\n').join(o.eol));
}
console.log('ok');
