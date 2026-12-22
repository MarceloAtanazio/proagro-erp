// Propósito: suavizar o botão "Importar CRLV e validar" (botão primário de tamanho normal, sem faixa nem moldura).
// Entradas: public/app.js. Saídas: public/app.js alterado (idempotente). Como executar: node scripts/2026-12-22_crlv_botao_discreto.js
const fs = require('fs'); let s = fs.readFileSync('public/app.js', 'utf8'); const crlf = s.includes('\r\n'); if (crlf) s = s.replace(/\r\n/g, '\n');
const a = s.indexOf('      <div class="ec-crlv-bar'); if (a < 0 || !s.includes('crlv-destaque')) { console.log('nada a fazer'); process.exit(0); }
const b = s.indexOf('</div>', s.indexOf('<small class="hint"', a)) + 6;
const novo = `      <div class="ec-crlv-bar" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 12px">
        <button class="btn sm primary" type="button" id="ec-crlv-importar">📄 Importar CRLV e validar</button>
        <small class="hint" style="margin:0">Lê o CRLV (PDF digital), confere com o cadastro e calcula até quando o licenciamento vale, pelo estado e final da placa.</small>
      </div>`;
s = s.slice(0, a) + novo + s.slice(b);
fs.writeFileSync('public/app.js', crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
