// Propósito: restringe o seletor do modal de sobreaviso às linhas do próprio modal (#sb-corpo), aplicado sobre 2026-12-14_sobreaviso_aplicar.js.
// Entradas/saídas: public/app.js. Como executar: node scripts/2026-12-14_sobreaviso_correcao_seletor.js
const fs = require('fs'); let s = fs.readFileSync('public/app.js', 'utf8');
const a = "document.querySelectorAll('#modal-body tr[data-v], .modal tr[data-v]')", b = "document.querySelectorAll('#sb-corpo tr[data-v]')";
if (!s.includes(a)) throw new Error('trecho não encontrado'); fs.writeFileSync('public/app.js', s.replace(a, () => b)); console.log('ok');
