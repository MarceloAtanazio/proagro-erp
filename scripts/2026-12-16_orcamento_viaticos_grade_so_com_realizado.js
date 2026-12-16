// Propósito: nas grades categoria × mês de Viáticos (valores e %), mostra só categorias com realizado (some a linha "Orçado sem detalhamento", que é só orçamento).
// Entradas: public/app.js. Saídas: public/app.js alterado (idempotente). Como executar: node scripts/2026-12-16_orcamento_viaticos_grade_so_com_realizado.js
const fs = require('fs');
const f = 'public/app.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const i = s.indexOf('function orcViaticosPdf('), j = s.indexOf('function orcExtraPdf('), k = s.indexOf('function orcViaticosExcelAba('), m = s.indexOf('function orcExtraExcelAbas(');
let n = 0;
const fix = t => t.replace(/v\.categorias\.map\(c => \[c\.cat, \.\.\.c\.meses/g, () => { n++; return "v.categorias.filter(c => c.real).map(c => [c.cat, ...c.meses"; });
s = s.slice(0, i) + fix(s.slice(i, j)) + s.slice(j, k) + fix(s.slice(k, m)) + s.slice(m);
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('trocas:', n);
