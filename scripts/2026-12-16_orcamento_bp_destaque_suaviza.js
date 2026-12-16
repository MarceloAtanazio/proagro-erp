// Propósito: suaviza as cores do painel BP do PDF, corrige o texto do veredito que vazava da caixa (medida com a fonte errada) e compacta o painel
//            para a tabela de cenários e a de categorias começarem na primeira página (antes sobrava um vazio).
// Entradas: scripts/2026-12-16_orcamento_bp_destaque_pdf.txt e public/app.js (função orcBpPdf). Saídas: ambos alterados. Como executar: node scripts/2026-12-16_orcamento_bp_destaque_suaviza.js
const fs = require('fs');
const T = 'scripts/2026-12-16_orcamento_bp_destaque_pdf.txt';
let t = fs.readFileSync(T, 'utf8').replace(/\r\n/g, '\n');
const troca = (a, b) => { if (!t.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); t = t.replace(a, () => b); };
if (!t.includes('SUAVE')) {
  // paleta: texto forte só em detalhes; fundos e barras em tons claros
  troca("  const COR_CLARA = ", "  const SUAVE = { ok: [150, 200, 156], warn: [236, 200, 125], late: [226, 150, 140] }[b.estado];\n  const COR_CLARA = ");
  troca("  if (yIni + 100 > H - 18)", "  if (yIni + 70 > H - 18)");
  // faixa de título clara
  troca("  doc.setFillColor(...REL_VERDE); doc.roundedRect(X0, y, CW, 10, 1.5, 1.5, 'F');\n  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(255, 255, 255);",
        "  doc.setFillColor(...REL_VERDE_CLARO); doc.roundedRect(X0, y, CW, 10, 1.5, 1.5, 'F');\n  doc.setFillColor(...REL_VERDE); doc.rect(X0, y, 1.6, 10, 'F');\n  doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...REL_VERDE);");
  troca("  doc.setFillColor(...COR); doc.roundedRect(X0 + CW - tw - 3, y + 1.8, tw, 6.4, 1.5, 1.5, 'F');\n  doc.setFontSize(8.5); doc.text(selo,",
        "  doc.setFillColor(...COR_CLARA); doc.setDrawColor(...SUAVE); doc.setLineWidth(0.3); doc.roundedRect(X0 + CW - tw - 3, y + 1.8, tw, 6.4, 1.5, 1.5, 'FD');\n  doc.setTextColor(...COR); doc.setFontSize(8); doc.text(selo,");
  // cartões: o 4º também em tom claro
  troca("const gap = 4, cw = (CW - gap * 3) / 4, ch = 25;", "const gap = 4, cw = (CW - gap * 3) / 4, ch = 22;");
  troca("    doc.setFillColor(...(destaque ? COR : [244, 248, 245])); doc.roundedRect(cx, y, cw, ch, 2, 2, 'F');\n    if (!destaque) { doc.setDrawColor(210, 222, 214); doc.setLineWidth(0.2); doc.roundedRect(cx, y, cw, ch, 2, 2, 'S'); }\n    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.8); doc.setTextColor(...(destaque ? [255, 255, 255] : REL_CINZA));",
        "    doc.setFillColor(...(destaque ? COR_CLARA : [247, 250, 248])); doc.roundedRect(cx, y, cw, ch, 2, 2, 'F');\n    doc.setDrawColor(...(destaque ? SUAVE : [218, 228, 221])); doc.setLineWidth(0.25); doc.roundedRect(cx, y, cw, ch, 2, 2, 'S');\n    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.6); doc.setTextColor(...REL_CINZA);");
  troca("    doc.text(c[0], cx + 4, y + 6.5);\n    doc.setFontSize(15); doc.setTextColor(...(destaque ? [255, 255, 255] : (i === 2 ? COR : REL_VERDE)));\n    doc.text(c[1], cx + 4, y + 15.5);\n    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.2); doc.setTextColor(...(destaque ? [255, 255, 255] : REL_CINZA));\n    doc.text(c[2], cx + 4, y + 21.5);",
        "    doc.text(c[0], cx + 4, y + 6);\n    doc.setFontSize(13.5); doc.setTextColor(...(destaque || i === 2 ? COR : [60, 72, 64]));\n    doc.text(c[1], cx + 4, y + 14);\n    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...REL_CINZA);\n    doc.text(c[2], cx + 4, y + 19);");
  troca("  y += ch + 8;", "  y += ch + 7;");
  // medidor mais fino e em pastel
  troca("px = v => X0 + (v / esc) * CW, bh = 7;", "px = v => X0 + (v / esc) * CW, bh = 5;");
  troca("doc.setFillColor(232, 238, 234); doc.roundedRect(X0, y, CW, bh, 1.5, 1.5, 'F');", "doc.setFillColor(238, 242, 239); doc.roundedRect(X0, y, CW, bh, 1.5, 1.5, 'F');");
  troca("doc.setFillColor(46, 125, 50); doc.rect(X0, y, Math.max(0.5, px(ate) - X0), bh, 'F');", "doc.setFillColor(150, 200, 156); doc.rect(X0, y, Math.max(0.5, px(ate) - X0), bh, 'F');");
  troca("doc.setFillColor(...(b.estado === 'warn' ? [214, 150, 20] : [178, 58, 47])); doc.rect(px(b.meta)", "doc.setFillColor(...SUAVE); doc.rect(px(b.meta)");
  troca("doc.setDrawColor(30, 38, 32); doc.setLineWidth(0.7); doc.line(px(b.meta), y - 2, px(b.meta), y + bh + 2);", "doc.setDrawColor(90, 100, 94); doc.setLineWidth(0.5); doc.line(px(b.meta), y - 1.5, px(b.meta), y + bh + 1.5);");
  troca("doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(30, 38, 32);\n  doc.text('Meta '", "doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(90, 100, 94);\n  doc.text('Meta '");
  troca("  y += bh + 12;", "  y += bh + 10;");
  // veredito: mede o texto com a MESMA fonte com que será escrito; caixa clara
  troca("  const linhas = doc.splitTextToSize(verdes + (top ? '  Maiores pesos: ' + top + '.' : ''), CW - 10);\n  const vh = linhas.length * 4.4 + 6;\n  doc.setFillColor(...COR_CLARA); doc.roundedRect(X0, y, CW, vh, 1.5, 1.5, 'F');\n  doc.setFillColor(...COR); doc.rect(X0, y, 1.6, vh, 'F');\n  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.8); doc.setTextColor(40, 46, 42);\n  doc.text(linhas, X0 + 5, y + 5.2);",
        "  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);\n  const linhas = doc.splitTextToSize(verdes + (top ? '  Maiores pesos: ' + top + '.' : ''), CW - 14);\n  const vh = linhas.length * 4.3 + 5;\n  doc.setFillColor(...COR_CLARA); doc.roundedRect(X0, y, CW, vh, 1.5, 1.5, 'F');\n  doc.setFillColor(...SUAVE); doc.rect(X0, y, 1.6, vh, 'F');\n  doc.setTextColor(50, 58, 53);\n  doc.text(linhas, X0 + 6, y + 5);");
  troca("const sec = t => { let yy = doc.lastAutoTable.finalY + 9; if (yy + 40 > H - 18)", "const sec = t => { let yy = doc.lastAutoTable.finalY + 8; if (yy + 28 > H - 18)");
  // barras das tabelas em pastel
  troca("barra(h.cell, b.porCategoria[h.row.index].peso / maxPeso, COR);", "barra(h.cell, b.porCategoria[h.row.index].peso / maxPeso, SUAVE);");
  troca("m.despesa > m.tetoMes + 0.004 ? [178, 58, 47] : [46, 125, 50]", "m.despesa > m.tetoMes + 0.004 ? [226, 150, 140] : [150, 200, 156]");
  // cenários logo após o veredito (ocupa o vazio da 1ª página); categorias e meses em seguida
  const ci = t.indexOf("  // ---- cenários de meta ----"), ce = t.lastIndexOf('}');
  const cen = t.slice(ci, ce); t = t.slice(0, ci) + t.slice(ce);
  troca("  // ---- por categoria ----", cen + "\n  // ---- por categoria ----");
}
fs.writeFileSync(T, t);
// aplica no app.js: troca a função orcBpPdf inteira pela versão do bloco
let s = fs.readFileSync('public/app.js', 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const i = s.indexOf('function orcBpPdf('), j = s.indexOf('function orcExtraPdf(');
if (i < 0 || j < i) throw new Error('função orcBpPdf não encontrada');
const nova = t.slice(t.indexOf('function orcBpPdf('), t.length).replace(/\n+$/, '\n\n');
s = s.slice(0, i) + nova + s.slice(j);
fs.writeFileSync('public/app.js', crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
