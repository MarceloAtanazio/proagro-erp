// Propósito: o texto de introdução da aba Benefícios acompanha a largura da tela (sem limite de 1100px e sem quebrar cedo), com o botão "+ Novo benefício" alinhado à direita.
// Entradas: public/app.js, public/styles.css. Saídas: os mesmos arquivos alterados (idempotente). Como executar: node scripts/2026-12-14_beneficios_texto_largura.js
const fs = require('fs');
let s = fs.readFileSync('public/app.js', 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const a = "  c.innerHTML = rhAbasTopo() + `\n    <div class=\"rh-quadro-topo\">\n      <div class=\"rh-quadro-dica\">Os benefícios que a empresa oferece";
if (!s.includes(a) && !s.includes('rh-benef-topo')) throw new Error('trecho não encontrado');
if (s.includes(a)) fs.writeFileSync('public/app.js', (crlf ? s.replace(a, () => a.replace('class="rh-quadro-topo"', 'class="rh-quadro-topo rh-benef-topo"')).replace(/\n/g, '\r\n') : s.replace(a, () => a.replace('class="rh-quadro-topo"', 'class="rh-quadro-topo rh-benef-topo"'))));
let c = fs.readFileSync('public/styles.css', 'utf8');
if (!c.includes('.rh-benef-topo')) fs.appendFileSync('public/styles.css', '\n/* RH > Benefícios: texto de introdução acompanha a largura */\n.rh-benef-topo { flex-wrap: nowrap; }\n.rh-benef-topo .rh-quadro-dica { flex: 1; max-width: none; }\n.rh-benef-topo .btn { flex: none; white-space: nowrap; }\n@media (max-width: 760px) { .rh-benef-topo { flex-wrap: wrap; } }\n');
console.log('ok');
