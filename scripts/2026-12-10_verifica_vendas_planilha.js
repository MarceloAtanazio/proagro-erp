// Propósito: testar vendasPlanilhaLer (public/vendas-planilha.js) com a planilha real gestao_propostas.xlsx.
// Entradas: caminho do xlsx (arg 1) e o ano (arg 2, padrão 2026). Saídas: resumo e "OK" se o total da regra confere com o esperado (arg 3, opcional).
// Execução: node scripts/2026-12-10_verifica_vendas_planilha.js "<xlsx>" 2026 [total esperado]
const XLSX = require('xlsx');
const { vendasPlanilhaLer } = require('../public/vendas-planilha.js');
const wb = XLSX.readFile(process.argv[2]);
const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { raw: true, defval: '' });
const ano = Number(process.argv[3] || 2026);
const r = vendasPlanilhaLer(linhas, ano);
console.log({ ok: r.ok, erro: r.erro, qtd: r.qtd, total: r.total, ate: r.ate, avisos: r.avisos.slice(0, 5) });
console.log('ignoradas:', r.ignoradas);
console.log('por mês:', r.valores.map((v, i) => String(i + 1).padStart(2, '0') + ': ' + r.qtds[i] + ' / ' + v.toFixed(2)).join(' | '));
console.log('soma dos meses:', r.valores.reduce((t, v) => t + v, 0).toFixed(2));
if (process.argv[4]) { const esp = Number(process.argv[4]); if (Math.abs(r.total - esp) > 0.005) { console.error('FALHOU: esperado', esp); process.exit(1); } console.log('OK'); }
// planilha errada deve dar erro claro
console.log('teste planilha errada:', vendasPlanilhaLer([{ a: 1, b: 2 }], ano).erro);
