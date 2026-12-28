// Propósito: Contas a Pagar: gerar o "Pacote da tesouraria" (ZIP) só com os títulos marcados, pela barra de seleção do visual novo.
//   - tema-listas.js: botão "Pacote tesouraria" na barra; tema-listas.css: a barra quebra em duas linhas em tela estreita.
//   - app.js: pagarPacoteComData/pagarGerarPacote recebem `selecao`; PDF e LEIAME dizem "seleção manual" em vez do filtro da tela;
//     o resultado passa a contar as transferências, a avisar dos títulos sem forma de pagamento (ficam fora das planilhas do banco)
//     e a listar as pendências mesmo quando nenhum título está completo; o texto dos filtros não sai mais "Status: undefined"
//     nas abas Pendentes, A enviar e Enviados.
// Entradas: public/app.js, public/tema-listas.js, public/tema-listas.css. Saídas: os mesmos arquivos alterados (idempotente, preserva CRLF).
// Como executar: node scripts/2026-12-28_pagar_pacote_selecao_aplicar.js   (na raiz do projeto)
const fs = require('fs');
function edita(arq, marca, trocas) {
  let s = fs.readFileSync(arq, 'utf8');
  if (s.includes(marca)) return console.log('já aplicado:', arq);
  const crlf = s.includes('\r\n'); if (crlf) s = s.replace(/\r\n/g, '\n');
  for (const [de, para] of trocas) {
    const n = s.split(de).length - 1;
    if (n !== 1) throw new Error(`${arq}: esperava 1 ocorrência, achei ${n}: ${de.slice(0, 80)}`);
    s = s.replace(de, () => para);
  }
  fs.writeFileSync(arq, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok', arq);
}

edita('public/app.js', 'function pagarPacoteComData(rows, selecao)', [
  // texto dos filtros: todos os status da tela, com os mesmos nomes das abas
  ["(es ? { pendente: 'Pendientes', vencido: 'Vencidos', pago: 'Pagados' } : { pendente: 'Pendentes', vencido: 'Vencidos', pago: 'Pagos' })[v('f-status')]",
   "(es ? { pendente: 'Por pagar', pendsel: 'Pendientes', aenviar: 'Por enviar a Tesorería', enviado: 'Enviados a Tesorería', vencido: 'Vencidos', pago: 'Pagados' }\n    : { pendente: 'Em aberto', pendsel: 'Pendentes', aenviar: 'A enviar à tesouraria', enviado: 'Enviados à tesouraria', vencido: 'Vencidos', pago: 'Pagos' })[v('f-status')]"],

  // pergunta da data
  [`// Antes do pacote: pergunta a data de pagamento que vai nas planilhas do lote Santander (vazio = vencimento de cada título).
function pagarPacoteComData(rows) {
  if (!rows.length) return toast('Nenhum título nos filtros atuais para exportar.');
  openModal('Data de pagamento do lote', \`
    <p style="font-size:13.5px;color:var(--ink-2)">Os \${rows.length} título(s) da tela entram no pacote. Informe a data em que a tesouraria deve pagar; ela vai nas planilhas de PIX e de boleto do Santander.</p>`,
   `// Antes do pacote: pergunta a data de pagamento que vai nas planilhas do lote Santander (vazio = vencimento de cada título).
// \`selecao\`: os títulos vieram das caixas marcadas na lista (barra de seleção), e não do filtro da tela.
function pagarPacoteComData(rows, selecao) {
  if (!rows.length) return toast('Nenhum título nos filtros atuais para exportar.');
  const quais = !selecao ? \`Os \${rows.length} título(s) da tela entram no pacote.\`
    : \`\${rows.length === 1 ? 'Só <strong>o título selecionado</strong> entra' : \`Só <strong>os \${rows.length} títulos selecionados</strong> entram\`} no pacote (\${brl(rows.reduce((s, r) => s + Number(r.amount || 0), 0))}).\`;
  const jaEnviados = rows.filter(r => r.status === 'pendente' && r.enviado_tesouraria_em).length;
  openModal(selecao ? 'Pacote da tesouraria — só os selecionados' : 'Data de pagamento do lote', \`
    <p style="font-size:13.5px;color:var(--ink-2)">\${quais} Informe a data em que a tesouraria deve pagar; ela vai nas planilhas de PIX e de boleto do Santander.</p>`],
  [`    <p class="hint" style="margin-top:8px">Deixe em branco para usar o vencimento de cada título.</p>\`,
    [{ label: 'Cancelar', onClick: closeModal },
     { label: 'Gerar pacote'`,
   `    <p class="hint" style="margin-top:8px">Deixe em branco para usar o vencimento de cada título. Ao gerar, os títulos que entram nas planilhas do Santander passam a <strong>Enviados à tesouraria</strong>.</p>
    \${jaEnviados ? \`<div class="alert-item warn" style="margin-top:10px">⚠️ <strong>\${jaEnviados} \${jaEnviados === 1 ? 'título já foi enviado' : 'títulos já foram enviados'} à tesouraria</strong> e \${jaEnviados === 1 ? 'entra' : 'entram'} de novo neste pacote.</div>\` : ''}\`,
    [{ label: 'Cancelar', onClick: closeModal },
     { label: 'Gerar pacote'`],
  [`closeModal(); pagarGerarPacote(rows, d || null);`, `closeModal(); pagarGerarPacote(rows, d || null, selecao);`],

  // geração
  [`async function pagarGerarPacote(rows, dataPg) {`, `async function pagarGerarPacote(rows, dataPg, selecao) {`],
  [`  let cancelado = false;
  const status = m => { const el = document.getElementById('pk-status');`,
   `  let cancelado = false;
  // Numa seleção manual, os filtros da tela não descrevem o que entrou no pacote.
  const rotuloFiltros = idioma => !selecao ? pagarFiltrosTexto(idioma)
    : idioma === 'es' ? \`selección manual (\${rows.length} \${rows.length === 1 ? 'pago' : 'pagos'})\` : \`Seleção manual (\${rows.length} título(s))\`;
  const status = m => { const el = document.getElementById('pk-status');`],
  [`status('Consultando os boletos e as aprovações dos títulos filtrados…');`, `status('Consultando os boletos e as aprovações dos títulos…');`],
  [`exportPagarPDF(rows, pagarFiltrosTexto('pt'), { blob: true, refs })`, `exportPagarPDF(rows, rotuloFiltros('pt'), { blob: true, refs })`],
  [`    let lote = null, loteErro = '';
    try { lote = await api('/api/payables/lote-santander', { method: 'POST', body: { ids: rows.map(r => r.id), simular: false, reenviar: true, data_pagamento: dataPg || null } }); }
    catch (e) { loteErro = e.message; }`,
   `    // Confere antes de gerar: sem nenhum título completo o servidor recusa o lote, e a lista do que falta não chegaria à tela.
    let lote = null, loteErro = '';
    const pedirLote = simular => api('/api/payables/lote-santander', { method: 'POST', body: { ids: rows.map(r => r.id), simular, reenviar: true, data_pagamento: dataPg || null } });
    const qtdNoLote = l => (l ? l.pix.qtd + l.transf.qtd + l.boleto.qtd : 0);
    try { lote = await pedirLote(true); if (cancelado) return; if (qtdNoLote(lote)) lote = await pedirLote(false); }
    catch (e) { lote = null; loteErro = e.message; }`],
  [`rows, filtros: pagarFiltrosTexto('es'), usuario: USER.name, empresa,`, `rows, filtros: rotuloFiltros('es'), usuario: USER.name, empresa,`],
  ["const nomeZip = `Pacote_Tesouraria_${hoje}.zip`;", "const nomeZip = `Pacote_Tesouraria_${selecao ? 'selecao_' : ''}${hoje}.zip`;"],

  // resultado
  [`    const lista = (arr, f) => arr.slice(0, 6)`,
   `    const semForma = rows.filter(r => r.status !== 'pago' && !PAGAR_FORMA_LABEL[r.payment_method]);
    const partesLote = lote ? [[lote.pix, 'PIX'], [lote.transf, 'transferência(s)'], [lote.boleto, 'boleto(s)']].filter(([x]) => x.qtd).map(([x, nome]) => \`<strong>\${x.qtd}</strong> \${nome} (\${brl(x.total)})\`).join(' · ') : '';
    const lista = (arr, f) => arr.slice(0, 6)`],
  ["${lote ? `<li>Lote Santander: <strong>${lote.pix.qtd}</strong> PIX (${brl(lote.pix.total)}) e <strong>${lote.boleto.qtd}</strong> boleto(s) (${brl(lote.boleto.total)}), na pasta <strong>Lote_Santander</strong>${lote.pix.qtd + lote.boleto.qtd ? '. Esses títulos ficaram como enviados à tesouraria' : ''}</li>` : ''}",
   "${lote ? `<li>Lote Santander: ${partesLote ? partesLote + ', na pasta <strong>Lote_Santander</strong>. Esses títulos ficaram como enviados à tesouraria' : 'nenhum título entrou nas planilhas do banco, e nenhum foi marcado como enviado'}</li>` : ''}"],
  ["      ${mb > 20 ? `<div class=\"alert-item warn\"",
   "      ${semForma.length ? `<div class=\"alert-item warn\" style=\"margin-top:10px\">⚠️ <strong>${semForma.length} título(s) sem forma de pagamento</strong>: estão no PDF e no Excel, mas ficaram fora das planilhas do Santander e não foram marcados como enviados. Para incluir, informe PIX, boleto ou transferência no título e gere de novo:<ul class=\"pk-resumo\">${lista(semForma, r => `<li>${r.id} · ${esc(r.description)}</li>`)}</ul></div>` : ''}\n      ${mb > 20 ? `<div class=\"alert-item warn\""],
  [`Filtre menos títulos e gere de novo, se precisar.`, `Se precisar, gere de novo com menos títulos.`],
  [`    if (lote && lote.pix.qtd + lote.boleto.qtd) renderPagar();`, `    if (qtdNoLote(lote)) renderPagar();`]
]);

edita('public/tema-listas.js', 'data-exp="pacote"', [
  [`          else if (formato === 'lote') pagarLoteSantander(sel);`,
   `          else if (formato === 'lote') pagarLoteSantander(sel);
          else if (formato === 'pacote') pagarPacoteComData(sel, true);`],
  [`<button data-exp="lote">Lote Santander</button>'`,
   `<button data-exp="lote">Lote Santander</button><button data-exp="pacote" title="ZIP só com os selecionados: PDF, Excel, boletos, aprovações, LEIAME.txt e as planilhas do Santander">Pacote tesouraria</button>'`]
]);

edita('public/tema-listas.css', '.nd-dock.nd-dock-sel { flex-direction: column;', [
  [`@media (max-width: 1100px) { .nd-resumo { grid-template-columns: 1fr 1fr; } .nd-dock-dica { display: none; } }\n`,
   `@media (max-width: 1100px) { .nd-resumo { grid-template-columns: 1fr 1fr; } .nd-dock-dica { display: none; } }
/* tela estreita: os botões da seleção não cabem ao lado do total; vão para a linha de baixo e quebram se precisar */
@media (max-width: 780px) {
  .nd-dock.nd-dock-sel { flex-direction: column; align-items: stretch; gap: 10px; padding: 14px 16px; border-radius: 24px; width: max-content; }
  .nd-dock.nd-dock-sel .nd-dock-acoes { flex-wrap: wrap; }
}\n`]
]);
