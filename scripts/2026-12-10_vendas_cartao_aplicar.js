// Propósito: redesenha o cartão de vendas de Orçado x Realizado (previsto × realizado × resultado em 3 colunas + barra de atingimento).
// Entradas: public/tema-orcado.js, public/tema-orcamento.css, scripts/2026-12-10_vendas_cartao_bloco.txt e scripts/2026-12-10_vendas_cartao.css.
// Saídas: tema-orcado.js e tema-orcamento.css alterados. Execução: node scripts/2026-12-10_vendas_cartao_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const bloco = fs.readFileSync('scripts/2026-12-10_vendas_cartao_bloco.txt', 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync('scripts/2026-12-10_vendas_cartao.css', 'utf8').replace(/\r\n/g, '\n');
edita('public/tema-orcado.js', s => {
  const ini = s.indexOf('      <article class="orc-bpc">\n'), fimMarca = '      </article>\n      <article class="orc-bpc orc-bp-pct';
  const fim = s.indexOf(fimMarca);
  if (ini < 0 || fim < 0 || fim < ini) throw new Error('cartão de vendas não encontrado');
  s = s.slice(0, ini) + bloco + s.slice(fim + '      </article>\n'.length);
  const a = "    const resultado = temReal ? real - tReal : null, margem = temReal ? resultado / real * 100 : null;";
  if (!s.includes(a)) throw new Error('linha do resultado não encontrada');
  return s.replace(a, () => a + "\n    const atingido = temReal && prev ? real / prev * 100 : null;");
});
edita('public/tema-orcamento.css', s => s + css);
console.log('ok');
