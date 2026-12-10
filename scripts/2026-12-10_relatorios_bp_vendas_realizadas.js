// Propósito: Relatórios Gerenciais (tema-relatorios.js) passa a usar as vendas realizadas (quando informadas em Orçado x Realizado) como base do % de despesas,
//            e os dois cartões do BP ganham o mesmo desenho de Orçado x Realizado (vendas: previsto/realizado/atingimento; despesas: %/despesas/folga).
// Entradas: public/tema-relatorios.js e scripts/2026-12-10_relatorios_bp_bloco.txt. Saídas: o primeiro alterado. Execução: node scripts/2026-12-10_relatorios_bp_vendas_realizadas.js (raiz do repo)
const fs = require('fs');
const f = 'public/tema-relatorios.js';
let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const ini = s.indexOf('  // Business Plan: vendas previstas do ano');
const fim = s.indexOf('  function posicaoEInsights');
if (ini < 0 || fim < 0) throw new Error('trechos não encontrados');
const novo = fs.readFileSync('scripts/2026-12-10_relatorios_bp_bloco.txt', 'utf8').replace(/\r\n/g, '\n');
s = s.slice(0, ini) + novo + s.slice(fim);
const h = "$$('[data-rel-bp]', root)";
if (!s.includes(h)) throw new Error('handler não encontrado');
s = s.replace(h, () => "$$('[data-rel-vend]', root).forEach(b => { b.onclick = () => { try { sessionStorage.setItem('orc-year', String(S.ano)); } catch (e) { /* segue */ } location.hash = 'orcadoreal'; }; });\n    " + h);
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s);
console.log('ok');
