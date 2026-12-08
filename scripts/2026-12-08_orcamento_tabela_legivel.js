// Propósito: deixa a grade de Despesas/Receitas do Orçamento Anual mais explicativa: leitura em texto de cada linha ("Fixo · R$ 10.000/mês", "Pontual · só em Mai"...),
//   coluna "Perfil" (mini-gráfico dos 12 meses) em linhas, grupos, sub-linhas e total, mapa de calor nas células e marcador ▲▼ quando o valor muda de um mês para o outro (com a explicação no tooltip).
// Entradas: public/app.js, public/styles.css, public/tema-orcamento.css (idempotente). Saídas: os mesmos arquivos alterados.
// Como executar: node scripts/2026-12-08_orcamento_tabela_legivel.js (na raiz do projeto).
const fs = require('fs');
function arq(f) { const s = fs.readFileSync(f, 'utf8'); return { s, eol: s.includes('\r\n') ? '\r\n' : '\n' }; }
let { s, eol } = arq('public/app.js');
if (s.includes('sparkSVG')) { console.log('já aplicado'); process.exit(0); }
const troca = (a, b) => { if (!s.includes(a) || s.split(a).length !== 2) throw new Error('trecho não único/encontrado: ' + a.slice(0, 80)); s = s.replace(a, () => b); };

// --- cabeçalho, grupos, linhas, sub-linhas, rodapé ---
troca('<th class="num orc-tot">Total ${year}</th><th class="orc-share-h">% do total</th>', '<th class="num orc-tot">Total ${year}</th><th class="orc-spark-h" title="Formato do ano: cada barra é um mês">Perfil</th><th class="orc-share-h">% do total</th>');
troca('<strong>${esc(grpTxt(k))}</strong><small>${filhos.length} linha(s)</small></td>', '<strong>${esc(grpTxt(k))}</strong><small data-cnote>${filhos.length} linha(s)</small></td>');
troca('            <td class="num orc-tot" data-ct></td>', '            <td class="num orc-tot" data-ct></td>\n            <td class="orc-spark" data-cspark></td>');
troca('            <td class="num orc-tot" data-rt></td>', '            <td class="num orc-tot" data-rt></td>\n            <td class="orc-spark" data-rspark></td>');
troca('            <td class="num orc-tot">${brl(x.tot)}</td>', '            <td class="num orc-tot">${brl(x.tot)}</td>\n            <td class="orc-spark">${sparkSVG(x.vs, x.cor)}</td>');
troca('<td colspan="${mostraPrev ? 17 : 15}">', '<td colspan="${mostraPrev ? 18 : 16}">');
troca('<td colspan="${mostraPrev ? 18 : 16}"><div class="empty">', '<td colspan="${mostraPrev ? 19 : 17}"><div class="empty">');
troca('<td class="num orc-tot" data-ft></td><td class="orc-share">100%</td>', '<td class="num orc-tot" data-ft></td><td class="orc-spark" data-fspark></td><td class="orc-share">100%</td>');
// rótulo da linha: espaço para a leitura em texto
{
  const linhas = s.split('\n'); const i = linhas.findIndex(l => l.includes('class="orc-c1 orc-cclabel"'));
  if (i < 0 || !linhas[i].trimEnd().endsWith('</td>')) throw new Error('rótulo da linha não encontrado');
  linhas[i] = linhas[i].replace(/<\/td>\s*$/, '<small class="orc-note" data-note></small></td>'); s = linhas.join('\n');
}

// --- funções auxiliares (antes do recalc) ---
const aux = String.raw`  // ---------- leitura da grade: texto explicativo, perfil (mini-gráfico) e marcadores de mudança ----------
  const sparkSVG = (vals, cor) => {
    const mx = Math.max(0, ...vals); if (!mx) return '<span class="orc-spark-nd">—</span>';
    return '<svg viewBox="0 0 72 22" class="orc-spark-svg" aria-hidden="true"' + (cor ? ' style="color:' + cor + '"' : '') + '>' + vals.map((v, i) => {
      const h = v > 0 ? Math.max(2, v / mx * 20) : 0;
      return v > 0 ? '<rect x="' + (i * 6).toFixed(1) + '" y="' + (22 - h).toFixed(1) + '" width="4.5" height="' + h.toFixed(1) + '" rx="1"><title>' + MESES[i] + ': ' + brl(v) + '</title></rect>' : '<rect x="' + (i * 6).toFixed(1) + '" y="20.5" width="4.5" height="1.5" rx=".7" class="z"/>';
    }).join('') + '</svg>';
  };
  const setHTML = (el, h) => { if (el && el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; } };
  const rs = v => 'R$ ' + fmtN(v);
  const leituraLinha = v => {
    const nz = v.map((x, i) => ({ x, i })).filter(a => a.x > 0.004);
    if (!nz.length) return 'Sem valor orçado';
    const mx = Math.max(...v), mn = Math.min(...nz.map(a => a.x)), avg = soma(v) / 12;
    if (nz.length === 1) return 'Pontual · só em ' + MESES[nz[0].i] + ' (' + rs(nz[0].x) + ')';
    if (nz.length <= 6 && mx - mn < mx * 0.005) return nz.length + '× de ' + rs(mx) + ' · ' + nz.map(a => MESES[a.i]).join(', ');
    if (nz.length === 12 && mx - mn < mx * 0.005) return 'Fixo · ' + rs(mx) + '/mês';
    const med = nz.map(a => a.x).sort((a, b) => a - b)[Math.floor(nz.length / 2)], iMx = v.indexOf(mx);
    const partes = ['Média ' + rs(avg) + '/mês'];
    if (mx >= med * 1.8 && nz.length > 2) partes.push('pico em ' + MESES[iMx] + ' (' + rs(mx) + ')');
    else {
      const passos = [];
      for (let i = 1; i < 12; i++) { const p = v[i - 1], x = v[i]; if (p > 0 && x > 0 && Math.abs(x / p - 1) >= 0.03) passos.push((x > p ? '+' : '−') + pct1(Math.abs((x / p - 1) * 100)) + ' em ' + MESES[i]); }
      if (passos.length > 3) partes.push('oscila de ' + rs(mn) + ' a ' + rs(mx));
      else if (passos.length) partes.push(passos.join(' · '));
      if (nz.length < 12) partes.push(nz.length + ' mês(es) com valor');
    }
    return partes.join(' · ');
  };
  // mudança de um mês para o outro (null = sem destaque)
  const mudanca = (v, i) => {
    if (i === 0) return null; const p = v[i - 1], x = v[i];
    if (p <= 0.004 && x > 0.004) return { dir: 'up', txt: 'Começa em ' + MESES[i] + ': ' + brl(x) };
    if (p > 0.004 && x <= 0.004) return { dir: 'down', txt: 'Zera em ' + MESES[i] + ' (era ' + brl(p) + ')' };
    if (p > 0.004) { const d = (x / p - 1) * 100; if (Math.abs(d) >= 5) return { dir: d > 0 ? 'up' : 'down', txt: (d > 0 ? 'Sobe ' : 'Cai ') + pct1(Math.abs(d)) + ' vs ' + MESES[i - 1] + ' (' + (d > 0 ? '+' : '−') + brl(Math.abs(x - p)) + ')' }; }
    return null;
  };

`;
troca('  const painel = t => {', aux + '  const painel = t => {');

// --- recalc: grupos ---
troca("        txt(cr.querySelector('[data-ct]'), brl(ct));",
      "        txt(cr.querySelector('[data-ct]'), brl(ct));\n        setHTML(cr.querySelector('[data-cspark]'), sparkSVG(cm));\n        { const nl2 = grpFilhos(t, k).length, pk = Math.max(...cm); txt(cr.querySelector('[data-cnote]'), nl2 + ' linha(s)' + (ct && pk > 0 ? ' · pico ' + MESES[cm.indexOf(pk)] : '')); }");
// --- recalc: linhas ---
troca("          txt(tr.querySelector('[data-rshare]'), ct ? pct1(s / ct * 100) : '—');",
      "          txt(tr.querySelector('[data-rshare]'), ct ? pct1(s / ct * 100) : '—');\n          setHTML(tr.querySelector('[data-rspark]'), sparkSVG(v));\n          txt(tr.querySelector('[data-note]'), leituraLinha(v));\n          const vmx = Math.max(0, ...v);");
troca("            td.classList.toggle('orc-alt', Math.abs(v[i] - b) > 0.004);",
      "            td.classList.toggle('orc-alt', Math.abs(v[i] - b) > 0.004);\n            td.style.setProperty('--h', vmx ? (v[i] / vmx).toFixed(2) : '0');\n            const mu = mudanca(v, i);\n            td.classList.toggle('orc-mv-up', !!mu && mu.dir === 'up'); td.classList.toggle('orc-mv-dn', !!mu && mu.dir === 'down');\n            if (mu) td.title = mu.txt; else td.removeAttribute('title');");
// --- recalc: rodapé ---
troca("      txt(tabela.querySelector('[data-ft]'), brl(totalT));", "      txt(tabela.querySelector('[data-ft]'), brl(totalT));\n      setHTML(tabela.querySelector('[data-fspark]'), sparkSVG(mT));");
fs.writeFileSync('public/app.js', s.split('\n').join(eol).replace(/\r\r/g, '\r'));

const css = `
/* Orçamento: tabela mais legível (leitura, perfil, calor, marcadores) */
.orc-grid .orc-c1 { min-width: 262px; max-width: 262px; }
.orc-grid td.orc-cclabel { padding-top: 7px; padding-bottom: 7px; }
.orc-grid small.orc-note { display: block; margin-top: 2px; font-size: 11px; line-height: 1.3; font-weight: 400; color: var(--muted, #888); white-space: normal; }
.orc-grid .orc-spark, .orc-grid .orc-spark-h { width: 84px; min-width: 84px; text-align: center; }
.orc-spark-svg { width: 72px; height: 22px; display: block; margin: 0 auto; color: var(--verde-500, #2e7d32); }
.orc-spark-svg rect { fill: currentColor; opacity: .8; } .orc-spark-svg rect.z { opacity: .25; }
.orc-grid[data-type="despesa"] .orc-spark-svg { color: #f9a825; } .orc-grid[data-type="receita"] .orc-spark-svg { color: #2e7d32; }
.orc-grid tr.orc-subrow .orc-spark-svg { opacity: 1; }
.orc-spark-nd { color: var(--muted, #888); opacity: .5; }
.orc-grid td.orc-cel { position: relative; background-image: linear-gradient(color-mix(in srgb, var(--heat, #2e7d32) calc(var(--h, 0) * 16%), transparent), color-mix(in srgb, var(--heat, #2e7d32) calc(var(--h, 0) * 16%), transparent)); }
.orc-grid[data-type="despesa"] td.orc-cel { --heat: #f9a825; } .orc-grid[data-type="receita"] td.orc-cel { --heat: #2e7d32; }
.orc-grid td.orc-mv-up::after, .orc-grid td.orc-mv-dn::after { content: ''; position: absolute; top: 4px; right: 4px; border: 4px solid transparent; pointer-events: none; }
.orc-grid td.orc-mv-up::after { border-bottom-color: #2e7d32; border-top-width: 0; } .orc-grid td.orc-mv-dn::after { border-top-color: #e53935; border-bottom-width: 0; }
.orc-grid[data-type="despesa"] td.orc-mv-up::after { border-bottom-color: #e53935; } .orc-grid[data-type="despesa"] td.orc-mv-dn::after { border-top-color: #2e7d32; }
`;
for (const f of ['public/styles.css', 'public/tema-orcamento.css']) {
  const o = arq(f); if (!o.s.includes('tabela mais legível (leitura, perfil')) fs.writeFileSync(f, o.s + css.split('\n').join(o.eol));
}
console.log('ok');
