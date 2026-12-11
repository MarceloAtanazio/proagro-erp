// Propósito: troca a seção "Férias" de public/app.js (de "// ---------------- Férias ----------------" até "// ---------------- Benefícios ----------------") pelo painel novo;
//            acrescenta o CSS em public/styles.css e o <script> do leitor de comprovantes em public/index.html.
// Entradas: public/app.js, public/styles.css, public/index.html, scripts/2026-12-11_ferias_front_bloco.txt, scripts/2026-12-11_ferias.css. Saídas: os três arquivos alterados.
// Como executar: node scripts/2026-12-11_ferias_front_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 70)); return s.replace(a, () => b); };
const bloco = fs.readFileSync('scripts/2026-12-11_ferias_front_bloco.txt', 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync('scripts/2026-12-11_ferias.css', 'utf8').replace(/\r\n/g, '\n');
edita('public/app.js', s => {
  const a = s.indexOf('// ---------------- Férias ----------------\n'), b = s.indexOf('// ---------------- Benefícios ----------------\n');
  if (a < 0 || b < 0 || b < a) throw new Error('marcadores não encontrados');
  return s.slice(0, a) + bloco + s.slice(b);
});
edita('public/styles.css', s => s.includes('RH > Férias: painel de controle') ? s : s.replace(/\n*$/, '\n') + css);
edita('public/index.html', s => s.includes('ferias-comprovante.js') ? s : troca(s, '  <script src="/via-flash-pdf.js"></script>\n', '  <script src="/via-flash-pdf.js"></script>\n  <script src="/ferias-comprovante.js"></script>\n'));
console.log('ok');
