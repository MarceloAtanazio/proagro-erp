// Propósito: liga a análise detalhada de Viáticos aos relatórios do Orçamento (PDF Resumo/Completo e Excel) e busca o detalhamento (sub-categorias) do orçamento.
// Entradas: public/app.js, scripts/2026-12-16_orcamento_viaticos_{pdf,excel}.txt. Saídas: public/app.js alterado (idempotente). Como executar: node scripts/2026-12-16_orcamento_viaticos_aplicar.js
const fs = require('fs');
const bloco = n => fs.readFileSync(`scripts/2026-12-16_orcamento_viaticos_${n}.txt`, 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, '');
const f = 'public/app.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const troca = (a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); s = s.replace(a, () => b); };
if (!s.includes('function orcViaticosPdf(')) {
  troca('function orcExtraPdf(doc, a, secao, rodape, completo) {', bloco('pdf') + '\nfunction orcExtraPdf(doc, a, secao, rodape, completo) {');
  troca('  // ---- Comparativo com o ano anterior ----', '  // ---- Viáticos: análise detalhada ----\n  orcViaticosPdf(doc, a, secao, rodape, completo);\n\n  // ---- Comparativo com o ano anterior ----');
  troca('function orcExtraExcelAbas(wb, a, sub, idLogo, completo) {', bloco('excel'));
  troca('  // ---------- Ano anterior ----------', '  orcViaticosExcelAba(wb, a, sub, idLogo);\n\n  // ---------- Ano anterior ----------');
  troca("a.extra = orcamentoExtra({ ano: year, linhas: rows, bp, actuals, prev });", "let subsRows = []; try { subsRows = await api('/api/budgets/' + year + '/subs'); } catch (e) { /* sem detalhamento */ }\n        a.extra = orcamentoExtra({ ano: year, linhas: rows, bp, actuals, prev, subs: subsRows, rotulos: DESP_CAT_LABEL });");
}
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
