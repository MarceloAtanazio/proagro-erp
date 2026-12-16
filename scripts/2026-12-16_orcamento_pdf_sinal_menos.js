// Propósito: no PDF do orçamento, troca o sinal de menos tipográfico (U+2212, que a fonte Helvetica do jsPDF não tem e sai como aspas) por hífen comum.
// Entradas: public/app.js (só o trecho orcExtraPdf) e scripts/2026-12-16_orcamento_extra_pdf.txt. Saídas: arquivos alterados. Como executar: node scripts/2026-12-16_orcamento_pdf_sinal_menos.js
const fs = require('fs');
let s = fs.readFileSync('public/app.js', 'utf8');
const i = s.indexOf('function orcExtraPdf('), j = s.indexOf('function exportOrcamentoCompletoPDF');
s = s.slice(0, i) + s.slice(i, j).replace(/\u2212/g, '-') + s.slice(j);
fs.writeFileSync('public/app.js', s);
const t = 'scripts/2026-12-16_orcamento_extra_pdf.txt';
fs.writeFileSync(t, fs.readFileSync(t, 'utf8').replace(/\u2212/g, '-'));
console.log('ok');
