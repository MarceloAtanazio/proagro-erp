// Propósito: liga o seletor de idioma (PT-BR / ES-MX) à exportação do Orçamento Anual (PDF e Excel).
// Entradas: public/app.js, public/index.html. Saídas: os mesmos arquivos alterados (idempotente).
// Como executar: node scripts/2026-12-22_orcamento_idioma_aplicar.js  (o módulo public/orcamento-idioma.js já deve existir)
const fs = require('fs');
function edita(f, pares) {
  let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  for (const [de, para, marca] of pares) {
    if (s.includes(marca)) continue;
    const n = s.split(de).length - 1;
    if (n !== 1) throw new Error(f + ': trecho com ' + n + ' ocorrências: ' + de.slice(0, 60));
    s = s.replace(de, () => para);
  }
  fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s);
}
edita('public/app.js', [
  // 1) PDF: traduz a saída do jsPDF (no-op quando o idioma não é espanhol)
  ["  const doc = new jsPDF({ orientation: opts.orientation || 'landscape', unit: 'mm', format: 'a4' });\n  const pageW = doc.internal.pageSize.getWidth();\n\n  doc.setFillColor(...REL_VERDE); doc.rect(0, 0, pageW, 3, 'F');",
   "  const doc = new jsPDF({ orientation: opts.orientation || 'landscape', unit: 'mm', format: 'a4' });\n  if (window.orcIdioma) window.orcIdioma.pdf(doc); // só age na exportação do Orçamento em espanhol\n  const pageW = doc.internal.pageSize.getWidth();\n\n  doc.setFillColor(...REL_VERDE); doc.rect(0, 0, pageW, 3, 'F');",
   'window.orcIdioma.pdf(doc)'],
  // 2) nomes dos arquivos
  ["doc.save(`orcamento_${a.ano}_resumo_${todayISO()}.pdf`);", "doc.save(`orcamento_${a.ano}_resumo_${todayISO()}${window.orcIdioma ? window.orcIdioma.sufixo() : ''}.pdf`);", "_resumo_${todayISO()}${window.orcIdioma"],
  ["doc.save(`orcamento_${a.ano}_completo_${todayISO()}.pdf`);", "doc.save(`orcamento_${a.ano}_completo_${todayISO()}${window.orcIdioma ? window.orcIdioma.sufixo() : ''}.pdf`);", "_completo_${todayISO()}${window.orcIdioma"],
  // 3) Excel: traduz antes de gravar
  ["    const buf = await wb.xlsx.writeBuffer();\n    aporteBaixarPlanilha(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),\n      `orcamento_${a.ano}_${completo ? 'completo' : 'resumo'}_${todayISO()}.xlsx`);",
   "    if (window.orcIdioma) window.orcIdioma.excel(wb); // só age em espanhol\n    const buf = await wb.xlsx.writeBuffer();\n    aporteBaixarPlanilha(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),\n      `orcamento_${a.ano}_${completo ? 'completo' : 'resumo'}_${todayISO()}${window.orcIdioma ? window.orcIdioma.sufixo() : ''}.xlsx`);",
   'window.orcIdioma.excel(wb)'],
  // 4) modal: pergunta o idioma
  ["        : 'Os dois seguem o padrão de relatório da plataforma.'}</p>`,\n    [\n      { label: 'Cancelar', onClick: closeModal },\n      { label: 'Excel', onClick: () => { closeModal(); gerarOrcamentoRelatorio(tipo, 'excel'); } },\n      { label: 'PDF', cls: 'primary', onClick: () => { closeModal(); gerarOrcamentoRelatorio(tipo, 'pdf'); } }\n    ]);",
   "        : 'Os dois seguem o padrão de relatório da plataforma.'}</p>\n     <p style=\"font-size:13.5px; color:var(--ink-2); margin-top:16px\">Em qual idioma?</p>\n     <div style=\"display:flex; gap:18px; margin-top:8px; font-size:13.5px\">\n       <label style=\"display:flex; gap:6px; align-items:center; cursor:pointer\"><input type=\"radio\" name=\"orc-idioma\" value=\"pt\" ${localStorage.getItem('orc_idioma') === 'es' ? '' : 'checked'}> Português (PT-BR)</label>\n       <label style=\"display:flex; gap:6px; align-items:center; cursor:pointer\"><input type=\"radio\" name=\"orc-idioma\" value=\"es\" ${localStorage.getItem('orc_idioma') === 'es' ? 'checked' : ''}> Español (ES-MX)</label>\n     </div>`,\n    [\n      { label: 'Cancelar', onClick: closeModal },\n      { label: 'Excel', onClick: () => { const i = orcIdiomaEscolhido(); closeModal(); gerarOrcamentoRelatorio(tipo, 'excel', i); } },\n      { label: 'PDF', cls: 'primary', onClick: () => { const i = orcIdiomaEscolhido(); closeModal(); gerarOrcamentoRelatorio(tipo, 'pdf', i); } }\n    ]);\n  // Lê o idioma marcado no modal (e lembra a escolha para a próxima exportação).\n  const orcIdiomaEscolhido = () => {\n    const el = document.querySelector('input[name=\"orc-idioma\"]:checked');\n    const i = el && el.value === 'es' ? 'es' : 'pt';\n    try { localStorage.setItem('orc_idioma', i); } catch (e) { /* sem armazenamento */ }\n    return i;\n  };",
   'orcIdiomaEscolhido = () =>'],
  // 5) geração: define o idioma durante a montagem e limpa no fim
  ["  async function gerarOrcamentoRelatorio(tipo, formato) {\n    try {", "  async function gerarOrcamentoRelatorio(tipo, formato, idioma) {\n    window.ORC_IDIOMA = idioma === 'es' ? 'es' : 'pt';\n    try {", 'window.ORC_IDIOMA = idioma'],
  ["      if (formato === 'excel') return exportOrcamentoExcel(a, tipo === 'completo');\n      return tipo === 'completo' ? exportOrcamentoCompletoPDF(a) : exportOrcamentoResumoPDF(a);\n    } catch (e) {\n      toast(e.message || 'Não foi possível montar o relatório.');\n    }\n  }",
   "      if (formato === 'excel') return await exportOrcamentoExcel(a, tipo === 'completo');\n      return tipo === 'completo' ? exportOrcamentoCompletoPDF(a) : exportOrcamentoResumoPDF(a);\n    } catch (e) {\n      toast(e.message || 'Não foi possível montar o relatório.');\n    } finally {\n      window.ORC_IDIOMA = 'pt'; // os demais relatórios seguem em português\n    }\n  }", "window.ORC_IDIOMA = 'pt'; // os demais"]
]);
edita('public/index.html', [['  <script src="/orcamento-extra.js"></script>\n', '  <script src="/orcamento-extra.js"></script>\n  <script src="/orcamento-idioma.js"></script>\n', 'orcamento-idioma.js']]);
console.log('ok');
