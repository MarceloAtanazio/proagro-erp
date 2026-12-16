// Propósito: Excel do Orçamento — (1) a aba "Previsto x Realizado" passa a sair também no Resumo (antes só na análise completa), "Ano anterior" segue só no completo;
//            (2) remove um painel congelado com ySplit 0 na aba "Despesas x BP" (podia gerar aviso de reparo no Excel).
// Entradas: public/app.js. Saídas: public/app.js alterado (idempotente). Como executar: node scripts/2026-12-16_orcamento_excel_resumo_extras.js
const fs = require('fs');
const f = 'public/app.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const troca = (a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); s = s.replace(a, () => b); };
if (!s.includes('orcExtraExcelAbas(wb, a, sub, idLogo, completo)')) {
  troca("    if (completo) {\n      orcExtraExcelAbas(wb, a, sub, idLogo);\n\n", "    orcExtraExcelAbas(wb, a, sub, idLogo, completo);\n\n    if (completo) {\n");
  troca("function orcExtraExcelAbas(wb, a, sub, idLogo) {", "function orcExtraExcelAbas(wb, a, sub, idLogo, completo) {");
  troca("  const p = x.anoAnterior;\n  if (p) {\n    const ws3", "  const p = x.anoAnterior;\n  if (p && completo) {\n    const ws3");
  troca("  ws.views = [{ showGridLines: false, state: 'frozen', ySplit: 0 }];\n", "");
}
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
