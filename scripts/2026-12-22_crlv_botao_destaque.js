// Propósito: dar destaque ao botão "Importar CRLV e validar" (faixa verde, botão primário grande) no cadastro do colaborador.
// Entradas: public/app.js. Saídas: public/app.js alterado (idempotente). Como executar: node scripts/2026-12-22_crlv_botao_destaque.js
const fs = require('fs'); let s = fs.readFileSync('public/app.js', 'utf8'); const crlf = s.includes('\r\n'); if (crlf) s = s.replace(/\r\n/g, '\n');
const a = s.indexOf('      <div class="ec-crlv-bar"'), b = s.indexOf('</div>', s.indexOf('<small class="hint"', a)) + 6;
if (a < 0 || s.includes('crlv-destaque')) { console.log('nada a fazer'); process.exit(0); }
const novo = `      <div class="ec-crlv-bar crlv-destaque" style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin:0 0 14px;padding:14px 16px;border:2px solid var(--verde-700,#0a7d44);border-radius:12px;background:var(--verde-050,#e8f5ec)">
        <button class="btn primary" type="button" id="ec-crlv-importar" style="font-size:15px;padding:12px 22px;font-weight:700">📄 Importar CRLV e validar</button>
        <small class="hint" style="margin:0;flex:1;min-width:240px;font-size:13px"><b>Comece por aqui:</b> escolha o PDF do CRLV e o sistema preenche placa, modelo e ano, e calcula até quando o licenciamento vale, pelo estado e final da placa.</small>
      </div>`;
s = s.slice(0, a) + novo + s.slice(b);
fs.writeFileSync('public/app.js', crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
