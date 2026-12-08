// Propósito: remove a coluna "Perfil" (mini-gráfico) do Orçamento Anual; evita corte de números nas células e do texto do cabeçalho de grupo.
// Entradas: public/app.js, public/styles.css, public/tema-orcamento.css (relativos à raiz do repo).
// Saídas: os mesmos arquivos alterados.
// Execução: node scripts/2026-12-08_orcamento_remove_perfil.js (na raiz do repo)
const fs = require('fs');
function ed(f, fn) { let s = fs.readFileSync(f, 'utf8'); const o = s; s = fn(s); if (s === o) console.log('SEM MUDANCA', f); fs.writeFileSync(f, s); }
ed('public/app.js', s => s
  .replace(/<th class="orc-spark-h"[^>]*>Perfil<\/th>/, '')
  .replace(/\s*<td class="orc-spark" data-cspark><\/td>/, '')
  .replace(/\s*<td class="orc-spark" data-rspark><\/td>/, '')
  .replace(/\s*<td class="orc-spark">\$\{sparkSVG\(x\.vs, x\.cor\)\}<\/td>/, '')
  .replace('<td class="orc-spark" data-fspark></td>', '')
  .replace(/\s*setHTML\(cr\.querySelector\('\[data-cspark\]'\), sparkSVG\(cm\)\);/, '')
  .replace(/\s*setHTML\(tr\.querySelector\('\[data-rspark\]'\), sparkSVG\(v\)\);/, '')
  .replace(/\s*setHTML\(tabela\.querySelector\('\[data-fspark\]'\), sparkSVG\(mT\)\);/, '')
  .replace('mostraPrev ? 18 : 16', 'mostraPrev ? 17 : 15')
  .replace('mostraPrev ? 19 : 17', 'mostraPrev ? 18 : 16'));
const css = `
/* Orçamento: células de mês sem corte e cabeçalho de grupo legível */
.orc-grid th.num, .orc-grid td.num { min-width: 86px; }
.orc-grid tr.orc-cat td.orc-c1 small { display: block; margin-top: 1px; white-space: normal; font-weight: 400; font-size: 11px; color: var(--muted, #888); }
`;
for (const f of ['public/styles.css', 'public/tema-orcamento.css']) ed(f, s => s.replace(/^\.orc-grid \.orc-spark, \.orc-grid \.orc-spark-h \{[^\n]*\n/m, '') + css);
