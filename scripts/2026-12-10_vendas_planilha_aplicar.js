// Propósito: aplica a importação da planilha gestao_propostas.xlsx em "Atualizar vendas" (Orçado x Realizado): API (detalhe por mês), tela, CSS e carga do script do leitor.
// Entradas: api/index.js, public/tema-orcado.js, public/tema-orcamento.css, public/index.html e os blocos scripts/2026-12-10_vendas_planilha_*.txt|css.
// Saídas: os mesmos arquivos alterados. Execução: node scripts/2026-12-10_vendas_planilha_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const le = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 70)); return s.replace(a, () => b); };
const entre = (s, ini, fimMarca, novo, incluiFim) => {
  const i = s.indexOf(ini); if (i < 0) throw new Error('início não encontrado: ' + ini.slice(0, 60));
  const j = s.indexOf(fimMarca, i + 5); if (j < 0) throw new Error('fim não encontrado: ' + fimMarca.slice(0, 60));
  return s.slice(0, i) + novo + s.slice(incluiFim ? j + fimMarca.length : j);
};

edita('api/index.js', s => {
  s = entre(s, "  let r;\n  try { r = (await query('SELECT vendas_previstas, meta_pct, observacao, updated_at, vendas_realizadas", 'vendas_realizadas_ate: null });\n}));\n', le('scripts/2026-12-10_vendas_planilha_api_get.txt'), true);
  s = entre(s, "app.put('/api/budgets/:year/bp/vendas-realizadas'", '\n}));\n', le('scripts/2026-12-10_vendas_planilha_api_put.txt').replace(/\n$/, ''), true);
  return s;
});

edita('public/tema-orcado.js', s => {
  s = entre(s, '  // Vendas realizadas do ano até o momento (digitadas à mão).', '  function mensal(O, a, sec) {', le('scripts/2026-12-10_vendas_planilha_front.txt'), false);
  s = troca(s, "<small>${temReal ? 'acumulado do ano' : 'acumulado do ano até hoje'}</small>", "<small>${temReal ? (bp.vendas_realizadas_qtd ? bp.vendas_realizadas_qtd + ' apólices emitidas' : 'acumulado do ano') : 'acumulado do ano até hoje'}</small>");
  s = troca(s, "${bp.observacao ? ` · ${E(bp.observacao)}` : ''}</div>\n      </article>\n      <article class=\"orc-bpc orc-bp-pct", "${bp.observacao ? ` · ${E(bp.observacao)}` : ''}${temReal && bp.vendas_meses ? ' <button class=\"btn sm\" data-ovr-meses type=\"button\">Vendas por mês</button>' : ''}</div>\n      </article>\n      <article class=\"orc-bpc orc-bp-pct");
  s = troca(s, "    $$('[data-ovr-vend]', alvo).forEach(b => clique(b, () => vendasModal(O, bp, sec, tReal, orcAno)));\n", "    $$('[data-ovr-vend]', alvo).forEach(b => clique(b, () => vendasModal(O, bp, sec, tReal, orcAno)));\n    $$('[data-ovr-meses]', alvo).forEach(b => clique(b, () => mesesModal(O, bp)));\n");
  return s;
});

edita('public/tema-orcamento.css', s => s + le('scripts/2026-12-10_vendas_planilha.css'));
edita('public/index.html', s => troca(s, '  <script src="/tema-orcado.js"></script>', '  <script src="/vendas-planilha.js"></script>\n  <script src="/tema-orcado.js"></script>'));
console.log('ok');
