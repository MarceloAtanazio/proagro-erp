// Propósito: acrescenta ao módulo public/orcamento-extra.js os números de apoio do destaque do BP (corte necessário, vendas necessárias, meta proporcional por categoria, cenários de meta).
// Entradas: public/orcamento-extra.js. Saídas: arquivo alterado (idempotente). Como executar: node scripts/2026-12-16_orcamento_bp_destaque_modulo.js
const fs = require('fs');
const f = 'public/orcamento-extra.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
if (!s.includes('cortePct')) {
  const a = "        porCategoria: Object.entries(orcD).map(([cat, m]) => { const t = soma(m); return { cat, orcado: t, pctBP: t / vendas * 100, pctTeto: teto ? t / teto * 100 : null }; }).sort((a, b) => b.orcado - a.orcado),";
  if (!s.includes(a)) throw new Error('trecho não encontrado');
  s = s.replace(a, () => [
    "        // corte linear necessário para caber na meta, vendas que o BP precisaria ter para a mesma despesa caber, e a meta proporcional de cada categoria",
    "        cortePct: orcDAno > teto && orcDAno ? (orcDAno - teto) / orcDAno * 100 : 0,",
    "        vendasNecessarias: meta ? orcDAno / (meta / 100) : null,",
    "        cenarios: [-2, -1, 0, 1, 2].map(d => meta + d).filter(m => m > 0).map(m => { const t = vendas * m / 100; return { meta: m, teto: t, folga: t - orcDAno, pct: orcDAno / vendas * 100, vendasNecessarias: orcDAno / (m / 100), atual: m === meta }; }),",
    "        porCategoria: Object.entries(orcD).map(([cat, m]) => { const t = soma(m), alvo = orcDAno ? t * Math.min(1, teto / orcDAno) : t; return { cat, orcado: t, pctBP: t / vendas * 100, pctTeto: teto ? t / teto * 100 : null, peso: orcDAno ? t / orcDAno * 100 : 0, alvo, reduzir: Math.max(0, t - alvo) }; }).sort((a, b) => b.orcado - a.orcado),"
  ].join('\n'));
}
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
