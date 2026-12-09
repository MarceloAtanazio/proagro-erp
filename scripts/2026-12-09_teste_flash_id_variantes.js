// Propósito: testar o leitor do Flash com variações de layout da linha do ID (EXP-1499). Entradas: nenhuma. Saídas: OK/FALHOU. Execução: node scripts/2026-12-09_teste_flash_id_variantes.js
const { flashPdfLer } = require('../public/via-flash-pdf.js');
const cab = ['Fulano CPF 123.456.789-00', 'Período 01/12/2026 a 05/12/2026', 'Finalizada R$ 85,00'];
const casos = {
  valor_seguido_de_status: ['ID da despesa  Data  Estabelecimento  Valor', 'EXP-1499 03/12/2026 POSTO X LTDA R$ 85,00 Finalizada', 'Categoria', 'Combustível'],
  id_data_valor_separados: ['ID da despesa', 'EXP-1499', 'POSTO X', '03/12/2026', 'Estabelecimento', 'R$ 85,00', 'Categoria', 'Combustível', 'Finalizada'],
};
let ok = true;
for (const [n, pg] of Object.entries(casos)) {
  const r = flashPdfLer([cab, pg]); const d = r.despesas[0];
  const bom = d && d.id === 'EXP-1499' && d.valor === 85 && d.data === '2026-12-03';
  console.log(n, bom ? 'OK' : 'FALHOU', JSON.stringify(d && { id: d.id, v: d.valor, dt: d.data, st: d.status })); ok = ok && bom;
}
process.exit(ok ? 0 : 1);
