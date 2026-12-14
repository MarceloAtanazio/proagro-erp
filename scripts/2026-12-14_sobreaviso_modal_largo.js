// Propósito: alarga o modal da Escala de sobreaviso (xwide + até 1500px / 96% da tela) e evita quebras: nome numa linha, checkboxes compactos, botões de lote sem cortar.
// Entradas: public/app.js, public/styles.css. Saídas: os mesmos arquivos alterados (idempotente). Como executar: node scripts/2026-12-14_sobreaviso_modal_largo.js
const fs = require('fs');
let s = fs.readFileSync('public/app.js', 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const a = "        catch (e) { modalError(e.message); }\n     } }], { wide: true });\n  ligar();";
if (s.includes(a)) { s = s.replace(a, () => a.replace('{ wide: true }', '{ xwide: true }')); fs.writeFileSync('public/app.js', crlf ? s.replace(/\n/g, '\r\n') : s); }
let c = fs.readFileSync('public/styles.css', 'utf8');
if (!c.includes('.rh-sb')) fs.appendFileSync('public/styles.css', `
/* RH: escala de sobreaviso, modal largo e sem quebra de informação */
.modal.modal-xwide:has(.rh-sb) { max-width: min(1500px, 96vw); width: min(1500px, 96vw); }
.rh-sb { width: 100%; border-collapse: collapse; }
.rh-sb th, .rh-sb td { white-space: nowrap; padding: 8px 10px; vertical-align: middle; }
.rh-sb th:first-child, .rh-sb td:first-child { min-width: 260px; text-align: left; position: sticky; left: 0; background: var(--card, #fff); z-index: 1; }
.rh-sb th.num, .rh-sb td.num { text-align: center; min-width: 54px; }
.rh-sb .sb-dia { width: 18px; height: 18px; cursor: pointer; }
.rh-sb td:last-child { min-width: 260px; }
`);
console.log('ok');
