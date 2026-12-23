// Propósito: gera um PDF de amostra da carta oferta com o layout de public/carta-oferta-pdf.js e confere a interpretação dos textos (subtítulos, listas, rótulos).
// Entradas: JSPDF_DIR (pasta com node_modules/jspdf); opcional AMOSTRA_JSON (campos da carta, ex.: copiados dos parâmetros de uma vaga); logo lido de public/app.js.
// Saídas: "OK" e o PDF em SAIDA_PDF (padrão: carta-amostra.pdf na pasta atual). Execução: JSPDF_DIR=<pasta> [AMOSTRA_JSON=<arq>] [SAIDA_PDF=<arq>] node scripts/2026-12-23_testa_carta_oferta_pdf.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const C = require('../public/carta-oferta-pdf.js');
const b = C.blocos('Intro longa o suficiente para ser um parágrafo comum de texto corrido.\n\nPrincipais atribuições\n\nFazer A.\nFazer B: com detalhe.\n\nResponsabilidades:\n\nSegue regra.\n\nFrase final curta.');
assert.deepStrictEqual(b.map(x => x.k), ['p', 'sub', 'li', 'li', 'lead', 'p', 'tag'].map((k, i) => i === 5 ? 'p' : k));
assert.deepStrictEqual(b[3].runs.map(r => r.b), [true, false]);   // "Fazer B:" em negrito
assert.strictEqual(C.dataExt('2027-01-11'), '11 de janeiro de 2027');
if (process.env.JSPDF_DIR) {
  const { jsPDF } = require(path.join(process.env.JSPDF_DIR, 'node_modules/jspdf'));
  const logo = (fs.readFileSync('public/app.js', 'utf8').match(/const LOGO_PROAGRO_PNG = '([^']+)'/) || [])[1];
  const d = process.env.AMOSTRA_JSON ? JSON.parse(fs.readFileSync(process.env.AMOSTRA_JSON, 'utf8')) : { cargo_titulo: 'Cargo Teste', departamento: 'Área', tipo_vinculo: 'CLT', jornada: 'Presencial', remuneracao_fixa: 'R$ 1.000,00 mensais', atribuicoes: 'Item um\nItem dois', validade_dias: '5' };
  const doc = C.gerar({ jsPDF, logo, empresa: 'PROTEÇÃO AGROPECUÁRIA SERVIÇOS TÉCNICOS E CORRETAGEM DE SEGUROS LTDA', nome: 'Nome Teste da Silva', d: { cidade: 'São Paulo', data: '2026-12-23', inicio: '2027-01-11', ...d } });
  fs.writeFileSync(process.env.SAIDA_PDF || 'carta-amostra.pdf', Buffer.from(doc.output('arraybuffer')));
  console.log('páginas:', doc.internal.getNumberOfPages());
}
console.log('OK');
