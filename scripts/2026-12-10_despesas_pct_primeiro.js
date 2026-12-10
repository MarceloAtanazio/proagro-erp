// Propósito: no cartão "Despesas realizadas sobre as vendas", o KPI "% sobre as vendas" (bloco de destaque) volta a ser a PRIMEIRA coluna.
// Entradas: public/tema-orcado.js, public/tema-orcamento.css. Saídas: os mesmos arquivos alterados. Execução: node scripts/2026-12-10_despesas_pct_primeiro.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
edita('public/tema-orcado.js', s => {
  const ini = s.indexOf('          <div class="orc-vend-c orc-dsp-pct">\n');
  if (ini < 0) throw new Error('coluna do % não encontrada');
  const fimMarca = '          </div>\n', fim = s.indexOf(fimMarca, ini) + fimMarca.length;
  const bloco = s.slice(ini, fim);
  s = s.slice(0, ini) + s.slice(fim);
  const ponto = '<div class="orc-vend-grid orc-dsp-grid">\n';
  if (!s.includes(ponto)) throw new Error('início da grade não encontrado');
  return s.replace(ponto, () => ponto + bloco);
});
const css = `
/* despesas: o bloco do % é a primeira coluna */
.orc-dsp .orc-dsp-pct { margin-left: 0; margin-right: 10px; }
.orc-dsp .orc-dsp-pct + .orc-vend-c { border-left: 0; padding-left: 8px; }
`;
edita('public/tema-orcamento.css', s => s + css);
fs.writeFileSync('scripts/2026-12-10_despesas_pct_primeiro.css', css);
console.log('ok');
