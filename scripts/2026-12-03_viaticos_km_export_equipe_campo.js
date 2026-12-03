// Proposito: Viaticos — (1) relatorios exportados (Resumo Excel/PDF e Fechamento Excel/PDF) ganham o reembolso de km
//   (veiculo proprio, aprovado) por OT e o "custo total" (comprovado + km); (2) filtro "Equipe de campo" na lista
//   (departamento Campo ou cargo com "campo": gerente, coordenadores e tecnicos) para analisar so o campo.
//   A API da lista passa a devolver colaborador_departamento, km_reembolso, km_rodado e km_a_aprovar por solicitacao.
// Entradas: api/index.js e public/app.js. Saidas: os dois arquivos alterados no lugar (preserva CRLF/LF).
// Como executar (na raiz do projeto): node scripts/2026-12-03_viaticos_km_export_equipe_campo.js
const fs = require('fs');
function editar(p, fn) {
  let s = fs.readFileSync(p, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  const rep = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(p + ' trecho (' + n + '): ' + a.slice(0, 90)); s = s.replace(a, () => b); };
  fn(rep);
  if (crlf) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(p, s);
}

editar('api/index.js', rep => {
  rep("      c.veiculo_placa AS colaborador_veiculo_placa, c.veiculo_modelo AS colaborador_veiculo_modelo,\n      COALESCE((SELECT SUM(d.valor)",
`      c.veiculo_placa AS colaborador_veiculo_placa, c.veiculo_modelo AS colaborador_veiculo_modelo,
      (SELECT v.departamento FROM erp_rh_vinculos v WHERE v.colaborador_id = c.id ORDER BY v.admissao DESC NULLS LAST, v.id DESC LIMIT 1) AS colaborador_departamento,
      -- Reembolso de km (veículo próprio) da OT: aprovado entra no custo; enviado ainda aguarda aprovação.
      COALESCE((SELECT SUM(k.valor_reembolso) FROM erp_viaticos_km k WHERE k.solicitacao_id=s.id AND k.status='aprovado'), 0) AS km_reembolso,
      COALESCE((SELECT SUM(k.km_rodado) FROM erp_viaticos_km k WHERE k.solicitacao_id=s.id AND k.status='aprovado' AND k.modelo='proprio'), 0) AS km_rodado,
      COALESCE((SELECT SUM(k.valor_reembolso) FROM erp_viaticos_km k WHERE k.solicitacao_id=s.id AND k.status='enviado'), 0) AS km_a_aprovar,
      COALESCE((SELECT SUM(d.valor)`);
  rep("valor_devolvido: n(r.valor_devolvido), valor_pendencia: n(r.valor_pendencia), valor_comprovado: n(r.valor_comprovado) })));\n}));\n\nconst MOTIVO_OPTIONS",
      "valor_devolvido: n(r.valor_devolvido), valor_pendencia: n(r.valor_pendencia), valor_comprovado: n(r.valor_comprovado),\n    km_reembolso: n(r.km_reembolso), km_rodado: n(r.km_rodado), km_a_aprovar: n(r.km_a_aprovar) })));\n}));\n\nconst MOTIVO_OPTIONS");
});

editar('public/app.js', rep => {
  // ---- helpers
  rep("const vlr = x => Number(x) || 0;\n",
`const vlr = x => Number(x) || 0;
// Equipe de campo = gerente, coordenadores e técnicos: departamento "Campo" no RH ou cargo com "campo".
const viaEhCampo = s => /^campo$/i.test(String(s.colaborador_departamento || '').trim()) || /campo/i.test(String(s.colaborador_cargo || ''));
// Custo total da OT = o que foi comprovado + o reembolso de km aprovado (veículo próprio).
const viaCustoTotal = s => vlr(s.valor_comprovado) + vlr(s.km_reembolso);
`);
  // ---- Resumo Excel
  rep("['Colaborador', 'Tier', 'Local', 'OT', 'Destinos', 'Início', 'Fim', 'Liberado', 'Comprovado', 'Devolvido', 'Pendência', 'Status'],",
      "['Colaborador', 'Tier', 'Local', 'OT', 'Destinos', 'Início', 'Fim', 'Liberado', 'Comprovado', 'Devolvido', 'Pendência', 'Status', 'Cargo', 'Equipe de campo', 'Km rodado (próprio)', 'Reembolso de km', 'Custo total (comprovado + km)'],");
  rep("s.valor_devolvido, s.pendencia_resolvida ? 0 : s.valor_pendencia, VIA_STATUS_LABEL[s.status]])\n  ];",
      "s.valor_devolvido, s.pendencia_resolvida ? 0 : s.valor_pendencia, VIA_STATUS_LABEL[s.status],\n      s.colaborador_cargo || '', viaEhCampo(s) ? 'Sim' : 'Não', vlr(s.km_rodado), vlr(s.km_reembolso), viaCustoTotal(s)])\n  ];");
  rep("['H', 'I', 'J', 'K'].forEach(col => { const cell = ws[col + (i + 1)]; if (cell) cell.z = MONEY_FMT; }); }",
      "['H', 'I', 'J', 'K', 'P', 'Q'].forEach(col => { const cell = ws[col + (i + 1)]; if (cell) cell.z = MONEY_FMT; }); }");
  // ---- Resumo PDF
  rep("Total comprovado: ${brl(totalComp)}`);\n\n    doc.autoTable(relatorioTabelaEstilo(rodape, {\n      startY: 50,\n      head: [['Colaborador', 'Tier', 'Local / OT', 'Período', 'Liberado', 'Comprovado', 'Status']],",
      "Total comprovado: ${brl(totalComp)}  ·  Reembolso de km: ${brl(rows.reduce((s2, r) => s2 + vlr(r.km_reembolso), 0))}  ·  Custo total: ${brl(rows.reduce((s2, r) => s2 + viaCustoTotal(r), 0))}`);\n\n    doc.autoTable(relatorioTabelaEstilo(rodape, {\n      startY: 50,\n      head: [['Colaborador', 'Tier', 'Local / OT', 'Período', 'Liberado', 'Comprovado', 'Reembolso km', 'Custo total', 'Status']],");
  rep("brl(s.valor_liberado), brl(s.valor_comprovado), VIA_STATUS_LABEL[s.status]]),\n      styles:",
      "brl(s.valor_liberado), brl(s.valor_comprovado), brl(vlr(s.km_reembolso)), brl(viaCustoTotal(s)), VIA_STATUS_LABEL[s.status]]),\n      styles:");
  rep("columnStyles: { 4: { halign: 'right' }, 5: { halign: 'right' } },\n      didParseCell: hook => {\n        if (hook.section === 'body' && hook.column.index === 6) {",
      "columnStyles: { 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } },\n      didParseCell: hook => {\n        if (hook.section === 'body' && hook.column.index === 8) {");
  // ---- Fechamento: dados
  rep("    comprovado: sols.reduce((a, s) => a + vlr(s.valor_comprovado), 0),\n    devolvido: sols.reduce((a, s) => a + vlr(s.valor_devolvido), 0),\n    pendencia: sols.reduce((a, s) => a + pendenciaDe(s), 0)\n  };",
      "    comprovado: sols.reduce((a, s) => a + vlr(s.valor_comprovado), 0),\n    km: sols.reduce((a, s) => a + vlr(s.km_reembolso), 0),\n    devolvido: sols.reduce((a, s) => a + vlr(s.valor_devolvido), 0),\n    pendencia: sols.reduce((a, s) => a + pendenciaDe(s), 0)\n  };");
  rep("      comprovado: dele.reduce((a, s) => a + vlr(s.valor_comprovado), 0),\n      devolvido: dele.reduce",
      "      comprovado: dele.reduce((a, s) => a + vlr(s.valor_comprovado), 0),\n      km: dele.reduce((a, s) => a + vlr(s.km_reembolso), 0),\n      devolvido: dele.reduce");
  // ---- Fechamento PDF (faixa)
  rep("Comprovado: ${brl(k.comprovado)}  ·  Devolvido: ${brl(k.devolvido)}  ·  Pendência: ${brl(k.pendencia)}`);",
      "Comprovado: ${brl(k.comprovado)}  ·  Reembolso de km: ${brl(k.km)}  ·  Custo total: ${brl(k.comprovado + k.km)}  ·  Devolvido: ${brl(k.devolvido)}  ·  Pendência: ${brl(k.pendencia)}`);");
  // ---- Fechamento Excel
  rep("      ['Pendência em aberto', null, null, null, k.pendencia, null]\n    ], [2, 3, 4, 5], ['left', C, R, R, R, R]);",
      "      ['Pendência em aberto', null, null, null, k.pendencia, null],\n      ['Reembolso de km (veículo próprio)', null, null, null, k.km, null],\n      ['Custo total (comprovado + km)', null, null, null, k.comprovado + k.km, null]\n    ], [2, 3, 4, 5], ['left', C, R, R, R, R]);");
  rep("[34, 12, 18, 18, 18, 18], 'Gastos por colaborador');\n    aporteXlCabecalhoColunas(ws2, L, ['Colaborador', 'Viagens', 'Liberado', 'Comprovado', 'Devolvido', 'Pendência'], ['left', C, R, R, R, R]); L++;\n    L = aporteXlCorpo(ws2, L, f.porColaborador.map(l => [l.nome, l.viagens, l.liberado, l.comprovado, l.devolvido, l.pendencia]),\n      [2, 3, 4, 5], ['left', C, R, R, R, R]);\n    aporteXlTotal(ws2, L, ['Total', k.solicitacoes, k.liberado, k.comprovado, k.devolvido, k.pendencia], [2, 3, 4, 5], ['left', C, R, R, R, R]);",
      "[34, 12, 18, 18, 18, 18, 18, 20], 'Gastos por colaborador');\n    aporteXlCabecalhoColunas(ws2, L, ['Colaborador', 'Viagens', 'Liberado', 'Comprovado', 'Devolvido', 'Pendência', 'Reembolso de km', 'Custo total'], ['left', C, R, R, R, R, R, R]); L++;\n    L = aporteXlCorpo(ws2, L, f.porColaborador.map(l => [l.nome, l.viagens, l.liberado, l.comprovado, l.devolvido, l.pendencia, l.km, l.comprovado + l.km]),\n      [2, 3, 4, 5, 6, 7], ['left', C, R, R, R, R, R, R]);\n    aporteXlTotal(ws2, L, ['Total', k.solicitacoes, k.liberado, k.comprovado, k.devolvido, k.pendencia, k.km, k.comprovado + k.km], [2, 3, 4, 5, 6, 7], ['left', C, R, R, R, R, R, R]);");
  rep("const alinha5 = ['left', 'left', C, 'left', C, C, R, R, R, R, 'left'];\n    L = aporteXlCabecalho(wb, ws5, sub, idLogo, [28, 10, 8, 22, 12, 12, 16, 16, 16, 16, 22], 'Solicitações do período');\n    aporteXlCabecalhoColunas(ws5, L, ['Colaborador', 'OT', 'Tier', 'Local / destinos', 'Início', 'Fim', 'Liberado', 'Comprovado', 'Devolvido', 'Pendência', 'Situação'], alinha5); L++;",
      "const alinha5 = ['left', 'left', C, 'left', C, C, R, R, R, R, R, R, 'left'];\n    L = aporteXlCabecalho(wb, ws5, sub, idLogo, [28, 10, 8, 22, 12, 12, 16, 16, 16, 16, 16, 18, 22], 'Solicitações do período');\n    aporteXlCabecalhoColunas(ws5, L, ['Colaborador', 'OT', 'Tier', 'Local / destinos', 'Início', 'Fim', 'Liberado', 'Comprovado', 'Devolvido', 'Pendência', 'Reembolso de km', 'Custo total', 'Situação'], alinha5); L++;");
  rep("vlr(s.valor_devolvido), pendenciaDe(s),\n      VIA_STATUS_LABEL[s.status]]), [6, 7, 8, 9], alinha5);\n    aporteXlTotal(ws5, L, ['Total', '', '', '', '', '', k.liberado, k.comprovado, k.devolvido, k.pendencia, ''], [6, 7, 8, 9], alinha5);",
      "vlr(s.valor_devolvido), pendenciaDe(s),\n      vlr(s.km_reembolso), viaCustoTotal(s), VIA_STATUS_LABEL[s.status]]), [6, 7, 8, 9, 10, 11], alinha5);\n    aporteXlTotal(ws5, L, ['Total', '', '', '', '', '', k.liberado, k.comprovado, k.devolvido, k.pendencia, k.km, k.comprovado + k.km, ''], [6, 7, 8, 9, 10, 11], alinha5);");
  // ---- Filtro Equipe de campo
  rep("      <div class=\"date-range\">\n        <label>De <input type=\"date\" id=\"f-de\" value=\"${saved.de || ''}\"></label>\n        <label>Até <input type=\"date\" id=\"f-ate\" value=\"${saved.ate || ''}\"></label>\n      </div>\n      <button class=\"btn\" id=\"btn-clear\">Limpar filtros</button>\n      <div class=\"spacer\"></div>\n      <button class=\"btn\" id=\"btn-export\">Exportar</button>\n      ${meuColaborador ?",
      "      <select id=\"f-equipe\" title=\"Equipe de campo: gerente, coordenadores e técnicos\"><option value=\"\">Toda a empresa</option><option value=\"campo\" ${saved.equipe === 'campo' ? 'selected' : ''}>Equipe de campo (gerente, coord. e técnicos)</option></select>\n      <div class=\"date-range\">\n        <label>De <input type=\"date\" id=\"f-de\" value=\"${saved.de || ''}\"></label>\n        <label>Até <input type=\"date\" id=\"f-ate\" value=\"${saved.ate || ''}\"></label>\n      </div>\n      <button class=\"btn\" id=\"btn-clear\">Limpar filtros</button>\n      <div class=\"spacer\"></div>\n      <button class=\"btn\" id=\"btn-export\">Exportar</button>\n      ${meuColaborador ?");
  rep("const q = $('#q').value.toLowerCase(), st = $('#f-status').value, de = $('#f-de').value, ate = $('#f-ate').value;\n    saveFilters(FKEY, { q, status: st, de, ate });",
      "const q = $('#q').value.toLowerCase(), st = $('#f-status').value, de = $('#f-de').value, ate = $('#f-ate').value, eq = $('#f-equipe').value;\n    saveFilters(FKEY, { q, status: st, de, ate, equipe: eq });");
  rep("      if (st && s.status !== st) return false;\n      if (de && s.data_inicio < de) return false;",
      "      if (st && s.status !== st) return false;\n      if (eq === 'campo' && !viaEhCampo(s)) return false;\n      if (de && s.data_inicio < de) return false;");
  rep("['q', 'f-status', 'f-de', 'f-ate'].forEach(id => $('#' + id).oninput = draw);\n  $('#btn-clear').onclick = () => { saveFilters(FKEY, {}); renderViaticos(); };",
      "['q', 'f-status', 'f-equipe', 'f-de', 'f-ate'].forEach(id => $('#' + id).oninput = draw);\n  $('#btn-clear').onclick = () => { saveFilters(FKEY, {}); renderViaticos(); };");
});
console.log('ok');
