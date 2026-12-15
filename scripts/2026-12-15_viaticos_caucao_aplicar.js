// Propósito: Viáticos > aluguel de carro ganha o campo "Caução da locadora (R$)" (valor bloqueado/pago na retirada e devolvido depois), à parte da diária.
//            Soma no total solicitado em categoria própria "Caução (locadora)"; aparece no resumo, no PDF da OT e na prestação de contas (categoria de despesa).
//            No Direcionador de mobilidade (BETA) há campo apartado, só informativo (não altera custo nem a opção indicada); vai no retrato salvo e no PDF.
// Entradas: public/app.js, public/via-direcionador.js, api/index.js. Sem migração (o valor fica em transporte_detalhes.alugueis[].caucao_valor e direcionador.caucao).
// Saídas: os mesmos arquivos alterados (idempotente). Como executar: node scripts/2026-12-15_viaticos_caucao_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b, todas) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 90)); return todas ? s.split(a).join(b) : s.replace(a, () => b); };

edita('public/app.js', s => {
  if (s.includes('caucao_valor')) return s;
  // formulário do aluguel
  s = troca(s, "          ${fld(`al-dias-${i}`, 'Nº de diárias', 'number', a.dias || 1, 'min=\"1\"')}\n        </div>",
    "          ${fld(`al-dias-${i}`, 'Nº de diárias', 'number', a.dias || 1, 'min=\"1\"')}\n        </div>\n        <div class=\"field-row\">\n          <div class=\"field\"><label for=\"al-caucao-${i}\">🔒 Caução da locadora (R$)</label><input id=\"al-caucao-${i}\" type=\"text\" inputmode=\"decimal\" placeholder=\"0,00 (se não houver, deixe em branco)\" value=\"${esc(a.caucao_valor || '')}\"></div>\n          <p class=\"hint\" style=\"align-self:end; margin:0 0 8px\">Valor bloqueado ou pago na retirada do carro e devolvido pela locadora depois. Informe à parte da diária.</p>\n        </div>");
  s = troca(s, "    if (diariaInput) diariaInput.oninput = () => { a.valor_diaria = diariaInput.value; };",
    "    if (diariaInput) diariaInput.oninput = () => { a.valor_diaria = diariaInput.value; };\n    const caucaoInput = document.getElementById(`al-caucao-${i}`);\n    if (caucaoInput) { caucaoInput.oninput = () => { a.caucao_valor = caucaoInput.value; }; caucaoInput.onblur = () => viaRenderAluguelBlock(); }");
  s = troca(s, "<p style=\"font-weight:600\">Total da diária: ${brl(viaNum(a.valor_diaria) * (Number(a.dias) || 0))}</p>",
    "<p style=\"font-weight:600\">Total da diária: ${brl(viaNum(a.valor_diaria) * (Number(a.dias) || 0))}</p>\n        ${viaNum(a.caucao_valor) > 0 ? `<p style=\"margin:-6px 0 10px; font-size:13px; color:var(--muted)\">🔒 Caução: ${brl(viaNum(a.caucao_valor))} (devolvido pela locadora após a devolução do carro)</p>` : ''}");
  s = troca(s, "      locadora: '', valor_diaria: '', dias: 1,", "      locadora: '', valor_diaria: '', caucao_valor: '', dias: 1,");
  // validação
  s = troca(s, "      if (!viaNumOk(a.dias)) return { msg: `Aluguel ${n}: informe a quantidade de diárias.` };",
    "      if (!viaNumOk(a.dias)) return { msg: `Aluguel ${n}: informe a quantidade de diárias.` };\n      if (String(a.caucao_valor || '').trim() && !(viaNum(a.caucao_valor) >= 0)) return { msg: `Aluguel ${n}: valor do caução inválido.` };");
  // totais da etapa de resumo
  s = troca(s, "  const combustivelTotal = (w.transporte.carro_proprio ?", "  const caucaoTotal = w.transporte.aluguel_carro ? w.transporte.alugueis.reduce((s, a) => s + viaNum(a.caucao_valor), 0) : 0;\n  const combustivelTotal = (w.transporte.carro_proprio ?");
  s = troca(s, "+ estacionamentoTotal + taxiTotal;", "+ estacionamentoTotal + taxiTotal + caucaoTotal;");
  s = troca(s, "        ${w.transporte.taxi_uber ? linha('🚕', 'Táxi/Uber (soma das corridas)', taxiTotal) : ''}", "        ${caucaoTotal > 0 ? linha('🔒', 'Caução da locadora (devolvido após a devolução do carro)', caucaoTotal) : ''}\n        ${w.transporte.taxi_uber ? linha('🚕', 'Táxi/Uber (soma das corridas)', taxiTotal) : ''}");
  // categorias
  s = troca(s, "    add('aluguel_carro', viaNum(a.valor_diaria) * (Number(a.dias) || 0));\n", "    add('aluguel_carro', viaNum(a.valor_diaria) * (Number(a.dias) || 0));\n    add('caucao', viaNum(a.caucao_valor));\n");
  s = troca(s, "  if (t.taxi_uber) m.taxi_uber = ", "  if (cat.caucao) m.caucao = 'Caução da locadora: bloqueado na retirada e devolvido após a devolução do carro';\n  if (t.taxi_uber) m.taxi_uber = ");
  s = troca(s, "  aluguel_carro: 'Aluguel de Carro',\n", "  aluguel_carro: 'Aluguel de Carro',\n  caucao: 'Caução (locadora)',\n");
  // resumo e PDF
  s = troca(s, "<th class=\"num\">Diária</th><th class=\"num\">Dias</th><th class=\"num\">Total</th></tr></thead>\n    <tbody>${alugueis.map(a =>", "<th class=\"num\">Diária</th><th class=\"num\">Dias</th><th class=\"num\">Total</th><th class=\"num\">Caução</th></tr></thead>\n    <tbody>${alugueis.map(a =>");
  s = troca(s, "<td class=\"num\">${brl(viaNum(a.valor_diaria) * (Number(a.dias) || 0))}</td></tr>`).join('')}</tbody></table></div>`;\n}", "<td class=\"num\">${brl(viaNum(a.valor_diaria) * (Number(a.dias) || 0))}</td><td class=\"num\">${viaNum(a.caucao_valor) > 0 ? brl(viaNum(a.caucao_valor)) : '—'}</td></tr>`).join('')}</tbody></table></div>\n    ${alugueis.some(a => viaNum(a.caucao_valor) > 0) ? '<p class=\"hint\" style=\"margin:6px 0 0\">🔒 O caução é bloqueado/pago na retirada e devolvido pela locadora depois; entra no total solicitado como adiantamento.</p>' : ''}`;\n}");
  s = troca(s, "trechoTabela('Aluguel de Carro', ['Locadora', 'Retirada', 'Devolução', 'Diária', 'Dias', 'Total'],", "trechoTabela('Aluguel de Carro', ['Locadora', 'Retirada', 'Devolução', 'Diária', 'Dias', 'Total', 'Caução (devolvido)'],");
  s = troca(s, "String(a.dias || 0), brl(viaNum(a.valor_diaria) * (Number(a.dias) || 0))]));", "String(a.dias || 0), brl(viaNum(a.valor_diaria) * (Number(a.dias) || 0)), viaNum(a.caucao_valor) > 0 ? brl(viaNum(a.caucao_valor)) : '—']));");
  return s;
});

edita('api/index.js', s => {
  if (s.includes("add('caucao'")) return s;
  s = troca(s, "    add('aluguel_carro', (isFinite(diaria) ? diaria : 0) * (Number(a && a.dias) || 0));\n", "    add('aluguel_carro', (isFinite(diaria) ? diaria : 0) * (Number(a && a.dias) || 0));\n    const caucao = String(a && a.caucao_valor || '').includes(',') ? Number(String(a.caucao_valor).replace(/\\./g, '').replace(',', '.')) : Number(a && a.caucao_valor);\n    add('caucao', isFinite(caucao) ? caucao : 0);\n");
  s = troca(s, "['alimentacao', 'aluguel_carro', 'combustivel', 'estacionamento',", "['alimentacao', 'aluguel_carro', 'caucao', 'combustivel', 'estacionamento',", true);
  return s;
});

edita('public/via-direcionador.js', s => {
  if (s.includes('caucao')) return s;
  s = troca(s, "diaria: v.diaria,", "diaria: v.diaria, caucao: v.caucao,");
  s = troca(s, "const estadoInicial = () => ({ diaria: '',", "const estadoInicial = () => ({ diaria: '', caucao: '',");
  // campo apartado
  s = troca(s, "          <label class=\"check-chip\" style=\"margin:4px 0 6px\"><input type=\"checkbox\" id=\"dm-semcarro\"", "          <div class=\"field\" style=\"margin:4px 0 8px\"><label for=\"dm-caucao\">🔒 Caução da locadora (R$) <small style=\"color:var(--muted)\">— informativo: não entra na comparação</small></label><input id=\"dm-caucao\" type=\"text\" inputmode=\"decimal\" placeholder=\"0,00\" value=\"${esc(v.caucao)}\"></div>\n          <label class=\"check-chip\" style=\"margin:4px 0 6px\"><input type=\"checkbox\" id=\"dm-semcarro\"");
  s = troca(s, "    $('#dm-semcarro').addEventListener('change',", "    $('#dm-caucao').addEventListener('input', e => { v.caucao = e.target.value; desenha(); });\n    $('#dm-semcarro').addEventListener('change',");
  // resultado na tela
  s = troca(s, "        <div><span>Média de km por dia</span><b>${kmFmt(r.kmDia)} km</b></div>", "        <div><span>Média de km por dia</span><b>${kmFmt(r.kmDia)} km</b></div>\n        ${num(p.caucao) > 0 && !r.semcarro ? `<div title=\"Valor bloqueado/pago na retirada e devolvido pela locadora; não entra na comparação de custos.\"><span>Caução do carro locado</span><b>${moeda(num(p.caucao))}</b></div>` : ''}");
  // texto-resumo
  s = troca(s, "    if (r.kmEq != null) linhas.push(`• Quilometragem de equilíbrio:", "    if (num(p.caucao) > 0 && !r.semcarro) linhas.push(`• Caução da locadora: ${moeda(num(p.caucao))} (devolvido após a devolução do carro; não entra na comparação).`);\n    if (r.kmEq != null) linhas.push(`• Quilometragem de equilíbrio:");
  // retrato salvo
  s = troca(s, "evidencia: !!evidenciaNome,", "caucao: num(p.caucao) > 0 && !r.semcarro ? num(p.caucao) : null, evidencia: !!evidenciaNome,");
  // tela da OT
  s = troca(s, "<div><span>Diária informada</span><b>${d.diaria ? brl(d.diaria) : '—'}</b></div></div>", "<div><span>Diária informada</span><b>${d.diaria ? brl(d.diaria) : '—'}</b></div>${d.caucao ? `<div><span>Caução da locadora</span><b>${brl(d.caucao)}</b></div>` : ''}</div>");
  // PDF
  s = troca(s, "      ['Quilometragem', kmFmt(d.km) +", "      ...(d.caucao ? [['Caução da locadora', brl(d.caucao) + ' (devolvido após a devolução do carro; não entra na comparação)']] : []),\n      ['Quilometragem', kmFmt(d.km) +");
  return s;
});
console.log('ok');
