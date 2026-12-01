// Proposito: substitui renderOrcamento() em public/app.js pela nova tela do Orcamento Anual (abas Despesas/Receitas/
//   Resultado, KPIs, leitura rapida, comparacao com o realizado do ano anterior, colar do Excel, reajuste por linha,
//   copiar de outro ano, barra de alteracoes nao salvas). Reaproveita, sem mudar, o bloco de exportacao existente.
// Entradas: public/app.js e scripts/2026-12-01_orcamento_render.txt (corpo novo ate o comentario "exportar").
// Saidas: public/app.js alterado no lugar (preserva CRLF/LF).
// Como executar: node scripts/2026-12-01_orcamento_aplicar.js
const fs = require('fs');
const p = 'public/app.js';
let s = fs.readFileSync(p, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const novo = fs.readFileSync('scripts/2026-12-01_orcamento_render.txt', 'utf8').replace(/\r\n/g, '\n');
const ini = s.indexOf('async function renderOrcamento() {');
const exp0 = s.indexOf("  // Exportar: mesma lógica do de Viáticos", ini);
const exp1 = s.indexOf('  // O total da CATEGORIA soma as linhas', exp0);
const fim = s.indexOf('// ============================================================\n// ORÇADO x REALIZADO\n', exp1);
if ([ini, exp0, exp1, fim].some(x => x < 0)) throw new Error('ancoras nao encontradas ' + [ini, exp0, exp1, fim]);
const exportBloco = s.slice(exp0, exp1).trimEnd() + '\n}\n\n';
s = s.slice(0, ini) + novo + exportBloco + s.slice(fim);
const a = "orcamento: ['[data-addcat]', '[data-addcc]', '[data-delcat]', '[data-fill]', '[data-delline]', '#btn-save', 'input[data-month]']";
if (s.split(a).length !== 2) throw new Error('lista somente leitura');
s = s.replace(a, () => "orcamento: ['[data-addcat]', '[data-addcc]', '[data-delcat]', '[data-fill]', '[data-orc-reaj]', '[data-delline]', '#btn-save', '#orc-dirty-save', '#orc-copiar', 'input[data-month]']");
if (crlf) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(p, s); console.log('ok');
