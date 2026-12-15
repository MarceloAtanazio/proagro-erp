// Propósito: Viáticos > solicitar viagem > etapa Transporte (só beta/super): os tiles "Aluguel de Carro" e "Carro Próprio" viram um único "Carro". Ao marcar, abre o
//            Direcionador de mobilidade; ele só deixa avançar com diária + evidência + caução (ou "Sem carro disponível" + evidência de indisponibilidade, em caixa própria)
//            e aplica sozinho a opção indicada (carro locado se houver avião/ônibus/táxi). A diária e o caução alimentam o aluguel quando o locado é a opção.
// Entradas: public/via-direcionador.js, public/app.js, bloco scripts/2026-12-15_viaticos_carro_unico_funcoes.txt. Saídas: os mesmos arquivos alterados (idempotente).
// Como executar: node scripts/2026-12-15_viaticos_carro_unico_aplicar.js (raiz do repo)
const fs = require('fs');
const bloco = n => fs.readFileSync(`scripts/2026-12-15_viaticos_carro_unico_${n}.txt`, 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, '');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 90)); return s.replace(a, () => b); };

edita('public/via-direcionador.js', s => {
  if (s.includes('viaDirecionadorDefinirCarro')) return s;
  s = troca(s, "const estadoInicial = () => ({ diaria: '', caucao: '',", "const estadoInicial = () => ({ carro: false, escolha: null, nota: '', diaria: '', caucao: '',");
  s = troca(s, "            <div class=\"field\"><label for=\"dm-diaria\">Custo da diária do carro locado (R$)</label>", "            <div class=\"field\"><label for=\"dm-diaria\">Custo da diária do carro locado (R$) *</label>");
  s = troca(s, "<label for=\"dm-evid\">Evidência (print ou cotação)</label>", "<label for=\"dm-evid\">Evidência (print ou cotação) *</label>");
  s = troca(s, "<div class=\"dm-diaria-row\">", "<div id=\"dm-bloco-loc\"><div class=\"dm-diaria-row\">");
  s = troca(s, "          <div class=\"field\" style=\"margin:4px 0 8px\"><label for=\"dm-caucao\">🔒 Caução da locadora (R$) <small style=\"color:var(--muted)\">— informativo: não entra na comparação</small></label><input id=\"dm-caucao\" type=\"text\" inputmode=\"decimal\" placeholder=\"0,00\" value=\"${esc(v.caucao)}\"></div>\n",
    "          <div class=\"field\" style=\"margin:4px 0 8px\"><label for=\"dm-caucao\">🔒 Caução da locadora (R$) * <small style=\"color:var(--muted)\">— não entra na comparação; vai para o aluguel se o locado for a opção (digite 0,00 se não houver)</small></label><input id=\"dm-caucao\" type=\"text\" inputmode=\"decimal\" placeholder=\"0,00\" value=\"${esc(v.caucao)}\"></div>\n          </div>\n          <div id=\"dm-bloco-sem\" style=\"display:none\"><div class=\"alert-item warn\" style=\"margin:4px 0 10px\">🚫 <strong>Sem carro disponível para locação.</strong> Anexe o print ou a cotação que comprova a indisponibilidade em todas as categorias da locadora.<div class=\"dm-anexo\" style=\"margin-top:8px\"><label class=\"btn sm\" for=\"dm-evid2\">📎 Anexar evidência</label><input id=\"dm-evid2\" type=\"file\" accept=\".pdf,.png,.jpg,.jpeg,.webp\" hidden><span id=\"dm-evid2-nome\" class=\"dm-evid-nome\"></span></div></div></div>\n");
  s = troca(s, "          <div id=\"dm-aviso\"></div>", "          <div id=\"dm-aviso\"></div>\n          <div id=\"dm-nota\"></div>");
  s = troca(s, "pedeEvid = (num(v.diaria) > 0 || v.semcarro) && !v.evidencia;", "pedeEvid = num(v.diaria) > 0 && !v.semcarro && !v.evidencia;");
  s = troca(s, "(print ou cotação da diária)'} para a coordenação conferir.</div>` : '');\n  }", "(print ou cotação da diária)'} para a coordenação conferir.</div>` : '');\n    const sem = !!v.semcarro, bl = $('#dm-bloco-loc'), bs = $('#dm-bloco-sem');\n    if (bl) bl.style.display = sem ? 'none' : ''; if (bs) bs.style.display = sem ? '' : 'none';\n    const n2 = $('#dm-evid2-nome');\n    if (n2) {\n      n2.innerHTML = nome.innerHTML.replace('id=\"dm-evid-x\"', 'id=\"dm-evid-x2\"');\n      const x2 = $('#dm-evid-x2'); if (x2) x2.onclick = () => { v.evidencia = null; $('#dm-evid').value = ''; $('#dm-evid2').value = ''; desenhaEntrada(); desenha(); };\n    }\n  }");
  s = troca(s, "    const falta = faltas();\n    if (falta.length || !r.pronto) {", "    const falta = faltas();\n    decidir(r, falta); notaEscolha();\n    if (falta.length || !r.pronto) {");
  // sem botão "Usar": a opção é aplicada sozinha
  const i0 = s.indexOf("\n      <div class=\"dm-acoes\">"), i1 = s.indexOf("  function lerArquivo(file) {");
  if (i0 < 0 || i1 < 0) throw new Error('bloco do botão Usar não encontrado');
  s = s.slice(0, i0) + "\n      `;\n  }\n\n" + s.slice(i1);
  s = troca(s, "  function lerArquivo(file) {", bloco('funcoes'));
  // anexo (duas caixas) e sem carro
  s = troca(s, "    $('#dm-evid').addEventListener('change', async e => {", "    const aoAnexar = async e => {");
  s = troca(s, "      desenhaEntrada();\n    });\n    desenhaEntrada(); desenha(); calcularKm(false);", "      desenhaEntrada(); desenha();\n    };\n    $('#dm-evid').addEventListener('change', aoAnexar); $('#dm-evid2').addEventListener('change', aoAnexar);\n    desenhaEntrada(); desenha(); calcularKm(false);");
  s = troca(s, "$('#dm-semcarro').addEventListener('change', e => { v.semcarro = e.target.checked; desenhaEntrada(); desenha(); });", "$('#dm-semcarro').addEventListener('change', e => { v.semcarro = e.target.checked; v.evidencia = null; $('#dm-evid').value = ''; $('#dm-evid2').value = ''; desenhaEntrada(); desenha(); });");
  s = troca(s, "window.viaDirecionadorHtml = viaDirecionadorHtml;", "window.viaDirecionadorAtivo = viaDirecionadorAtivo; window.viaDirecionadorEstado = viaDirecionadorEstado; window.viaDirecionadorMontar = viaDirecionadorMontar; window.viaDirecionadorDefinirCarro = viaDirecionadorDefinirCarro; window.viaDirecionadorValidar = viaDirecionadorValidar;\n    window.viaDirecionadorHtml = viaDirecionadorHtml;");
  return s;
});

edita('public/app.js', s => {
  if (s.includes('w3-carro')) return s;
  s = troca(s, "  const avisoDoc = viaPainelDocumentacao(av, { contexto: 'wizard' });\n  c.innerHTML = `\n    <div class=\"via-wiz-container-wide\">\n      ${viaWizProgress(3)}",
    "  const avisoDoc = viaPainelDocumentacao(av, { contexto: 'wizard' });\n  // Beta: um único tile \"Carro\" (abre o Direcionador de mobilidade, que decide entre próprio e locado).\n  const modoCarro = typeof viaDirecionadorAtivo === 'function' && viaDirecionadorAtivo();\n  if (modoCarro) viaDirecionadorEstado(w);\n  const trDoc = viaTravasDocumentacao(), carroBloq = !!(trDoc.carro_proprio && trDoc.aluguel_carro);\n  c.innerHTML = `\n    <div class=\"via-wiz-container-wide\">\n      ${viaWizProgress(3)}");
  s = troca(s, "      ${typeof viaDirecionadorHtml === 'function' ? viaDirecionadorHtml() : ''}\n", "      <div id=\"via-dir-slot\"></div>\n");
  s = troca(s, "            <label class=\"via-transport-tile\"><input type=\"checkbox\" id=\"w3-aluguel\" ${w.transporte.aluguel_carro ? 'checked' : ''}><span class=\"vt-icon\">🚗</span><span class=\"vt-name\">Aluguel de Carro</span></label>\n            <label class=\"via-transport-tile\"><input type=\"checkbox\" id=\"w3-proprio\" ${w.transporte.carro_proprio ? 'checked' : ''}><span class=\"vt-icon\">🚙</span><span class=\"vt-name\">Carro Próprio</span></label>",
    "            ${modoCarro ? `<label class=\"via-transport-tile${carroBloq ? ' disabled' : ''}\" ${carroBloq ? `title=\"Indisponível — ${esc([...(trDoc.carro_proprio || []), ...(trDoc.aluguel_carro || [])].join('; '))}.\"` : ''}><input type=\"checkbox\" id=\"w3-carro\" ${w.dm && w.dm.carro ? 'checked' : ''} ${carroBloq ? 'disabled' : ''}><span class=\"vt-icon\">🚗</span><span class=\"vt-name\">Carro</span></label>\n            <input type=\"checkbox\" id=\"w3-aluguel\" hidden ${w.transporte.aluguel_carro ? 'checked' : ''}><input type=\"checkbox\" id=\"w3-proprio\" hidden ${w.transporte.carro_proprio ? 'checked' : ''}>` : `<label class=\"via-transport-tile\"><input type=\"checkbox\" id=\"w3-aluguel\" ${w.transporte.aluguel_carro ? 'checked' : ''}><span class=\"vt-icon\">🚗</span><span class=\"vt-name\">Aluguel de Carro</span></label>\n            <label class=\"via-transport-tile\"><input type=\"checkbox\" id=\"w3-proprio\" ${w.transporte.carro_proprio ? 'checked' : ''}><span class=\"vt-icon\">🚙</span><span class=\"vt-name\">Carro Próprio</span></label>`}");
  s = troca(s, "  if (typeof viaDirecionadorLigar === 'function') viaDirecionadorLigar();\n\n  $('#w3-aviao').onchange", "  if (typeof viaDirecionadorMontar === 'function') viaDirecionadorMontar();\n\n  $('#w3-aviao').onchange");
  s = troca(s, "  $('#w3-taxiuber').onchange = e => { w.transporte.taxi_uber = e.target.checked; viaRenderTaxiUberBlock(); viaAplicarTravasTransporte(); };\n  $('#wiz-back')", "  $('#w3-taxiuber').onchange = e => { w.transporte.taxi_uber = e.target.checked; viaRenderTaxiUberBlock(); viaAplicarTravasTransporte(); if (modoCarro && typeof viaDirecionadorMontar === 'function' && w.dm && w.dm.carro) viaDirecionadorMontar(); };\n  const tileCarro = $('#w3-carro'); if (tileCarro) tileCarro.onchange = e => viaDirecionadorDefinirCarro(e.target.checked);\n  $('#wiz-back')");
  s = troca(s, "  $('#wiz-next').onclick = () => {\n    const conflitos = viaTransporteConflitos();", "  $('#wiz-next').onclick = () => {\n    if (modoCarro && typeof viaDirecionadorValidar === 'function') { const msgCarro = viaDirecionadorValidar(); if (msgCarro) return viaWizAvisar({ msg: msgCarro }); }\n    const conflitos = viaTransporteConflitos();");
  return s;
});
// Reexecuta o Direcionador ao marcar/desmarcar avião ou ônibus (muda se o carro próprio pode combinar).
edita('public/app.js', s => {
  if (s.includes("['w3-aviao', 'w3-onibus'].forEach")) return s;
  return troca(s, "  const tileCarro = $('#w3-carro');", "  ['w3-aviao', 'w3-onibus'].forEach(id => { const el = $('#' + id); if (el) el.addEventListener('change', () => { if (modoCarro && w.dm && w.dm.carro && typeof viaDirecionadorMontar === 'function') viaDirecionadorMontar(); }); });\n  const tileCarro = $('#w3-carro');");
});
console.log('ok');
