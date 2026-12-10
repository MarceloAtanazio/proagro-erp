// Propósito: cartão "Despesas realizadas sobre as vendas": (1) o KPI "% sobre as vendas" vira bloco de destaque com fundo claro na cor do estado (vermelho/âmbar/verde), na mesma posição
//            (última coluna) e padrão do "Atingimento do BP"; (2) os dois cartões viram colunas flex para as colunas ocuparem a altura toda e a barra/rodapé irem para o fundo (sem vão embaixo).
// Entradas: public/tema-orcado.js, public/tema-orcamento.css. Saídas: os mesmos arquivos alterados. Execução: node scripts/2026-12-10_despesas_cartao_destaque.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 70)); return s.replace(a, () => b); };
edita('public/tema-orcado.js', s => {
  s = troca(s, '<article class="orc-bpc orc-bp-pct ${estado}">', '<article class="orc-bpc orc-bp-pct orc-dsp ${estado}">');
  const ini = s.indexOf('          <div class="orc-vend-c orc-dsp-pct">\n');
  if (ini < 0) throw new Error('coluna do % não encontrada');
  const fimMarca = '          </div>\n';
  const fim = s.indexOf(fimMarca, ini) + fimMarca.length;
  const bloco = s.slice(ini, fim);
  s = s.slice(0, ini) + s.slice(fim);
  const ponto = '        </div>`}\n        <div class="orc-m"';
  if (!s.includes(ponto)) throw new Error('ponto de inserção não encontrado');
  return s.replace(ponto, () => bloco + ponto);
});
const css = `
/* cartões de vendas e de despesas: colunas flex (conteúdo central ocupa a altura, barra e rodapé no fundo) + destaque do % em bloco colorido */
.orc-vend, .orc-dsp { display: flex; flex-direction: column; }
.orc-vend .orc-vend-grid, .orc-dsp .orc-vend-grid { flex: 1; align-content: center; }
.orc-dsp-pct { background: color-mix(in srgb, var(--ac, var(--verde-500)) 11%, var(--card, #fff)); border-radius: 14px; border-left: 0 !important; margin-left: 10px; padding: 8px 16px !important; align-self: stretch; }
.orc-dsp-pct .orc-vend-r { color: var(--ac, inherit); }
.orc-dsp .orc-dsp-pct .orc-vend-v { font-size: clamp(24px, 3.9cqi, 38px); }
.orc-dsp .orc-vend-c:first-child { padding-left: 0; }
`;
edita('public/tema-orcamento.css', s => s + css);
fs.writeFileSync('scripts/2026-12-10_despesas_cartao_destaque.css', css);
console.log('ok');
