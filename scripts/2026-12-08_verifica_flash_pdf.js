// Propósito: testar o leitor do PDF de prestação de contas do Flash (flashPdfLer, public/via-flash-pdf.js).
// Entradas: caminho do PDF do Flash (argumento 1) e o pdftotext no PATH.
// Saídas: imprime as despesas lidas, a validação e "OK" se tudo confere.
// Como executar: node scripts/2026-12-08_verifica_flash_pdf.js "C:/caminho/Dijovano - OT 203.pdf"
const { execFileSync } = require('child_process');
const { flashPdfLer } = require('../public/via-flash-pdf.js');
const pdf = process.argv[2];
const txt = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', pdf, '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });
const paginas = txt.split('\f').filter((p, i, a) => !(i === a.length - 1 && !p.trim())).map(p => p.split('\n'));
const r = flashPdfLer(paginas);
console.log(r.cabecalho);
r.despesas.forEach(d => console.log(d.id, d.data, d.valor.toFixed(2), d.categoriaFlash, '->', d.categoria, d.status, '| pág', d.pagina, 'comprov', d.paginas.join(','), '|', d.estabelecimento, '|', d.comentario));
console.log(JSON.stringify(r.validacao), r.avisos);
const soma = r.despesas.reduce((t, d) => t + d.valor, 0);
console.log('soma', soma.toFixed(2), 'páginas', paginas.length);
if (!r.validacao.ok || r.avisos.length) { console.error('FALHOU'); process.exit(1); }
console.log('OK');
