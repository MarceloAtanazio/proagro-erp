// Propósito: dá destaque à análise despesas × Business Plan nos relatórios do Orçamento Anual — painel de abertura no PDF (Resumo e Completo, logo na primeira página) e aba própria em primeiro lugar no Excel.
// Entradas: public/app.js, scripts/2026-12-16_orcamento_bp_destaque_{pdf,excel}.txt. Saídas: public/app.js alterado (idempotente). Como executar: node scripts/2026-12-16_orcamento_bp_destaque_aplicar.js
const fs = require('fs');
const bloco = n => fs.readFileSync(`scripts/2026-12-16_orcamento_bp_destaque_${n}.txt`, 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, '');
const f = 'public/app.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const troca = (a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 90)); s = s.replace(a, () => b); };
if (!s.includes('function orcBpPdf(')) {
  // PDF: tira o bloco antigo do BP de dentro de orcExtraPdf e cria o painel
  const i = s.indexOf('  // ---- Despesas orçadas × Business Plan ----'), j = s.indexOf('  // ---- Previsto × Realizado ----');
  if (i < 0 || j < i) throw new Error('bloco BP antigo não encontrado');
  s = s.slice(0, i) + s.slice(j);
  troca('function orcExtraPdf(doc, a, secao, rodape, completo) {', bloco('pdf') + '\nfunction orcExtraPdf(doc, a, secao, rodape, completo) {');
  troca("    bloco('Receitas orçadas', a.receitas);\n    bloco('Despesas orçadas', a.despesas);\n    orcExtraPdf(doc, a, secao, rodape, false);", "    orcBpPdf(doc, a, rodape, 49);\n    bloco('Receitas orçadas', a.receitas);\n    bloco('Despesas orçadas', a.despesas);\n    orcExtraPdf(doc, a, secao, rodape, false);");
  troca("    // ---- 1 e 2. Grades mensais ----", "    // ---- Destaque: despesas x Business Plan (abre o relatório) ----\n    orcBpPdf(doc, a, rodape, 67);\n\n    // ---- 1 e 2. Grades mensais ----");
  // Excel: aba própria em primeiro lugar; sai o bloco do BP do Resumo e do conjunto de abas extras
  troca('function orcExtraExcelAbas(wb, a, sub, idLogo) {', bloco('excel'));
  const k = s.indexOf('  // ---------- Despesas x BP ----------\n  if (x.bp) {'), l = s.indexOf('  // ---------- Previsto x Realizado ----------');
  if (k < 0 || l < k) throw new Error('aba BP antiga não encontrada');
  s = s.slice(0, k) + s.slice(l);
  troca("\n    L += 3;\n    L = orcExtraExcelResumo(ws1, L, a.extra);\n", "\n");
  troca("    // ---------- Aba 1: Resumo ----------", "    // ---------- Destaque: Despesas x BP (primeira aba) ----------\n    orcBpExcelAba(wb, a, sub, idLogo);\n\n    // ---------- Aba 1: Resumo ----------");
  // alertas do BP no Excel/PDF já vêm de a.extra.alertas
}
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
