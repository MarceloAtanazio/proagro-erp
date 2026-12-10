// Propósito: o botão "+ Adicionar categoria" do Orçamento Anual acompanha a rolagem da página (sticky, enquanto o painel estiver visível).
// Entradas: public/app.js, public/tema-orcamento.css. Saídas: os mesmos arquivos alterados. Execução: node scripts/2026-12-10_orcamento_botao_cat_fixo.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 60)); return s.replace(a, () => b); };
edita('public/app.js', s => {
  s = troca(s, '        <div class="spacer"></div>\n        <button class="btn sm primary" data-addcat="${t}">+ Adicionar categoria</button>\n      </div>\n', '      </div>\n');
  return troca(s, '      <div class="orc-painel-cab">\n        <h3>${NOME[t]} orçadas</h3>', '      <div class="orc-add-fixo"><button class="btn sm primary" data-addcat="${t}">+ Adicionar categoria</button></div>\n      <div class="orc-painel-cab">\n        <h3>${NOME[t]} orçadas</h3>');
});
const css = `
/* botão "+ Adicionar categoria": contêiner sticky de altura zero no topo do painel; o botão acompanha a rolagem enquanto o painel está na tela */
.orc-add-fixo { position: sticky; top: 84px; height: 0; z-index: 8; display: flex; justify-content: flex-end; padding-right: 16px; pointer-events: none; }
.orc-add-fixo .btn { pointer-events: auto; margin-top: 18px; box-shadow: 0 6px 18px rgba(0, 0, 0, .18); }
.orc-painel-cab { padding-right: 190px; }
`;
edita('public/tema-orcamento.css', s => s + css);
fs.writeFileSync('scripts/2026-12-10_orcamento_botao_cat_fixo.css', css);
console.log('ok');
