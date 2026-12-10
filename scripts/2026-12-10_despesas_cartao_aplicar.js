// Propósito: reorganiza o cartão "Despesas realizadas sobre as vendas" de Orçado x Realizado em 3 colunas (% / despesas realizadas / folga até o teto) + barra + rodapé, aproveitando o espaço vago.
// Entradas: public/tema-orcado.js, public/tema-orcamento.css, scripts/2026-12-10_despesas_cartao_bloco.txt e .css. Saídas: os dois primeiros alterados.
// Execução: node scripts/2026-12-10_despesas_cartao_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const le = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
edita('public/tema-orcado.js', s => {
  const ini = s.indexOf("        <div class=\"orc-bp-val\">${pReal == null ? '—' : pct2(pReal)}<small>meta: até");
  const fimMarca = "      </article>`;\n    $$('[data-ovr-vend]'";
  const fim = s.indexOf(fimMarca, ini);
  if (ini < 0 || fim < 0) throw new Error('bloco do cartão de despesas não encontrado');
  return s.slice(0, ini) + le('scripts/2026-12-10_despesas_cartao_bloco.txt') + s.slice(fim + "      </article>`;\n".length);
});
edita('public/tema-orcamento.css', s => s + le('scripts/2026-12-10_despesas_cartao.css'));
console.log('ok');
