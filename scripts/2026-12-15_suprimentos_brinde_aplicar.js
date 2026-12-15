// Propósito: registra saídas de estoque como "Presente / brinde" a funcionário (Suprimentos > Envios a funcionários): campo "Tipo de saída" + "Ocasião" no formulário,
//            baixa definitiva (sem custódia, devolução nem termo), selo Brinde na lista, filtro e detalhe. Só para material de consumo.
// Entradas: api/index.js, public/app.js. Colunas novas: supabase/migrations/2026-12-15-suprimentos-brinde.sql. Saídas: os mesmos arquivos alterados (idempotente).
// Como executar: node scripts/2026-12-15_suprimentos_brinde_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };

edita('api/index.js', s => {
  if (s.includes('SUP_BRINDE_MOTIVOS')) return s;
  s = troca(s, "// Envio a colaborador: saída do estoque (checa saldo). Equipamento entra em custódia.\napp.post('/api/suprimentos/envios',", "const SUP_BRINDE_MOTIVOS = ['Boas-vindas', 'Aniversário', 'Reconhecimento / premiação', 'Datas comemorativas', 'Outro'];\n// Envio a colaborador: saída do estoque (checa saldo). Equipamento entra em custódia. Finalidade 'brinde' = presente: baixa definitiva, sem custódia, devolução nem termo.\napp.post('/api/suprimentos/envios',");
  s = troca(s, "  let qtd = Number(b.quantidade);\n  // Equipamento sai por UNIDADE FÍSICA", "  const brinde = b.finalidade === 'brinde';\n  if (brinde && item.tipo === 'equipamento') return res.status(400).json({ error: 'Brinde é só para material de consumo. Equipamento sai como envio, com nº de série e termo.' });\n  if (brinde && !SUP_BRINDE_MOTIVOS.includes(b.motivo_brinde)) return res.status(400).json({ error: 'Escolha a ocasião do brinde.' });\n  let qtd = Number(b.quantidade);\n  // Equipamento sai por UNIDADE FÍSICA");
  s = troca(s, "  if (unidade) await query(`UPDATE erp_estoque_unidades SET estado='em_custodia' WHERE id=$1`, [unidade.id]);\n  res.json({ ok: true, id: mov[0].id });", "  if (unidade) await query(`UPDATE erp_estoque_unidades SET estado='em_custodia' WHERE id=$1`, [unidade.id]);\n  if (brinde) await query(\"UPDATE erp_estoque_movimentos SET finalidade='brinde', motivo_brinde=$1, status='entregue', data_entrega=$2 WHERE id=$3\", [b.motivo_brinde, data, mov[0].id]);\n  res.json({ ok: true, id: mov[0].id });");
  // brinde não é custódia
  s = troca(s, "WHERE origem='envio' AND status <> 'devolvido'`);\n  res.json({\n    totalItens", "WHERE origem='envio' AND status <> 'devolvido' AND finalidade IS DISTINCT FROM 'brinde'`);\n  res.json({\n    totalItens");
  s = troca(s, "WHERE item_id=$1 AND origem='envio' AND status <> 'devolvido'\", [item.id]))[0].n;", "WHERE item_id=$1 AND origem='envio' AND status <> 'devolvido' AND finalidade IS DISTINCT FROM 'brinde'\", [item.id]))[0].n;");
  return s;
});

edita('public/app.js', s => {
  if (s.includes('SUP_BRINDE_MOTIVOS')) return s;
  s = troca(s, "const SUP_FORMAS_ENVIO = [", "const SUP_BRINDE_MOTIVOS = ['Boas-vindas', 'Aniversário', 'Reconhecimento / premiação', 'Datas comemorativas', 'Outro'];\nconst SUP_FORMAS_ENVIO = [");
  // lista
  s = troca(s, "<option value=\"devolvido\">Devolvido</option></select>", "<option value=\"devolvido\">Devolvido</option><option value=\"brinde\">Brinde</option></select>");
  s = troca(s, "const rows = movs.filter(m => (!fs || m.status === fs) &&", "const rows = movs.filter(m => (!fs || (fs === 'brinde' ? m.finalidade === 'brinde' : m.status === fs && m.finalidade !== 'brinde')) &&");
  s = troca(s, "const equip = m.item_tipo === 'equipamento', comTermo = equip || !!m.item_exige_termo, st = ST[m.status] || ['off', m.status];", "const brinde = m.finalidade === 'brinde';\n        const equip = m.item_tipo === 'equipamento', comTermo = !brinde && (equip || !!m.item_exige_termo), st = brinde ? ['ok', '🎁 Brinde'] : (ST[m.status] || ['off', m.status]);");
  s = troca(s, "const vis = rows.filter(x => (x.item_tipo === 'equipamento' || x.item_exige_termo) && x.status !== 'devolvido' && !x.termo_id);", "const vis = rows.filter(x => (x.item_tipo === 'equipamento' || x.item_exige_termo) && x.finalidade !== 'brinde' && x.status !== 'devolvido' && !x.termo_id);");
  s = troca(s, "<span class=\"badge ${st[0]}\">${st[1]}</span>${m.data_devolucao ?", "<span class=\"badge ${st[0]}\">${st[1]}</span>${brinde && m.motivo_brinde ? ` <small style=\"color:var(--muted)\">${esc(m.motivo_brinde)}</small>` : ''}${m.data_devolucao ?");
  // detalhe
  s = troca(s, "const edit = !READONLY, equip = m.item_tipo === 'equipamento', comTermo = equip || !!m.item_exige_termo;", "const edit = !READONLY, equip = m.item_tipo === 'equipamento', comTermo = m.finalidade !== 'brinde' && (equip || !!m.item_exige_termo);");
  s = troca(s, "      ${linha('Situação atual', ST[m.status] || txt(m.status))}", "      ${linha('Situação atual', m.finalidade === 'brinde' ? 'Brinde entregue (baixa definitiva, sem devolução)' : (ST[m.status] || txt(m.status)))}\n      ${m.finalidade === 'brinde' ? linha('Ocasião do brinde', txt(m.motivo_brinde)) : ''}");
  // formulário
  s = troca(s, "    <div id=\"en-tam-wrap\" style=\"display:none\">${fldSel('en-tam', 'Tamanho *',", "    <div class=\"form-row\">\n      ${fldSel('en-fin', 'Tipo de saída', [{ v: '', t: 'Envio para uso do colaborador' }, { v: 'brinde', t: '🎁 Presente / brinde (sem devolução)' }], '')}\n      <div id=\"en-motivo-wrap\" style=\"display:none\">${fldSel('en-motivo', 'Ocasião *', [{ v: '', t: '— escolha —' }, ...SUP_BRINDE_MOTIVOS.map(x => ({ v: x, t: x }))], '')}</div>\n    </div>\n    <div id=\"en-tam-wrap\" style=\"display:none\">${fldSel('en-tam', 'Tamanho *',");
  s = troca(s, "          if (equip && !$('#en-estado').value) return modalError(", "          const brinde = $('#en-fin').value === 'brinde';\n          if (brinde && equip) return modalError('Brinde é só para material de consumo. Equipamento sai como envio, com nº de série e termo.');\n          if (brinde && !$('#en-motivo').value) return modalError('Escolha a ocasião do brinde.');\n          if (equip && !$('#en-estado').value) return modalError(");
  s = troca(s, "            colaborador_id: $('#en-colab').value, data: $('#en-data').value, forma_envio:", "            finalidade: brinde ? 'brinde' : undefined, motivo_brinde: brinde ? $('#en-motivo').value : undefined,\n            colaborador_id: $('#en-colab').value, data: $('#en-data').value, forma_envio:");
  s = troca(s, "closeModal(); toast(equip ? 'Envio registrado. Gere o termo de responsabilidade em Detalhes.' : 'Envio registrado.'); renderSuprimentos();", "closeModal(); toast(brinde ? 'Brinde registrado: baixa definitiva no estoque.' : equip ? 'Envio registrado. Gere o termo de responsabilidade em Detalhes.' : 'Envio registrado.'); renderSuprimentos();");
  s = troca(s, "  $('#en-item').onchange = ajustar;", "  $('#en-fin').onchange = () => { $('#en-motivo-wrap').style.display = $('#en-fin').value === 'brinde' ? '' : 'none'; };\n  $('#en-item').onchange = ajustar;");
  return s;
});
console.log('ok');
