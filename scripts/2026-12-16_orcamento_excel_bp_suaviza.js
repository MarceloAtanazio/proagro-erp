// Propósito: suaviza as cores da aba "Despesas x BP" do Excel (selo e cartão de excesso em fundo claro com texto colorido, como no PDF).
// Entradas: public/app.js. Saídas: public/app.js alterado (idempotente). Como executar: node scripts/2026-12-16_orcamento_excel_bp_suaviza.js
const fs = require('fs');
const f = 'public/app.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const troca = (a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); s = s.replace(a, () => b); };
if (!s.includes('BORDA_SUAVE')) {
  troca("  const CLARA = { ok: 'FFE8F5E9', warn: 'FFFDF3DC', late: 'FFFAE8E5' }[b.estado];", "  const CLARA = { ok: 'FFE8F5E9', warn: 'FFFDF3DC', late: 'FFFAE8E5' }[b.estado];\n  const BORDA_SUAVE = { ok: 'FF96C89C', warn: 'FFECC87D', late: 'FFE2968C' }[b.estado];");
  troca("  sel.font = { name: XL_FONTE, size: 14, bold: true, color: { argb: 'FFFFFFFF' } };\n  sel.fill = fill(COR); sel.alignment", "  sel.font = { name: XL_FONTE, size: 13, bold: true, color: { argb: COR } };\n  sel.fill = fill(CLARA); sel.border = { left: { style: 'thick', color: { argb: BORDA_SUAVE } } }; sel.alignment");
  troca("t.font = { name: XL_FONTE, size: 9, bold: true, color: { argb: dest ? 'FFFFFFFF' : 'FF6E7872' } };", "t.font = { name: XL_FONTE, size: 9, bold: true, color: { argb: 'FF6E7872' } };");
  troca("v.font = { name: XL_FONTE, size: 16, bold: true, color: { argb: dest ? 'FFFFFFFF' : (c[3] || 'FF1B5E20') } };", "v.font = { name: XL_FONTE, size: 15, bold: true, color: { argb: dest ? COR : (c[3] || 'FF3C4840') } };");
  troca("[t, v].forEach(x => { x.fill = fill(dest ? COR : 'FFF4F8F5');", "[t, v].forEach(x => { x.fill = fill(dest ? CLARA : 'FFF7FAF8');");
  troca("ws.getCell(L, c1 + 1).fill = fill(dest ? COR : 'FFF4F8F5'); ws.getCell(L + 1, c1 + 1).fill = fill(dest ? COR : 'FFF4F8F5');", "ws.getCell(L, c1 + 1).fill = fill(dest ? CLARA : 'FFF7FAF8'); ws.getCell(L + 1, c1 + 1).fill = fill(dest ? CLARA : 'FFF7FAF8');");
  troca("ws.getCell(iC + i, 8).font = { name: XL_FONTE, size: 9, color: { argb: COR } };", "ws.getCell(iC + i, 8).font = { name: XL_FONTE, size: 9, color: { argb: BORDA_SUAVE } };");
  troca("color: { argb: m.despesa > m.tetoMes + 0.004 ? 'FFB23A2F' : 'FF2E7D32' } };", "color: { argb: m.despesa > m.tetoMes + 0.004 ? 'FFE2968C' : 'FF96C89C' } };");
}
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
