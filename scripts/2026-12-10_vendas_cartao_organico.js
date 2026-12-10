// Propósito: equilibrar o cartão de vendas de Orçado x Realizado — acrescenta uma 2ª linha útil em Previsto ("Falta realizar") e em Realizado ("Ticket médio"),
//            encurta a legenda do Atingimento e centraliza verticalmente o conteúdo das 3 colunas (sem vão embaixo dos rótulos).
// Entradas: public/tema-orcado.js, public/tema-orcamento.css. Saídas: os mesmos arquivos alterados. Execução: node scripts/2026-12-10_vendas_cartao_organico.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 70)); return s.replace(a, () => b); };
edita('public/tema-orcado.js', s => {
  s = troca(s, "            <small>meta de despesas: ${pct2(meta)}</small>\n",
    "            <small>meta de despesas: ${pct2(meta)}</small>\n            ${temReal && prev ? `<small class=\"orc-vend-x\">${real >= prev ? 'BP superado em' : 'Falta realizar'} <b>${brl(Math.abs(prev - real))}</b></small>` : ''}\n");
  s = troca(s, "'acumulado do ano até hoje'}</small>\n",
    "'acumulado do ano até hoje'}</small>\n            ${temReal && bp.vendas_realizadas_qtd ? `<small class=\"orc-vend-x\">Ticket médio <b>${brl(real / bp.vendas_realizadas_qtd)}</b> / apólice</small>` : ''}\n");
  s = troca(s, "'das vendas previstas já realizadas'", "'do BP já realizado'");
  return s;
});
const css = `
/* cartão de vendas: colunas centralizadas na vertical e linha extra de apoio */
.orc-vend-grid { align-items: center; }
.orc-vend-c { justify-content: center; gap: 4px; }
.orc-vend-c small b { color: var(--ink, inherit); font-weight: 700; }
.orc-vend-c small.orc-vend-x { margin-top: 2px; }
.orc-vend-ating { align-self: stretch; justify-content: center; }
.orc-vend-ating .orc-vend-v { font-size: clamp(24px, 3.9cqi, 38px); }
`;
edita('public/tema-orcamento.css', s => s + css);
fs.writeFileSync('scripts/2026-12-10_vendas_cartao_organico.css', css);
console.log('ok');
