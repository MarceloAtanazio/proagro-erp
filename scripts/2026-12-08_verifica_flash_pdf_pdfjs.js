// Propósito: testar o leitor do PDF do Flash usando o pdf.js de verdade (o mesmo do navegador), e não o pdftotext.
// Entradas: caminho do PDF (arg 1) e a pasta onde o pdfjs-dist@3.11.174 está instalado (arg 2, com node_modules).
// Saídas: imprime as despesas lidas e "OK" se a validação passar e as 9 despesas esperadas baterem com a soma do resumo.
// Como executar: node scripts/2026-12-08_verifica_flash_pdf_pdfjs.js "C:/caminho/OT 203.pdf" "C:/pasta/com/node_modules"
const fs = require('fs'), path = require('path');
const { flashPdfLer, linhasDaPagina } = require('../public/via-flash-pdf.js');
(async () => {
  const lib = require(path.join(process.argv[3], 'node_modules/pdfjs-dist/legacy/build/pdf.js'));
  const pdf = await lib.getDocument({ data: new Uint8Array(fs.readFileSync(process.argv[2])) }).promise;
  const paginas = [];
  for (let p = 1; p <= pdf.numPages; p++) paginas.push(linhasDaPagina(await (await pdf.getPage(p)).getTextContent()));
  const r = flashPdfLer(paginas);
  console.log(r.cabecalho);
  r.despesas.forEach(d => console.log(d.id, d.data, d.valor.toFixed(2), d.categoriaFlash, '->', d.categoria, d.status, 'págs', d.paginas.join(','), '|', d.estabelecimento, '|', d.comentario));
  console.log(JSON.stringify(r.validacao), r.avisos);
  if (!r.validacao.ok || r.avisos.length) { console.error('FALHOU'); process.exit(1); }
  console.log('OK');
})();
