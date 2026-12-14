// Propósito: corrige a nota do card "Pagamento do mês" (interpolação dentro de template literal) aplicada por 2026-12-14_beneficios_catalogo_aplicar.js.
// Entradas: public/app.js. Saídas: public/app.js corrigido. Como executar: node scripts/2026-12-14_beneficios_catalogo_correcao_nota.js
const fs = require('fs'); let s = fs.readFileSync('public/app.js', 'utf8');
const a = '(" + (r.catalogo && r.catalogo.vr ? esc(r.catalogo.vr.nome) : \'vale-refeição\') + " e " + (r.catalogo && r.catalogo.ho ? esc(r.catalogo.ho.nome) : \'home office\') + ")';
const b = '(${r.catalogo && r.catalogo.vr ? esc(r.catalogo.vr.nome) : \'vale-refeição\'} e ${r.catalogo && r.catalogo.ho ? esc(r.catalogo.ho.nome) : \'home office\'})';
if (!s.includes(a)) throw new Error('trecho não encontrado'); fs.writeFileSync('public/app.js', s.replace(a, () => b)); console.log('ok');
