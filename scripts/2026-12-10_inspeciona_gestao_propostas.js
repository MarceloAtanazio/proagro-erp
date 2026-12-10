// Propósito: inspecionar a planilha gestao_propostas.xlsx (colunas, valores distintos de Safra/Situação, somas) para validar a importação das vendas realizadas.
// Entradas: caminho do xlsx (argumento 1). Saídas: resumo no console (nenhum dado é gravado).
// Execução: node scripts/2026-12-10_inspeciona_gestao_propostas.js "C:/caminho/gestao_propostas.xlsx"
const XLSX = require('xlsx');
const wb = XLSX.readFile(process.argv[2], { cellDates: true });
console.log('abas:', wb.SheetNames);
for (const n of wb.SheetNames) {
  const ws = wb.Sheets[n], rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  console.log('\n== aba', n, 'linhas', rows.length, 'ref', ws['!ref']);
  rows.slice(0, 4).forEach((r, i) => console.log(i, JSON.stringify(r).slice(0, 900)));
}
