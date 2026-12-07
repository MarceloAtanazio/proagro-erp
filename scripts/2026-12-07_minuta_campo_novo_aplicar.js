// Proposito: RH > Minutas > Mapa: permite ACRESCENTAR um campo a uma minuta ja cadastrada, sem reenviar o .docx.
//   A pessoa digita o trecho do contrato que vira campo; o sistema mostra onde ele aparece, realca o escolhido no
//   proprio arquivo da minuta e encaixa o novo campo no mapa, sem mexer nos mapeamentos existentes.
//   Depende de src/docx-merge.js (buscarTrecho/marcarTrecho). Teste do motor: scripts/2026-12-07_teste_marcar_trecho.js
// Entradas: api/index.js e public/app.js. Saidas: os dois arquivos alterados no lugar (preserva CRLF/LF).
// Como executar (na raiz do projeto): node scripts/2026-12-07_minuta_campo_novo_aplicar.js
const fs = require('fs');
function editar(p, fn) {
  let s = fs.readFileSync(p, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  const rep = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(p + ' trecho (' + n + '): ' + a.slice(0, 90)); s = s.replace(a, () => b); };
  fn(rep);
  if (crlf) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(p, s);
}

editar('api/index.js', rep => {
  rep("docxParagrafos, padronizarTitulos } = require('../src/docx-merge');", "docxParagrafos, padronizarTitulos, buscarTrecho, marcarTrecho } = require('../src/docx-merge');");
  rep("app.delete('/api/rh/minutas/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {",
`// Acrescentar um campo a uma minuta já cadastrada, sem reenviar o arquivo: o trecho do contrato que a pessoa indica
// recebe o realce amarelo no próprio .docx guardado e entra no mapa na posição certa (pela ordem do documento);
// os campos já mapeados não mudam de lugar.
async function rhMinutaXml(id) {
  const r = await query('SELECT id, nome, slots, data FROM erp_rh_minutas WHERE id=$1', [id]);
  if (!r.length) return null;
  const entradas = zipLer(r[0].data);
  const doc = entradas.find(e => e.nome === 'word/document.xml');
  if (!doc) return null;
  return { m: r[0], entradas, doc, xml: doc.dados.toString('utf8') };
}
app.post('/api/rh/minutas/:id/campo/buscar', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  let d; try { d = await rhMinutaXml(Number(req.params.id)); } catch { d = null; }
  if (!d) return res.status(404).json({ error: 'Minuta não encontrada ou ilegível.' });
  const trecho = String(req.body.texto || '');
  if (!trecho.trim()) return res.status(400).json({ error: 'Digite o trecho do contrato que vai virar campo.' });
  const ach = buscarTrecho(d.xml, trecho);
  res.json({ total: ach.length, ocorrencias: ach.slice(0, 30).map((a, i) => ({ i, antes: a.antes, trecho: a.trecho, depois: a.depois })) });
}));
app.post('/api/rh/minutas/:id/campo', requireAuth, requireEdit('rh'), h(async (req, res) => {
  let d; try { d = await rhMinutaXml(Number(req.params.id)); } catch { d = null; }
  if (!d) return res.status(404).json({ error: 'Minuta não encontrada ou ilegível.' });
  const trecho = String(req.body.texto || '');
  if (!trecho.trim()) return res.status(400).json({ error: 'Digite o trecho do contrato que vai virar campo.' });
  const campo = RH_CAMPO_POR_COD[req.body.campo] ? req.body.campo : null;
  const antes = acharSlots(d.xml);
  const gravado = Array.isArray(d.m.slots) ? d.m.slots : [];
  if (gravado.length !== antes.length) return res.status(409).json({ error: 'O mapa desta minuta está desatualizado em relação ao arquivo. Abra o Mapa, confira e salve antes de acrescentar campos.' });
  const mk = marcarTrecho(d.xml, trecho, req.body.ocorrencia);
  if (!mk) return res.status(404).json({ error: 'Não encontrei esse trecho (ou ele já é um campo, ou atravessa uma tabulação/quebra de linha). Busque de novo.' });
  const depois = acharSlots(mk.xml);
  // posição do novo campo entre os existentes = quantos realces já vinham antes dele no documento
  const idx = antes.filter(s => s.ini < mk.posicao).length;
  if (depois.length !== antes.length + 1 || depois[idx].texto !== trecho) {
    return res.status(409).json({ error: 'Esse trecho encosta em outro campo já realçado e se confundiria com ele. Escolha um trecho que não esteja colado a outro campo.' });
  }
  const mapa = gravado.slice();
  mapa.splice(idx, 0, { n: 0, texto: trecho, nRuns: depois[idx].nRuns, campo, valor_fixo: campo === 'fixo' ? (sanitize(req.body.valor_fixo) || '') : null });
  mapa.forEach((s, i) => { s.n = i + 1; });
  d.doc.dados = Buffer.from(mk.xml, 'utf8');
  const docx = zipEscrever(d.entradas);
  await query('UPDATE erp_rh_minutas SET data=$1, byte_size=$2, slots=$3 WHERE id=$4', [docx, docx.length, JSON.stringify(mapa), d.m.id]);
  res.json({ ok: true, n: idx + 1, total: mapa.length, pendentes: mapa.filter(s => !s.campo).length });
}));

app.delete('/api/rh/minutas/:id', requireAuth, requireEdit('rh'), h(async (req, res) => {`);
});

editar('public/app.js', rep => {
  rep("    <p style=\"font-size:13px;color:var(--ink-2)\">Escolha <strong>“texto fixo”</strong>",
      "    <div style=\"margin:0 0 10px\"><button type=\"button\" class=\"btn sm\" id=\"mp-add-campo\">+ Acrescentar campo</button> <span class=\"hint\" style=\"font-size:12px\">esqueceu de realçar algo no contrato? Indique o trecho aqui — não precisa reenviar a minuta.</span></div>\n    <p style=\"font-size:13px;color:var(--ink-2)\">Escolha <strong>“texto fixo”</strong>");
  rep("  // O campo de texto fixo só faz sentido quando o slot é \"fixo\".\n  d.mapa.forEach(s => {",
`  $('#mp-add-campo').onclick = () => rhAcrescentarCampoMinuta(id, d.nome, d.campos, d.desatualizado);

  // O campo de texto fixo só faz sentido quando o slot é "fixo".
  d.mapa.forEach(s => {`);
  rep("function rhFormMinuta() {",
`// Acrescenta um campo a uma minuta já cadastrada: indica o trecho do contrato, escolhe a ocorrência e o campo.
function rhAcrescentarCampoMinuta(id, nomeMinuta, campos, desatualizado) {
  if (desatualizado) return toast('O mapa desta minuta está desatualizado em relação ao arquivo. Salve o mapa primeiro e depois acrescente o campo.');
  const opcoes = [{ v: '', t: '— escolha o campo —' }, ...campos.map(c => ({ v: c.cod, t: c.nome }))];
  openModal('Acrescentar campo — ' + nomeMinuta, \`
    <p style="font-size:13px;color:var(--ink-2)">Digite o trecho do contrato que deve virar campo (como está escrito, por exemplo <code>CURITIBA/PR</code>).
    O sistema realça esse trecho na própria minuta e o encaixa no mapa — os campos já mapeados não mudam.</p>
    <div class="field-row" style="align-items:flex-end">\${fld('ac-texto', 'Trecho do contrato', 'text', '')}<button type="button" class="btn" id="ac-buscar">Buscar</button></div>
    <div id="ac-achados" style="margin:8px 0"></div>
    <div id="ac-campo" hidden>\${fldSel('ac-cod', 'Preencher com', opcoes, '')}
      <div id="ac-fixo-box" hidden>\${fld('ac-fixo', 'Texto fixo (vale para toda emissão desta minuta)', 'text', '')}</div></div>\`,
    [{ label: 'Cancelar', onClick: closeModal },
     { label: 'Acrescentar campo', cls: 'primary', onClick: async ev => {
        const sel = document.querySelector('input[name="ac-oc"]:checked');
        if (!sel) return modalError('Busque o trecho e escolha a ocorrência que vira campo.');
        const cod = $('#ac-cod').value;
        if (!cod) return modalError('Escolha com o que esse campo é preenchido.');
        const btn = ev && ev.target; if (btn) btn.disabled = true;
        try {
          const r = await api(\`/api/rh/minutas/\${id}/campo\`, { method: 'POST', body: { texto: $('#ac-texto').value, ocorrencia: Number(sel.value), campo: cod, valor_fixo: $('#ac-fixo').value } });
          closeModal(); toast(\`Campo acrescentado (nº \${r.n} de \${r.total}).\`);
          renderRH(); rhFormMapaMinuta(id);
        } catch (e) { modalError(e.message); if (btn) btn.disabled = false; }
     }}]);
  const buscar = async () => {
    const texto = $('#ac-texto').value;
    if (!texto.trim()) return;
    $('#ac-achados').innerHTML = '<span class="hint">Buscando…</span>';
    try {
      const r = await api(\`/api/rh/minutas/\${id}/campo/buscar\`, { method: 'POST', body: { texto } });
      $('#ac-campo').hidden = !r.total;
      $('#ac-achados').innerHTML = r.total
        ? \`<div class="hint" style="margin-bottom:6px">\${r.total} ocorrência(s) — escolha a que vira campo:</div>\` + r.ocorrencias.map(o => \`<label style="display:block;margin:4px 0;font-size:12.5px;cursor:pointer">
            <input type="radio" name="ac-oc" value="\${o.i}" \${r.total === 1 ? 'checked' : ''}> …\${esc(o.antes)}<mark style="background:#fff3a0">\${esc(o.trecho)}</mark>\${esc(o.depois)}…</label>\`).join('')
        : '<div class="rh-nota aviso">Não achei esse trecho (ou ele já é um campo). Confira a grafia como aparece na pré-visualização.</div>';
    } catch (e) { $('#ac-achados').innerHTML = ''; modalError(e.message); }
  };
  $('#ac-buscar').onclick = buscar;
  $('#ac-texto').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } };
  $('#ac-cod').onchange = e => { $('#ac-fixo-box').hidden = e.target.value !== 'fixo'; };
}

function rhFormMinuta() {`);
});
console.log('ok');
