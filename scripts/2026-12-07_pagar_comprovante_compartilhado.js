// Proposito: Contas a Pagar — o "Comprovante de pagamento" passa a poder valer para VARIOS titulos (uma transferencia que
//   paga diversas contas), no mesmo molde da aprovacao compartilhada: o arquivo fica guardado uma vez so e os demais
//   titulos marcados ficam ligados a ele (tabela erp_payable_aprovacoes, reaproveitada; o tipo vem do proprio anexo).
//   Tambem permite "Usar um comprovante ja anexado". O pacote da tesouraria continua levando so boletos e aprovacoes.
// Entradas: api/index.js e public/app.js. Saidas: os dois arquivos alterados no lugar (preserva CRLF/LF). Sem migracao.
// Como executar (na raiz do projeto): node scripts/2026-12-07_pagar_comprovante_compartilhado.js
const fs = require('fs');
function editar(p, fn) {
  let s = fs.readFileSync(p, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  const rep = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(p + ' trecho (' + n + '): ' + a.slice(0, 90)); s = s.replace(a, () => b); };
  const repAll = (a, b, esperado) => { const n = s.split(a).length - 1; if (n !== esperado) throw new Error(p + ' trecho (' + n + ' != ' + esperado + '): ' + a.slice(0, 90)); s = s.split(a).join(b); };
  fn(rep, repAll);
  if (crlf) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(p, s);
}

editar('api/index.js', rep => {
  // contagens da lista: aprovação e comprovante, próprios ou compartilhados
  rep(`      (SELECT COUNT(*)::int FROM erp_attachments a WHERE a.entity_type='payable' AND a.entity_id=p.id AND a.kind='aprovacao')
        + (SELECT COUNT(*)::int FROM erp_payable_aprovacoes l WHERE l.payable_id=p.id) AS aprovacao_count,`,
`      (SELECT COUNT(*)::int FROM erp_attachments a WHERE a.entity_type='payable' AND a.entity_id=p.id AND a.kind='aprovacao')
        + (SELECT COUNT(*)::int FROM erp_payable_aprovacoes l JOIN erp_attachments a ON a.id = l.attachment_id WHERE l.payable_id=p.id AND a.kind='aprovacao') AS aprovacao_count,
      (SELECT COUNT(*)::int FROM erp_attachments a WHERE a.entity_type='payable' AND a.entity_id=p.id AND a.kind='comprovante')
        + (SELECT COUNT(*)::int FROM erp_payable_aprovacoes l JOIN erp_attachments a ON a.id = l.attachment_id WHERE l.payable_id=p.id AND a.kind='comprovante') AS comprovante_count,`);
  rep("// ---- Aprovação compartilhada: um mesmo anexo \"Aprovação\" vale para vários títulos ----\n// O arquivo fica guardado uma vez só (no título onde foi anexado); estes vínculos ligam os outros títulos a ele.",
      "// ---- Anexo compartilhado: um mesmo anexo \"Aprovação\" ou \"Comprovante\" vale para vários títulos ----\n// O arquivo fica guardado uma vez só (no título onde foi anexado); estes vínculos ligam os outros títulos a ele. A tabela\n// erp_payable_aprovacoes serve aos dois tipos (o tipo é o `kind` do próprio anexo).");
  rep("  if (!Number.isInteger(attId)) return res.status(400).json({ error: 'Aprovação inválida.' });",
      "  if (!Number.isInteger(attId)) return res.status(400).json({ error: 'Anexo inválido.' });");
  rep("  const att = (await query(`SELECT id, entity_id FROM erp_attachments WHERE id=$1 AND entity_type='payable' AND kind='aprovacao'`, [attId]))[0];\n  if (!att) return res.status(404).json({ error: 'Aprovação não encontrada. Só anexos do tipo Aprovação podem ser compartilhados.' });",
      "  const att = (await query(`SELECT id, entity_id FROM erp_attachments WHERE id=$1 AND entity_type='payable' AND kind IN ('aprovacao','comprovante')`, [attId]))[0];\n  if (!att) return res.status(404).json({ error: 'Anexo não encontrado. Só anexos do tipo Aprovação ou Comprovante de pagamento podem ser compartilhados.' });");
  rep("  if (!r.length) return res.status(404).json({ error: 'Este título não está vinculado a essa aprovação.' });",
      "  if (!r.length) return res.status(404).json({ error: 'Este título não está vinculado a esse anexo.' });");
  rep("app.get('/api/payables/aprovacoes/existentes', requireAuth, requireViewAny(['pagar']), h(async (req, res) => {\n  res.json(await query(`",
      "app.get('/api/payables/aprovacoes/existentes', requireAuth, requireViewAny(['pagar']), h(async (req, res) => {\n  const kind = req.query.kind === 'comprovante' ? 'comprovante' : 'aprovacao';\n  res.json(await query(`");
  rep("     WHERE a.entity_type='payable' AND a.kind='aprovacao'\n     ORDER BY a.created_at DESC LIMIT 200`));",
      "     WHERE a.entity_type='payable' AND a.kind=$1\n     ORDER BY a.created_at DESC LIMIT 200`, [kind]));");
  // pacote da tesouraria: só boletos e aprovações (comprovante é posterior ao pagamento)
  rep("      FROM erp_payable_aprovacoes l JOIN erp_attachments a ON a.id = l.attachment_id\n     WHERE l.payable_id = ANY($1::int[])\n    ORDER BY payable_id, created_at, id`, [ids]));",
      "      FROM erp_payable_aprovacoes l JOIN erp_attachments a ON a.id = l.attachment_id\n     WHERE l.payable_id = ANY($1::int[]) AND a.kind IN ('boleto','aprovacao')\n    ORDER BY payable_id, created_at, id`, [ids]));");
  // lista de anexos do título: o dono do arquivo vê para quantos outros ele vale (aprovação e comprovante)
  rep("  const donas = rows.filter(r => r.kind === 'aprovacao').map(r => r.id);", "  const donas = rows.filter(r => r.kind === 'aprovacao' || r.kind === 'comprovante').map(r => r.id);");
});

editar('public/app.js', (rep, repAll) => {
  rep("function pagarSyncAprov(id, nAprov, nAnexos) {\n  const r = PAGAR_TODOS.find(x => x.id === id);\n  if (r) { if (nAprov != null) r.aprovacao_count = nAprov; if (nAnexos != null) r.attachment_count = nAnexos; }",
      "function pagarSyncAprov(id, nAprov, nAnexos, nComp) {\n  const r = PAGAR_TODOS.find(x => x.id === id);\n  if (r) { if (nAprov != null) r.aprovacao_count = nAprov; if (nAnexos != null) r.attachment_count = nAnexos; if (nComp != null) r.comprovante_count = nComp; }");
  rep("pagarSyncAprov(n.id, n.aprovacao_count, n.attachment_count); });", "pagarSyncAprov(n.id, n.aprovacao_count, n.attachment_count, n.comprovante_count); });");
  // lista com caixas: texto conforme o tipo
  rep("function pagarListaVincularHtml(cands) {\n  return `<div class=\"att-vinc\">\n    <div class=\"att-vinc-head\">\n      <span><strong>Esta aprovação vale também para</strong><br><small>Títulos filtrados na tela e ainda sem aprovação</small></span>",
      "function pagarListaVincularHtml(cands, kind = 'aprovacao') {\n  const comp = kind === 'comprovante';\n  return `<div class=\"att-vinc\">\n    <div class=\"att-vinc-head\">\n      <span><strong>${comp ? 'Este comprovante vale também para' : 'Esta aprovação vale também para'}</strong><br><small>${comp ? 'Títulos filtrados na tela e ainda sem comprovante de pagamento' : 'Títulos filtrados na tela e ainda sem aprovação'}</small></span>");
  // "usar já anexado": aprovação ou comprovante
  rep("async function pagarUsarAprovacaoExistente(id, label) {\n  let lista;\n  try { lista = await api('/api/payables/aprovacoes/existentes'); } catch (e) { return toast(e.message); }\n  if (!lista.length) return toast('Ainda não há nenhuma aprovação anexada em Contas a Pagar.');\n  const cands = PAGAR_FILTRADOS.filter(r => r.id !== id && !(r.aprovacao_count > 0));\n  openModal('Usar uma aprovação já anexada', `\n    <p style=\"font-size:13.5px; color:var(--ink-2); margin-bottom:12px\">Escolha a aprovação: ela passa a valer para este título e para os que você marcar abaixo.</p>\n    <div class=\"field\"><label for=\"ue-sel\">Aprovação</label>",
      "async function pagarUsarAprovacaoExistente(id, label, kindVinc = 'aprovacao') {\n  const comp = kindVinc === 'comprovante', nome = comp ? 'comprovante' : 'aprovação', campoCont = comp ? 'comprovante_count' : 'aprovacao_count';\n  let lista;\n  try { lista = await api('/api/payables/aprovacoes/existentes?kind=' + kindVinc); } catch (e) { return toast(e.message); }\n  if (!lista.length) return toast(`Ainda não há nenhum${comp ? ' comprovante' : 'a aprovação'} anexad${comp ? 'o' : 'a'} em Contas a Pagar.`);\n  const cands = PAGAR_FILTRADOS.filter(r => r.id !== id && !(r[campoCont] > 0));\n  openModal(`Usar um${comp ? ' comprovante já anexado' : 'a aprovação já anexada'}`, `\n    <p style=\"font-size:13.5px; color:var(--ink-2); margin-bottom:12px\">Escolha o ${nome}: ele passa a valer para este título e para os que você marcar abaixo.</p>\n    <div class=\"field\"><label for=\"ue-sel\">${comp ? 'Comprovante' : 'Aprovação'}</label>");
  rep("    ${cands.length ? pagarListaVincularHtml(cands) : ''}`,\n    [{ label: 'Voltar', onClick: () => openAttachments('payable', id, label) },",
      "    ${cands.length ? pagarListaVincularHtml(cands, kindVinc) : ''}`,\n    [{ label: 'Voltar', onClick: () => openAttachments('payable', id, label) },");
  rep("toast(r.vinculados ? `Aprovação vinculada a ${r.vinculados} título(s).` : 'Nenhum título novo para vincular.');",
      "toast(r.vinculados ? `${comp ? 'Comprovante vinculado' : 'Aprovação vinculada'} a ${r.vinculados} título(s).` : 'Nenhum título novo para vincular.');");
  repAll("pagarSyncAprov(vid, (row.aprovacao_count || 0) + 1, (row.attachment_count || 0) + 1)",
         "pagarSyncAprov(vid, kindVinc === 'aprovacao' ? (row.aprovacao_count || 0) + 1 : null, (row.attachment_count || 0) + 1, kindVinc === 'comprovante' ? (row.comprovante_count || 0) + 1 : null)", 2);

  // modal de anexos
  rep("  const pagarCands = type === 'payable' ? PAGAR_FILTRADOS.filter(r => r.id !== id && !(r.aprovacao_count > 0)) : [];",
      "  const pagarCands = type === 'payable' ? PAGAR_FILTRADOS.filter(r => r.id !== id && !(r.aprovacao_count > 0)) : [];\n  // Comprovante de pagamento compartilhado: uma transferência que paga várias contas. Candidatos = filtrados, sem comprovante.\n  const pagarCandsComp = type === 'payable' ? PAGAR_FILTRADOS.filter(r => r.id !== id && !(r.comprovante_count > 0)) : [];");
  rep("        <div style=\"margin-top:8px\"><button class=\"btn sm\" id=\"att-usar-existente\" type=\"button\">Usar uma aprovação já anexada…</button></div>` : ''}",
      "        <div id=\"att-vinc-box-comp\" style=\"display:none; margin-top:12px\">${pagarCandsComp.length\n          ? pagarListaVincularHtml(pagarCandsComp, 'comprovante')\n          : '<small style=\"color:var(--muted)\">Não há outros títulos filtrados na tela sem comprovante para compartilhar.</small>'}</div>\n        <div style=\"margin-top:8px\"><button class=\"btn sm\" id=\"att-usar-existente\" type=\"button\">Usar uma aprovação já anexada…</button> <button class=\"btn sm\" id=\"att-usar-comprovante\" type=\"button\">Usar um comprovante já anexado…</button></div>` : ''}");
  rep("      if (type === 'payable') pagarSyncAprov(id, items.filter(a => a.kind === 'aprovacao').length, items.length);",
      "      if (type === 'payable') pagarSyncAprov(id, items.filter(a => a.kind === 'aprovacao').length, items.length, items.filter(a => a.kind === 'comprovante').length);");
  rep("a.compartilhada ? ` · <strong>aprovação compartilhada</strong>, anexada no título #",
      "a.compartilhada ? ` · <strong>${a.kind === 'comprovante' ? 'comprovante compartilhado' : 'aprovação compartilhada'}</strong>, anexado no título #");
  rep("        openModal('Desvincular aprovação', '<p>Este título deixa de usar essa aprovação. O arquivo <strong>continua valendo</strong> para os outros títulos.</p>',",
      "        const itemUnlink = items.find(x => String(x.id) === String(b.dataset.attunlink)) || {}, ehComp = itemUnlink.kind === 'comprovante';\n        openModal(ehComp ? 'Desvincular comprovante' : 'Desvincular aprovação', `<p>Este título deixa de usar ${ehComp ? 'esse comprovante' : 'essa aprovação'}. O arquivo <strong>continua valendo</strong> para os outros títulos.</p>`,");
  rep("          ? `<p>Esta aprovação também vale para <strong>${alvo.vale_para_outros} outro${alvo.vale_para_outros > 1 ? 's' : ''} título${alvo.vale_para_outros > 1 ? 's' : ''}</strong>. Excluir o arquivo <strong>remove a aprovação de todos eles</strong>.</p>",
      "          ? `<p>${alvo.kind === 'comprovante' ? 'Este comprovante também vale' : 'Esta aprovação também vale'} para <strong>${alvo.vale_para_outros} outro${alvo.vale_para_outros > 1 ? 's' : ''} título${alvo.vale_para_outros > 1 ? 's' : ''}</strong>. Excluir o arquivo <strong>remove ${alvo.kind === 'comprovante' ? 'o comprovante' : 'a aprovação'} de todos eles</strong>.</p>");
  rep("    const kindSel = $('#att-kind'), caixa = $('#att-vinc-box');\n    const alternar = () => { caixa.style.display = kindSel.value === 'aprovacao' ? '' : 'none'; };\n    kindSel.onchange = alternar; alternar();\n    if (pagarCands.length) pagarLigarLista(caixa);\n    $('#att-usar-existente').onclick = () => pagarUsarAprovacaoExistente(id, label);",
      "    const kindSel = $('#att-kind'), caixa = $('#att-vinc-box'), caixaComp = $('#att-vinc-box-comp');\n    const alternar = () => { caixa.style.display = kindSel.value === 'aprovacao' ? '' : 'none'; caixaComp.style.display = kindSel.value === 'comprovante' ? '' : 'none'; };\n    kindSel.onchange = alternar; alternar();\n    if (pagarCands.length) pagarLigarLista(caixa);\n    if (pagarCandsComp.length) pagarLigarLista(caixaComp);\n    $('#att-usar-existente').onclick = () => pagarUsarAprovacaoExistente(id, label, 'aprovacao');\n    $('#att-usar-comprovante').onclick = () => pagarUsarAprovacaoExistente(id, label, 'comprovante');");
  rep("        const marcados = (type === 'payable' && kindEscolhido === 'aprovacao') ? pagarMarcados($('#att-vinc-box')) : [];",
      "        const kindVinc = kindEscolhido, ehCompart = type === 'payable' && (kindEscolhido === 'aprovacao' || kindEscolhido === 'comprovante');\n        const marcados = ehCompart ? pagarMarcados($(kindEscolhido === 'comprovante' ? '#att-vinc-box-comp' : '#att-vinc-box')) : [];");
  rep("toast(`Aprovação anexada e vinculada a ${r.vinculados} outro(s) título(s).`);\n          } catch (e) { toast('Aprovação anexada, mas não foi possível vincular aos outros títulos: ' + e.message); }",
      "toast(`${kindEscolhido === 'comprovante' ? 'Comprovante anexado' : 'Aprovação anexada'} e ${kindEscolhido === 'comprovante' ? 'vinculado' : 'vinculada'} a ${r.vinculados} outro(s) título(s).`);\n          } catch (e) { toast(`${kindEscolhido === 'comprovante' ? 'Comprovante anexado' : 'Aprovação anexada'}, mas não foi possível vincular aos outros títulos: ` + e.message); }");
});
console.log('ok');
