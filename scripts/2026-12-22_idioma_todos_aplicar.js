// Propósito: liga a escolha de idioma (PT-BR / ES-MX) às exportações embutidas em telas (Contas a Pagar, Fluxo de Caixa, DRE, seleção manual) e ao nome/tradução dos Excel gerados com ExcelJS.
// Entradas: public/app.js, public/tema-listas.js, public/tema-relatorios.js. Saídas: os mesmos arquivos alterados (idempotente).
// Como executar: node scripts/2026-12-22_idioma_todos_aplicar.js
const fs = require('fs');
function edita(f, pares) {
  let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  for (const [de, para, marca, vezes] of pares) {
    if (s.includes(marca)) continue;
    const n = s.split(de).length - 1;
    if (n !== (vezes || 1)) throw new Error(f + ': ' + n + ' ocorrências de: ' + de.slice(0, 70));
    s = s.split(de).join(para);
  }
  fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s);
}
edita('public/app.js', [
  // ajudante global: executa uma exportação perguntando o idioma (sem o módulo, executa direto)
  ["const todayISO = () => new Date().toLocaleDateString('en-CA');", "const todayISO = () => new Date().toLocaleDateString('en-CA');\n// Exportações embutidas em telas passam por aqui: perguntam o idioma (PT-BR / ES-MX) e traduzem o arquivo (public/orcamento-idioma.js).\nconst comIdiomaRel = fn => (window.orcIdioma ? window.orcIdioma.executa(fn) : fn());", 'const comIdiomaRel ='],
  // Contas a Pagar
  ["  const exportarPagarExcel = () => {\n    if (!window.XLSX)", "  const exportarPagarExcel = () => comIdiomaRel(() => {\n    if (!window.XLSX)", 'const exportarPagarExcel = () => comIdiomaRel'],
  ["    XLSX.writeFile(pagarMontarExcel(lastFiltered), `contas_a_pagar_${todayISO()}.xlsx`);\n    toast('Excel exportado.');\n  };", "    XLSX.writeFile(pagarMontarExcel(lastFiltered), `contas_a_pagar_${todayISO()}.xlsx`);\n    toast('Excel exportado.');\n  });", 'toast(\'Excel exportado.\');\n  });'],
  ["const exportarPagarPDF = () => exportPagarPDF(lastFiltered, pagarFiltrosTexto('pt'));", "const exportarPagarPDF = () => comIdiomaRel(() => exportPagarPDF(lastFiltered, pagarFiltrosTexto('pt')));", 'comIdiomaRel(() => exportPagarPDF(lastFiltered'],
  // Fluxo de Caixa (Excel embutido)
  ["  const exportXLSXCompleto = () => {\n    if (!window.XLSX)", "  const exportXLSXCompleto = () => comIdiomaRel(() => {\n    if (!window.XLSX)", 'const exportXLSXCompleto = () => comIdiomaRel'],
  ["    XLSX.writeFile(wb, `fluxo_de_caixa_completo_${todayISO()}.xlsx`);\n    toast('Excel exportado.');\n  };", "    XLSX.writeFile(wb, `fluxo_de_caixa_completo_${todayISO()}.xlsx`);\n    toast('Excel exportado.');\n  });", 'fluxo_de_caixa_completo_${todayISO()}.xlsx`);\n    toast(\'Excel exportado.\');\n  });'],
  ["  const exportXLSXResumo = async () => {\n    if (!window.XLSX)", "  const exportXLSXResumo = () => comIdiomaRel(async () => {\n    if (!window.XLSX)", 'const exportXLSXResumo = () => comIdiomaRel'],
  ["    } catch (e) { toast(e.message || 'Não foi possível gerar o Excel resumido.'); }\n  };", "    } catch (e) { toast(e.message || 'Não foi possível gerar o Excel resumido.'); }\n  });", "Não foi possível gerar o Excel resumido.'); }\n  });"],
  // Excel (ExcelJS): traduz antes de gravar — Orçamento já tem; os demais:
  ["    const buf = await wb.xlsx.writeBuffer();\n    aporteBaixarPlanilha(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `contas_a_pagar_fechamento", "    if (window.orcIdioma) window.orcIdioma.excel(wb);\n    const buf = await wb.xlsx.writeBuffer();\n    aporteBaixarPlanilha(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `contas_a_pagar_fechamento", 'excel(wb);\n    const buf = await wb.xlsx.writeBuffer();\n    aporteBaixarPlanilha(new Blob([buf], { type: \'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\' }), `contas_a_pagar_fechamento'],
  ["aporteBaixarPlanilha(blob, nomeArquivo) {\n  const url = URL.createObjectURL(blob);\n  const a = document.createElement('a');\n  a.href = url; a.download = nomeArquivo;", "aporteBaixarPlanilha(blob, nomeArquivo) {\n  const url = URL.createObjectURL(blob);\n  const a = document.createElement('a');\n  a.href = url; a.download = window.orcIdioma ? window.orcIdioma.sufixa(nomeArquivo) : nomeArquivo;", 'orcIdioma.sufixa(nomeArquivo)']
]);
// demais pontos com writeBuffer sem tradução: insere a chamada onde ainda não existe
{
  const f = 'public/app.js'; let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  const linhas = s.split('\n'); let n = 0;
  for (let i = 0; i < linhas.length; i++) {
    if (/^\s*const buf = await wb\.xlsx\.writeBuffer\(\);/.test(linhas[i]) && !/orcIdioma\.excel\(wb\)/.test(linhas[i - 1] || '')) {
      const ind = linhas[i].match(/^\s*/)[0]; linhas.splice(i, 0, ind + 'if (window.orcIdioma) window.orcIdioma.excel(wb);'); i++; n++;
    }
  }
  s = linhas.join('\n'); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('writeBuffer ajustados:', n);
}
edita('public/tema-listas.js', [
  ["if (formato === 'excel') { if (!window.XLSX) return toast('Biblioteca de Excel ainda carregando.'); XLSX.writeFile(pagarMontarExcel(sel), `contas_a_pagar_selecao_${hoje}.xlsx`); toast('Excel exportado.'); }",
   "if (formato === 'excel') { if (!window.XLSX) return toast('Biblioteca de Excel ainda carregando.'); comIdiomaRel(() => { XLSX.writeFile(pagarMontarExcel(sel), `contas_a_pagar_selecao_${hoje}.xlsx`); toast('Excel exportado.'); }); }", 'comIdiomaRel(() => { XLSX.writeFile(pagarMontarExcel(sel)'],
  ["else exportPagarPDF(sel, 'Seleção manual (' + sel.length + ' título(s))');", "else comIdiomaRel(() => exportPagarPDF(sel, 'Seleção manual (' + sel.length + ' título(s))'));", 'comIdiomaRel(() => exportPagarPDF(sel']
]);
edita('public/tema-relatorios.js', [
  ["if (x) x.onclick = () => exportarExcel(m, d, ate);", "if (x) x.onclick = () => comIdiomaRel(() => exportarExcel(m, d, ate));", 'comIdiomaRel(() => exportarExcel']
]);
console.log('ok');
