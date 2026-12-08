// Propósito: alarga o modal "Detalhar" do Orçamento (12 meses + total + ações visíveis sem rolagem lateral).
// Entradas: public/styles.css e public/tema-orcamento.css. Saídas: os mesmos arquivos com o CSS acrescentado (idempotente).
// Como executar: node scripts/2026-12-08_orcamento_subcategorias_largura.js (na raiz do projeto).
const fs = require('fs');
const css = `
/* Orçamento: modal de detalhamento largo, sem quebra de informação */
.modal.modal-xwide:has(.orc-sd) { max-width: min(1560px, 97vw); width: min(1560px, 97vw); }
.orc-sd { table-layout: fixed; width: 100%; min-width: 1400px; }
.orc-sd th, .orc-sd td { white-space: nowrap; }
.orc-sd th:nth-child(1), .orc-sd td:nth-child(1) { width: 210px; }
.orc-sd th:nth-child(14), .orc-sd td:nth-child(14) { width: 128px; }
.orc-sd th:nth-child(15), .orc-sd td:nth-child(15) { width: 118px; }
.orc-sd .sd-nome { width: 100%; min-width: 0; box-sizing: border-box; }
.orc-sd input[data-sdm] { width: 100%; box-sizing: border-box; text-align: right; }
.orc-sd .actions { white-space: nowrap; }
`;
for (const f of ['public/styles.css', 'public/tema-orcamento.css']) {
  const s = fs.readFileSync(f, 'utf8'), eol = s.includes('\r\n') ? '\r\n' : '\n';
  if (!s.includes('modal de detalhamento largo')) fs.writeFileSync(f, s + css.split('\n').join(eol));
}
console.log('ok');
