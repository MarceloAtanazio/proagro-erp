// Propósito: o Flash pode colocar DUAS despesas na mesma página do PDF (OT 211: EXP-1506 e EXP-1499 na pág. 4). Divide cada página em blocos
//            iniciados por "ID da despesa" e lê cada bloco como uma despesa.
// Entradas: public/via-flash-pdf.js. Saídas: o mesmo arquivo alterado.
// Execução: node scripts/2026-12-09_flash_pdf_duas_por_pagina.js (raiz do repo); testar com scripts/2026-12-08_verifica_flash_pdf.js "<pdf>"
const fs = require('fs');
const f = 'public/via-flash-pdf.js';
let s = fs.readFileSync(f, 'utf8');
const crlf = s.includes('\r\n');
s = s.replace(/\r\n/g, '\n');
const velha = String.raw`    paginas.forEach((linhas, idx) => {
      const txt = linhas.join('\n');`;
if (!s.includes(velha)) throw new Error('trecho não encontrado');
const nova = String.raw`    // uma página pode trazer mais de uma despesa: cada "ID da despesa" abre um bloco
    const unidades = [];
    paginas.forEach((l, idx) => {
      const ix = []; l.forEach((x, i) => { if (/ID da despesa/i.test(x)) ix.push(i); });
      if (ix.length < 2) unidades.push({ linhas: l, idx });
      else ix.forEach((a, k) => unidades.push({ linhas: l.slice(a, k + 1 < ix.length ? ix[k + 1] : undefined), idx }));
    });
    unidades.forEach(({ linhas, idx }) => {
      const txt = linhas.join('\n');`;
s = s.replace(velha, () => nova);
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s);
console.log('ok');
