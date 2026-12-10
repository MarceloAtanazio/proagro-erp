// Propósito: no cartão de vendas de Orçado x Realizado, troca a coluna "Resultado (vendas − despesas)" por "Atingimento do BP" (% das vendas previstas já realizadas), em destaque.
// Entradas: public/tema-orcado.js, public/tema-orcamento.css. Saídas: os mesmos arquivos alterados.
// Execução: node scripts/2026-12-10_vendas_atingimento_bp.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 70)); return s.replace(a, () => b); };
edita('public/tema-orcado.js', s => {
  s = troca(s, "    const resultado = temReal ? real - tReal : null, margem = temReal ? resultado / real * 100 : null;\n", '');
  s = troca(s, "<small>${temReal ? (atingido != null ? pct2(atingido) + ' do BP' : 'acumulado do ano') : 'acumulado do ano até hoje'}</small>", "<small>${temReal ? 'acumulado do ano' : 'acumulado do ano até hoje'}</small>");
  const ini = s.indexOf("          <div class=\"orc-vend-c ${temReal ? (resultado");
  const fimMarca = "'aparece ao informar as vendas'}</small>\n          </div>\n";
  const fim = s.indexOf(fimMarca, ini);
  if (ini < 0 || fim < 0) throw new Error('coluna de resultado não encontrada');
  const nova = [
    '          <div class="orc-vend-c orc-vend-ating">',
    '            <span class="orc-vend-r">Atingimento do BP</span>',
    "            <b class=\"orc-vend-v\">${atingido != null ? pct2(atingido) : '—'}</b>",
    "            <small>${atingido != null ? 'das vendas previstas já realizadas' : (temReal ? 'informe o BP para comparar' : 'aparece ao informar as vendas')}</small>",
    '          </div>',
    ''].join('\n');
  s = s.slice(0, ini) + nova + s.slice(fim + fimMarca.length);
  s = troca(s, 'e o quadro mostra o resultado (vendas − despesas).', 'e o quadro mostra quanto do BP já foi atingido.');
  return s;
});
edita('public/tema-orcamento.css', s => s + `
/* cartão de vendas: atingimento do BP em destaque */
.orc-vend-ating { background: color-mix(in srgb, var(--verde-500, #3dae43) 10%, var(--card, #fff)); border-radius: 14px; border-left: 0 !important; margin-left: 10px; padding: 8px 16px !important; }
.orc-vend-ating .orc-vend-v { font-size: clamp(22px, 2vw, 32px); color: var(--verde-700, #1b5e20); }
.orc-vend-ating .orc-vend-r { color: var(--verde-700, #1b5e20); }
`);
console.log('ok');
