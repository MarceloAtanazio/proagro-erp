// Propósito: tornar o leitor do PDF do Flash tolerante ao layout da linha "EXP-xxxx data estabelecimento R$ valor" (OT 211 / EXP-1499 não era reconhecida)
//            e avisar quando uma página de despesa não for lida (antes virava "comprovante" em silêncio).
// Entradas: public/via-flash-pdf.js. Saídas: o mesmo arquivo alterado.
// Execução: node scripts/2026-12-09_flash_pdf_id_tolerante.js (raiz do repo)
const fs = require('fs');
const f = 'public/via-flash-pdf.js';
let s = fs.readFileSync(f, 'utf8');
const crlf = s.includes('\r\n');
s = s.replace(/\r\n/g, '\n');
const velha = String.raw`      const mId = txt.match(/^\s*(EXP-\d+)\s+(\d{2})\/(\d{2})\/(\d{4})\s*(.*?)\s*R\$\s*([\d.]+,\d{2})\s*$/m);
      if (/ID da despesa/i.test(txt) && mId) {`;
if (!s.includes(velha)) throw new Error('trecho não encontrado');
const nova = String.raw`      let mId = txt.match(/^\s*(EXP-\d+)\s+(\d{2})\/(\d{2})\/(\d{4})\s*(.*?)\s*R\$\s*([\d.]+,\d{2})/m);
      // plano B: ID, data e valor em linhas/colunas separadas (estabelecimento longo, quebra de linha, texto depois do valor…)
      if (!mId && /ID da despesa/i.test(txt)) {
        const iE = txt.search(/\bEXP-\d+/), resto = iE >= 0 ? txt.slice(iE) : '';
        const mi = resto.match(/\b(EXP-\d+)/), md = resto.match(/(\d{2})\/(\d{2})\/(\d{4})/), mv = resto.match(/R\$\s*([\d.]+,\d{2})/);
        if (mi && md && mv) mId = [null, mi[1], md[1], md[2], md[3], '', mv[1]];
      }
      if (/ID da despesa/i.test(txt) && !mId) avisos.push('Página ' + (idx + 1) + ': parece ser de uma despesa, mas não consegui ler o ID/data/valor — ela ficou de fora.');
      if (/ID da despesa/i.test(txt) && mId) {`;
s = s.replace(velha, () => nova);
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s);
console.log('ok');
