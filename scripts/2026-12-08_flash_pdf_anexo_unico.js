// Propósito: guardar o PDF do Flash importado UMA vez, na solicitação (novo tipo de anexo "viatico_prestacao"), em vez de um comprovante por despesa.
//   API: tipo mapeado para a página 'viaticos', mesma trava de escopo da evidência de cotação, tabela dona = solicitações.
//   Tela: botão "PDF do Flash" na comprovação (sempre visível, também com a OT finalizada) que abre os anexos da solicitação.
// Entradas: api/index.js, public/app.js (rodar na raiz do repositório, depois de scripts/2026-12-08_flash_pdf_aplicar.js).
// Saídas: os 2 arquivos alterados in loco; falha sem gravar se algum trecho não for encontrado.
// Como executar: node scripts/2026-12-08_flash_pdf_anexo_unico.js
const fs = require('fs');
const mudar = (arq, pares) => {
  let s = fs.readFileSync(arq, 'utf8');
  const eol = s.includes('\r\n') ? '\r\n' : '\n';
  for (let [a, b] of pares) {
    a = a.replace(/\r?\n/g, eol); b = b.replace(/\r?\n/g, eol);
    if (!s.includes(a)) throw new Error(arq + ': trecho não encontrado: ' + a.slice(0, 70));
    s = s.replace(a, () => b);
  }
  fs.writeFileSync(arq, s);
};

mudar('api/index.js', [
  [`  viatico_cotacao: 'viaticos',`, `  viatico_prestacao: 'viaticos', // PDF de prestação de contas do Flash importado, guardado uma vez por solicitação
  viatico_cotacao: 'viaticos',`],
  [`  if (a.entity_type === 'viatico_cotacao' && !(await anexoSolicitacaoNoEscopo(req.user, a.entity_id))) {
    return res.status(403).json({ error: 'Esta evidência pertence à solicitação de outro colaborador.' });`,
  `  if ((a.entity_type === 'viatico_cotacao' || a.entity_type === 'viatico_prestacao') && !(await anexoSolicitacaoNoEscopo(req.user, a.entity_id))) {
    return res.status(403).json({ error: 'Este anexo pertence à solicitação de outro colaborador.' });`],
  [`  if (req.params.type === 'viatico_cotacao' && !(await anexoSolicitacaoNoEscopo(req.user, req.params.id))) {
    return res.status(403).json({ error: 'Esta solicitação pertence a outro colaborador.' });`,
  `  if ((req.params.type === 'viatico_cotacao' || req.params.type === 'viatico_prestacao') && !(await anexoSolicitacaoNoEscopo(req.user, req.params.id))) {
    return res.status(403).json({ error: 'Esta solicitação pertence a outro colaborador.' });`],
  [`viatico_km: 'erp_viaticos_km', viatico_cotacao: 'erp_viaticos_solicitacoes',`,
   `viatico_km: 'erp_viaticos_km', viatico_cotacao: 'erp_viaticos_solicitacoes', viatico_prestacao: 'erp_viaticos_solicitacoes',`]
]);

mudar('public/app.js', [
  [`    \${!finalizada && !somenteLeitura && despesas.length && typeof viaComprovantesPasta === 'function'`,
   `    <div style="margin-top:10px"><button class="btn sm" id="via-prestacao-pdf" type="button" title="PDF de prestação de contas do Flash que foi importado nesta comprovação">📄 PDF do Flash importado</button></div>
    \${!finalizada && !somenteLeitura && despesas.length && typeof viaComprovantesPasta === 'function'`],
  [`  const btnPasta = $('#via-pasta-btn');`,
   `  const btnPrestacao = $('#via-prestacao-pdf'); if (btnPrestacao) btnPrestacao.onclick = () => openAttachments('viatico_prestacao', s.id, 'PDF do Flash importado');
  const btnPasta = $('#via-pasta-btn');`]
]);
console.log('OK');
