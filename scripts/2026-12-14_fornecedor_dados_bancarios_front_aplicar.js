// Propósito: front da forma de pagamento padrão + dados bancários do fornecedor (formulário do fornecedor, título de Contas a Pagar herdando a forma
//            do fornecedor, e a tela/ZIP do lote Santander com o terceiro arquivo "dados bancários") em public/app.js.
// Entradas: public/app.js. Saídas: public/app.js alterado. Como executar: node scripts/2026-12-14_fornecedor_dados_bancarios_front_aplicar.js (raiz do repo)
// OBS.: a parte do servidor (api/index.js, src/lote-santander.js, src/bancos.js, migração) foi aplicada por comando avulso; os arquivos são o registro final.
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };
edita('public/app.js', s => {
  if (s.includes('SUP_BANCOS')) return s;
  // ---- formulário do fornecedor ----
  s = troca(s, "const PIX_TIPOS = ", `// Bancos mais usados (código COMPE e nome). O ISPB que a planilha do banco pede é resolvido no servidor (src/bancos.js).
const SUP_BANCOS = [['001', 'Banco do Brasil'], ['033', 'Santander'], ['104', 'Caixa Econômica Federal'], ['237', 'Bradesco'], ['341', 'Itaú Unibanco'], ['260', 'Nubank'], ['077', 'Banco Inter'],
  ['756', 'Sicoob'], ['748', 'Sicredi'], ['336', 'C6 Bank'], ['422', 'Safra'], ['212', 'Banco Original'], ['623', 'Banco Pan'], ['655', 'Votorantim'], ['041', 'Banrisul'], ['070', 'BRB'],
  ['380', 'PicPay'], ['290', 'PagBank'], ['323', 'Mercado Pago'], ['197', 'Stone'], ['136', 'Unicred'], ['085', 'Ailos'], ['133', 'Cresol']];
const SUP_CONTA_TIPOS = [{ v: 'corrente', t: 'Conta corrente' }, { v: 'poupanca', t: 'Conta poupança' }, { v: 'pagamento', t: 'Conta pagamento' }];
const supBancoRotulo = r => (r.banco_numero ? r.banco_numero + ' — ' + (r.banco_nome || (SUP_BANCOS.find(b => b[0] === r.banco_numero) || [])[1] || '') : '');
const PIX_TIPOS = `);
  s = troca(s, `    \${fldSel('s-status', 'Status', [{ v: 'ativo', t: 'Ativo' }, { v: 'inativo', t: 'Inativo' }], r.status || 'ativo')}
    \${fld('s-notes', 'Observações', 'text', r.notes || '')}`,
`    \${fldSel('s-forma', 'Forma de pagamento padrão', [{ v: '', t: '— definir em cada título —' }, ...Object.entries(PM_LABELS).map(([v, t]) => ({ v, t }))], r.forma_pagamento || '')}
    <p class="rh-custo-nota" style="margin-top:-8px" id="s-forma-nota">Os novos títulos deste fornecedor já nascem com esta forma de pagamento.</p>
    <div id="s-banco-wrap" style="display:\${r.forma_pagamento === 'transferencia' || r.banco_numero ? 'block' : 'none'}">
      <div class="form-row">
        <div class="field"><label for="s-banco">Banco</label><input id="s-banco" list="s-bancos" value="\${esc(supBancoRotulo(r))}" placeholder="código ou nome (ex.: 237 — Bradesco)" autocomplete="off">
          <datalist id="s-bancos">\${SUP_BANCOS.map(b => \`<option value="\${b[0]} — \${esc(b[1])}">\`).join('')}</datalist></div>
        \${fldSel('s-contatipo', 'Tipo de conta', SUP_CONTA_TIPOS, r.conta_tipo || 'corrente')}
      </div>
      <div class="form-row">
        \${fld('s-agencia', 'Agência', 'text', r.agencia || '', 'inputmode="numeric" placeholder="sem dígito ou com (ex.: 1234-5)"')}
        \${fld('s-conta', 'Conta (com dígito)', 'text', r.conta || '', 'placeholder="12345-6"')}
      </div>
      <div id="s-ispb-wrap" style="display:none">\${fld('s-ispb', 'ISPB do banco (8 dígitos)', 'text', r.banco_ispb || '', 'inputmode="numeric" maxlength="8" placeholder="só para bancos fora da lista"')}</div>
      <p class="rh-custo-nota" style="margin-top:-8px">O titular é o próprio fornecedor (CPF/CNPJ acima). Títulos pagos por <strong>Transferência</strong> entram no lote do Santander em arquivo próprio, com estes dados.</p>
    </div>
    \${fldSel('s-status', 'Status', [{ v: 'ativo', t: 'Ativo' }, { v: 'inativo', t: 'Inativo' }], r.status || 'ativo')}
    \${fld('s-notes', 'Observações', 'text', r.notes || '')}`);
  s = troca(s, "          colaborador_id: $('#s-colaborador').value || null\n        };",
`          colaborador_id: $('#s-colaborador').value || null,
          forma_pagamento: $('#s-forma').value, banco_numero: (($('#s-banco').value.match(/^\\s*(\\d{1,3})/) || [])[1]) || '', banco_nome: (($('#s-banco').value.match(/—\\s*(.+)$/) || [])[1] || '').trim(),
          banco_ispb: $('#s-ispb').value, agencia: $('#s-agencia').value, conta: $('#s-conta').value, conta_tipo: $('#s-contatipo').value
        };
        if (body.forma_pagamento === 'transferencia' && !(body.banco_numero && body.agencia && body.conta)) return modalError('Para pagamento por transferência, informe banco, agência e conta.');
        if (body.forma_pagamento === 'pix' && !body.pix_key.trim()) return modalError('Para pagamento por PIX, informe a chave PIX.');`);
  s = troca(s, "  fornecedorConsultaDocumento(r, isEdit);\n}",
`  fornecedorConsultaDocumento(r, isEdit);
  const atualizaBanco = () => {
    const f = $('#s-forma').value, cod = (($('#s-banco').value.match(/^\\s*(\\d{1,3})/) || [])[1] || '').padStart(3, '0');
    $('#s-banco-wrap').style.display = (f === 'transferencia' || $('#s-banco').value.trim() || $('#s-agencia').value.trim() || $('#s-conta').value.trim()) ? 'block' : 'none';
    $('#s-ispb-wrap').style.display = (cod !== '000' && !SUP_BANCOS.some(b => b[0] === cod)) ? 'block' : 'none';
  };
  $('#s-forma').onchange = atualizaBanco; $('#s-banco').oninput = atualizaBanco; atualizaBanco();
}`);
  // ---- título: herda a forma de pagamento do fornecedor e avisa de dados bancários faltando ----
  s = troca(s, `    \${fld('p-notes', 'Observações', 'text', r.notes || '')}\`,
    [{ label: 'Cancelar', onClick: closeModal },
     { label: isEdit ? 'Salvar alterações' : 'Criar título'`, `    <div id="p-transf-wrap" style="display:\${r.payment_method === 'transferencia' ? 'block' : 'none'}"><p id="p-transf-info" class="rh-custo-nota" style="margin:0 0 12px"></p></div>
    \${fld('p-notes', 'Observações', 'text', r.notes || '')}\`,
    [{ label: 'Cancelar', onClick: closeModal },
     { label: isEdit ? 'Salvar alterações' : 'Criar título'`);
  s = troca(s, `  $('#p-pm').onchange = () => {
    $('#p-pix-wrap')`, `  const transfInfo = () => {
    const sup = sups.find(x => String(x.id) === $('#p-sup').value), el = $('#p-transf-info'); if (!el) return;
    $('#p-transf-wrap').style.display = $('#p-pm').value === 'transferencia' ? 'block' : 'none';
    el.innerHTML = !sup ? 'Escolha o fornecedor.' : (sup.banco_numero && sup.agencia && sup.conta)
      ? 'Dados bancários do fornecedor: <strong>' + esc(supBancoRotulo(sup)) + '</strong> · ag. ' + esc(sup.agencia) + ' · conta ' + esc(sup.conta) + '. Para alterar, edite o fornecedor.'
      : '<span style="color:var(--danger)">⚠ Este fornecedor não tem dados bancários cadastrados: o título ficará de fora do lote até você preenchê-los no cadastro do fornecedor.</span>';
  };
  $('#p-pm').onchange = () => {
    transfInfo();
    $('#p-pix-wrap')`);
  s = troca(s, `  $('#p-sup').onchange = () => {
    if ($('#p-pm').value === 'pix') {`, `  $('#p-sup').onchange = () => {
    const sp = sups.find(x => String(x.id) === $('#p-sup').value);
    if (!isEdit && !$('#p-pm').value && sp && sp.forma_pagamento) { $('#p-pm').value = sp.forma_pagamento; $('#p-pm').onchange(); }
    transfInfo();
    if ($('#p-pm').value === 'pix') {`);
  // ---- lote ----
  s = troca(s, "${lin('PIX (planilhaPix)', r.pix)}${lin('Boleto (planilhaBarra)', r.boleto)}", "${lin('PIX por chave (planilhaPix)', r.pix)}${r.transf.qtd ? lin('PIX por dados bancários — transferência (planilhaPixDadosBancarios)', r.transf) : ''}${lin('Boleto (planilhaBarra)', r.boleto)}");
  s = troca(s, "forma de pagamento diferente de PIX/boleto, ou já pagos.", "sem forma de pagamento definida, ou já pagos.");
  s = troca(s, "if (!ultimo || !(ultimo.pix.qtd + ultimo.boleto.qtd))", "if (!ultimo || !(ultimo.pix.qtd + ultimo.boleto.qtd + ultimo.transf.qtd))");
  s = troca(s, "          if (r.boleto.qtd) setTimeout(() => baixar(`planilhaBarra_${d}.csv`, r.boleto.csv), 400);\n          closeModal(); toast(`Lote gerado: ${r.pix.qtd} PIX e ${r.boleto.qtd} boleto(s).",
    "          if (r.transf.qtd) setTimeout(() => baixar(`planilhaPixDadosBancarios_${d}.csv`, r.transf.csv), 300);\n          if (r.boleto.qtd) setTimeout(() => baixar(`planilhaBarra_${d}.csv`, r.boleto.csv), 600);\n          closeModal(); toast(`Lote gerado: ${r.pix.qtd} PIX, ${r.transf.qtd} por dados bancários e ${r.boleto.qtd} boleto(s).");
  s = troca(s, "      if (lote.boleto.qtd) zip.file('Lote_Santander/planilhaBarra.csv', lote.boleto.csv);", "      if (lote.transf.qtd) zip.file('Lote_Santander/planilhaPixDadosBancarios.csv', lote.transf.csv);\n      if (lote.boleto.qtd) zip.file('Lote_Santander/planilhaBarra.csv', lote.boleto.csv);");
  return s;
});
console.log('ok');
