// Propósito: CORRIGE um erro meu — a chamada orcBpExcelAba tinha sido inserida na função do Excel de Fechamento de Viáticos (primeira ocorrência do comentário "Aba 1: Resumo")
//            em vez da função exportOrcamentoExcel. Remove de lá (voltava erro no Excel do fechamento) e coloca na exportação do Orçamento, antes da aba Resumo.
// Entradas: public/app.js. Saídas: public/app.js alterado (idempotente). Como executar: node scripts/2026-12-16_orcamento_excel_bp_aba_local_correto.js
const fs = require('fs');
const f = 'public/app.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const bloco = "    // ---------- Destaque: Despesas x BP (primeira aba) ----------\n    orcBpExcelAba(wb, a, sub, idLogo);\n\n";
const i0 = s.indexOf('async function exportOrcamentoExcel(');
const ocorrencias = []; let p = -1; while ((p = s.indexOf(bloco, p + 1)) >= 0) ocorrencias.push(p);
const fora = ocorrencias.filter(p => p < i0), dentro = ocorrencias.filter(p => p > i0);
fora.reverse().forEach(p => { s = s.slice(0, p) + s.slice(p + bloco.length); });
if (!dentro.length) {
  const alvo = '    // ---------- Aba 1: Resumo ----------', k = s.indexOf(alvo, s.indexOf('async function exportOrcamentoExcel('));
  if (k < 0) throw new Error('âncora não encontrada em exportOrcamentoExcel');
  s = s.slice(0, k) + bloco + s.slice(k);
}
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('removidas de fora:', fora.length, '| dentro já havia:', dentro.length);
