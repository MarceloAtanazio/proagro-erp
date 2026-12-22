// Propósito: extrai o texto de um CRLV-e REAL com o mesmo leitor do navegador (pdf.js) e roda extraiCRLV, para calibrar a leitura. Não imprime CPF/nome.
// Entradas: caminho do PDF (argumento) e PDFJS_DIR (pasta com node_modules/pdfjs-dist). Saídas: campos lidos + avaliação. Como executar: PDFJS_DIR=<pasta> node scripts/2026-12-22_testa_crlv_pdf_real.js "<caminho do pdf>"
const path = require('path'), fs = require('fs');
global.window = { LICENCIAMENTO_CALENDARIO: (() => { const w = {}; require('vm').runInNewContext(fs.readFileSync('public/licenciamento-calendario.js', 'utf8'), { window: w }); return w.LICENCIAMENTO_CALENDARIO; })() };
const L = require('../public/licenciamento');
(async () => {
  const pdfjs = require(path.join(process.env.PDFJS_DIR, 'node_modules/pdfjs-dist/legacy/build/pdf.js'));
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(process.argv[2])), useSystemFonts: true }).promise;
  let txt = ''; for (let p = 1; p <= Math.min(pdf.numPages, 3); p++) { const c = await (await pdf.getPage(p)).getTextContent(); txt += c.items.map(i => i.str).join(' ') + ' '; }
  const x = L.extraiCRLV(txt);
  console.log({ ...x, nome: x.nome ? '(lido, ' + x.nome.length + ' letras)' : '' });
  console.log(L.avalia({ uf: x.uf, exercicio: x.exercicio, placa: x.placa, hoje: '2026-12-22' }));
})().catch(e => { console.error('ERRO', e.message); process.exit(1); });
