// Propósito: testar o leitor do "Comprovante de programação de férias" do Flash (feriasComprovanteLer, public/ferias-comprovante.js), em dois layouts de texto (pdftotext -layout e texto corrido do pdf.js).
// Entradas: caminho do PDF (argumento 1), nome (argumento 2) e CPF (argumento 3) esperados — não ficam gravados aqui por serem dado pessoal — e o pdftotext no PATH.
// Saídas: imprime os dados lidos e "OK" se confere com o esperado (datas do comprovante de teste de 11/12/2026: férias 22/03/2027 a 10/04/2027, 20 dias, abono e 13º = Sim).
// Como executar: node scripts/2026-12-11_verifica_ferias_comprovante.js "C:/caminho/ComprovanteProgramacaoFerias_....pdf" "Nome Completo" "000.000.000-00"
const { execFileSync } = require('child_process');
const { feriasComprovanteLer } = require('../public/ferias-comprovante.js');
const pdf = process.argv[2];
if (!process.argv[3] || !process.argv[4]) { console.error('Informe nome e CPF esperados (argumentos 2 e 3 após o PDF).'); process.exit(1); }
const layout = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', pdf, '-'], { encoding: 'utf8' }).split('\n');
const raw = execFileSync('pdftotext', ['-enc', 'UTF-8', '-raw', pdf, '-'], { encoding: 'utf8' }).split('\n');
let falhou = false;
for (const [nome, linhas] of [['layout', layout], ['raw', raw]]) {
  const r = feriasComprovanteLer(linhas);
  console.log(nome, JSON.stringify(r.dados), r.avisos);
  const e = { nome: process.argv[3], cpf: process.argv[4], admissao: '2026-03-09', inicio: '2027-03-22', fim: '2027-04-10', dias: 20,
    aquisitivoInicio: '2026-03-09', aquisitivoFim: '2027-03-08', abono: true, adiantamento13: true, geradoEm: '2026-12-11', cnpj: '54.443.394/0001-81' };
  for (const k of Object.keys(e)) if (r.dados[k] !== e[k]) { console.error('DIFERE', nome, k, r.dados[k], '!=', e[k]); falhou = true; }
  if (!r.ok || r.avisos.length) { console.error('avisos/falha em', nome); falhou = true; }
}
// PDF que não é comprovante
const x = feriasComprovanteLer(['Prestação de conta dos gastos com cartão corporativo']);
if (x.ok) { console.error('aceitou PDF errado'); falhou = true; }
if (falhou) { console.error('FALHOU'); process.exit(1); }
console.log('OK');
