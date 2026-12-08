// Propósito: melhora a leitura do Orçamento Anual detalhado (Viáticos): seta de recolher na linha, chip "N itens", barra de composição colorida,
//   sub-linhas ordenadas do maior para o menor, com cor, % da linha e destaque de leitura.
// Entradas: public/app.js, public/styles.css, public/tema-orcamento.css (idempotente). Saídas: os mesmos arquivos alterados.
// Como executar: node scripts/2026-12-08_orcamento_subcategorias_visual.js (na raiz do projeto).
const fs = require('fs');
function arq(f) { const s = fs.readFileSync(f, 'utf8'); return { s, eol: s.includes('\r\n') ? '\r\n' : '\n' }; }
let { s, eol } = arq('public/app.js');
if (s.includes('orc-comp')) { console.log('já aplicado'); process.exit(0); }
const troca = (a, b) => { if (!s.includes(a) || s.split(a).length !== 2) throw new Error('trecho não único/encontrado: ' + a.slice(0, 80)); s = s.replace(a, () => b); };

// 1) cores e estado aberto/fechado
troca("  const subDe = (cat, cc) => subs[cat + '\\u0001' + (cc || '')] || null;",
`  const subDe = (cat, cc) => subs[cat + '\\u0001' + (cc || '')] || null;
  const ORC_CORES = ['#2e7d32', '#1e88e5', '#f9a825', '#8e24aa', '#e53935', '#00897b', '#6d4c41', '#546e7a', '#d81b60', '#3949ab'];
  const subAberto = sessionStorage.getItem('orc-sub-aberto') !== '0';
  // sub-categorias de uma linha, da maior para a menor, com total, % da linha e cor estável
  const subLista = (cat, cc) => {
    const o = subDe(cat, cc); if (!o) return [];
    const l = Object.keys(o).map(nm => ({ nm, vs: o[nm], tot: soma(o[nm]) })).sort((a, b) => b.tot - a.tot || a.nm.localeCompare(b.nm));
    const T = l.reduce((q, x) => q + x.tot, 0);
    return l.map((x, i) => ({ ...x, pct: T ? x.tot / T * 100 : 0, cor: ORC_CORES[i % ORC_CORES.length] }));
  };`);

// 2) rótulo da linha: seta + chip
troca("${esc(grupo === 'cat' ? ccLabel(fl.cc) : fl.cat)}${t === 'despesa' && subDe(fl.cat, fl.cc) ? ` <small class=\"orc-detn\">detalhado em ${Object.keys(subDe(fl.cat, fl.cc)).length} item(ns)</small>` : ''}</td>",
      "${t === 'despesa' && subDe(fl.cat, fl.cc) ? `<button type=\"button\" class=\"orc-tg orc-tg-sub\" data-orc-subtg aria-expanded=\"${subAberto}\" title=\"Recolher / expandir as sub-categorias\">${subAberto ? '▾' : '▸'}</button>` : ''}${esc(grupo === 'cat' ? ccLabel(fl.cc) : fl.cat)}${t === 'despesa' && subDe(fl.cat, fl.cc) ? ` <span class=\"orc-chip\" title=\"Linha detalhada em sub-categorias\">${Object.keys(subDe(fl.cat, fl.cc)).length} itens</span>` : ''}</td>");

// 3) botão
troca(">Detalhar</button>` : ''}", ">${subDe(fl.cat, fl.cc) ? 'Editar detalhe' : 'Detalhar'}</button>` : ''}");

// 4) sub-linhas novas (composição + itens ordenados)
const ini = s.indexOf("          ${t === 'despesa' && subDe(fl.cat, fl.cc) ? Object.keys(subDe(fl.cat, fl.cc)).map(nm => {");
const fimMarca = "</tr>`; }).join('') : ''}`).join('')}`;";
const fim = s.indexOf(fimMarca, ini);
if (ini < 0 || fim < 0) throw new Error('bloco das sub-linhas não encontrado');
const novo = `          \${t === 'despesa' && subDe(fl.cat, fl.cc) ? (() => { const L = subLista(fl.cat, fl.cc), so = esc(fl.cat + '\\u0001' + fl.cc), cls = 'orc-subrow' + (subAberto ? '' : ' orc-sub-fechada'); return \`
          <tr class="\${cls} orc-subcomp" data-grp="\${esc(k)}" data-subof="\${so}">
            <td class="orc-c1 orc-sublabel"><span class="orc-subtit">Composição</span></td>
            <td colspan="\${mostraPrev ? 17 : 15}">
              <div class="orc-comp" role="img" aria-label="Composição de \${esc(fl.cat)} por sub-categoria">\${L.map(x => \`<i style="width:\${x.pct.toFixed(2)}%;background:\${x.cor}" title="\${esc(x.nm)}: \${pct1(x.pct)}"></i>\`).join('')}</div>
              <div class="orc-comp-leg">\${L.map(x => \`<span><b style="background:\${x.cor}"></b>\${esc(x.nm)} <em>\${pct1(x.pct)}</em></span>\`).join('')}</div>
            </td>
          </tr>
          \${L.map(x => \`
          <tr class="\${cls}" data-grp="\${esc(k)}" data-subof="\${so}">
            <td class="orc-c1 orc-sublabel"><i class="orc-dot" style="background:\${x.cor}"></i>\${esc(x.nm)}</td>
            \${x.vs.map(v => \`<td class="num orc-subcel\${v ? '' : ' orc-zero'}">\${fmtN(v)}</td>\`).join('')}
            <td class="num orc-tot">\${brl(x.tot)}</td>
            <td class="orc-share"><div class="orc-bar"><i style="width:\${x.pct.toFixed(1)}%;background:\${x.cor}"></i></div><span>\${pct1(x.pct)}</span></td>
            \${mostraPrev ? '<td></td><td></td>' : ''}
            <td></td>
          </tr>\`).join('')}\`; })() : ''}\`).join('')}\`;`;
s = s.slice(0, ini) + novo + s.slice(fim + fimMarca.length);

// 5) alternar sub-linhas
troca("  c.querySelectorAll('[data-tg]').forEach(g => g.onclick = () => {",
`  c.querySelectorAll('[data-orc-subtg]').forEach(b => b.onclick = () => {
    const fecha = b.getAttribute('aria-expanded') === 'true';
    sessionStorage.setItem('orc-sub-aberto', fecha ? '0' : '1');
    c.querySelectorAll('[data-orc-subtg]').forEach(x => { x.setAttribute('aria-expanded', String(!fecha)); x.textContent = fecha ? '▸' : '▾'; });
    c.querySelectorAll('tr.orc-subrow').forEach(tr => tr.classList.toggle('orc-sub-fechada', fecha));
  });
  c.querySelectorAll('[data-tg]').forEach(g => g.onclick = () => {`);
fs.writeFileSync('public/app.js', s.split('\n').join(eol).replace(/\r\r/g, '\r'));

// CSS
const css = `
/* Orçamento: leitura do detalhamento (barra de composição, cores, sub-linhas) */
.orc-grid td.orc-sublabel { padding-left: 46px !important; position: relative; }
.orc-grid tr.orc-subrow td { font-size: 12.5px; color: var(--ink-2); background: color-mix(in srgb, var(--verde-500, #2e7d32) 3%, var(--card, #fff)); }
.orc-grid tr.orc-subrow td.orc-c1 { background: color-mix(in srgb, var(--verde-500, #2e7d32) 3%, var(--card, #fff)); box-shadow: inset 3px 0 0 color-mix(in srgb, var(--verde-500, #2e7d32) 55%, transparent), 1px 0 0 var(--line, #ddd); }
.orc-grid tr.orc-subrow:hover td { background: color-mix(in srgb, var(--verde-500, #2e7d32) 8%, var(--card, #fff)); }
.orc-grid tr.orc-subrow .orc-tot { color: var(--ink, inherit); }
.orc-grid td.orc-zero { opacity: .35; }
.orc-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 8px; vertical-align: middle; }
.orc-chip { display: inline-block; margin-left: 6px; padding: 1px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 600; letter-spacing: .02em; color: var(--verde-700, #1b5e20); background: color-mix(in srgb, var(--verde-500, #2e7d32) 14%, transparent); vertical-align: middle; }
.orc-grid .orc-tg-sub { border: 0; background: transparent; cursor: pointer; padding: 0 6px 0 0; margin-left: -4px; font-size: 13px; color: var(--muted); }
.orc-subtit { font-size: 10.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.orc-comp { display: flex; height: 14px; border-radius: 999px; overflow: hidden; background: color-mix(in srgb, var(--muted, #888) 18%, transparent); }
.orc-comp i { display: block; height: 100%; min-width: 2px; }
.orc-comp i + i { box-shadow: -1px 0 0 var(--card, #fff); }
.orc-comp-leg { display: flex; flex-wrap: wrap; gap: 6px 18px; margin-top: 8px; font-size: 12px; color: var(--ink-2); }
.orc-comp-leg span { white-space: nowrap; }
.orc-comp-leg b { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; vertical-align: -1px; }
.orc-comp-leg em { font-style: normal; font-weight: 700; color: var(--ink, inherit); margin-left: 2px; }
.orc-grid tr.orc-sub-fechada { display: none; }
`;
for (const f of ['public/styles.css', 'public/tema-orcamento.css']) {
  const o = arq(f); if (!o.s.includes('barra de composição, cores, sub-linhas')) fs.writeFileSync(f, o.s + css.split('\n').join(o.eol));
}
console.log('ok');
