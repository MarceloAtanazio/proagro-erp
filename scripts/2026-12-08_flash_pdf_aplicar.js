// Propósito: aplicar no repositório as alterações da "Importação do PDF de prestação do Flash" (API, botão, coluna de status e <script>).
// Entradas: api/index.js, public/app.js, public/index.html (rodar na raiz do repositório).
// Saídas: os 3 arquivos alterados in loco; falha (sem gravar nada) se algum trecho não for encontrado.
// Como executar: node scripts/2026-12-08_flash_pdf_aplicar.js
const fs = require('fs');
const mudar = (arq, pares) => {
  let s = fs.readFileSync(arq, 'utf8');
  const eol = s.includes('\r\n') ? '\r\n' : '\n'; // os arquivos do repositório usam CRLF
  for (let [a, b] of pares) {
    a = a.replace(/\r?\n/g, eol); b = b.replace(/\r?\n/g, eol);
    if (!s.includes(a)) throw new Error(arq + ': trecho não encontrado: ' + a.slice(0, 60));
    s = s.replace(a, () => b);
  }
  fs.writeFileSync(arq, s);
};

mudar('api/index.js', [
  [`  const ins = await query(\`INSERT INTO erp_viaticos_despesas (solicitacao_id, categoria, data, valor, descricao)
    VALUES ($1,$2,$3,$4,$5) RETURNING id\`, [await raizFamilia(req.params.id), b.categoria, b.data, valor, sanitize(b.descricao)]);
  res.json({ ok: true, id: ins[0].id });`,
  `  // Importação do PDF do Flash: o ID da despesa (EXP-xxxx) é único; reenviar o mesmo PDF não duplica (o índice parcial é a garantia).
  const expId = typeof b.flash_exp_id === 'string' && /^EXP-\\d{1,12}$/.test(b.flash_exp_id) ? b.flash_exp_id : null;
  const fStatus = expId && ['Finalizada', 'Aberta', 'Reprovada', 'Cancelada'].includes(b.flash_status) ? b.flash_status : null;
  const ins = await query(\`INSERT INTO erp_viaticos_despesas (solicitacao_id, categoria, data, valor, descricao, flash_exp_id, flash_status)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (flash_exp_id) WHERE flash_exp_id IS NOT NULL DO NOTHING RETURNING id\`,
    [await raizFamilia(req.params.id), b.categoria, b.data, valor, sanitize(b.descricao), expId, fStatus]);
  if (!ins.length) return res.json({ ok: true, duplicada: true });
  res.json({ ok: true, id: ins[0].id });`],
  [`app.delete('/api/viaticos/despesas/:id', requireAuth`,
  `// Vincula uma despesa já lançada (ex.: pelo Excel) ao ID e status do Flash lidos do PDF, sem lançar de novo.
app.patch('/api/viaticos/despesas/:id/flash', requireAuth, requireEdit('viaticos'), h(async (req, res) => {
  const b = req.body || {};
  if (typeof b.flash_exp_id !== 'string' || !/^EXP-\\d{1,12}$/.test(b.flash_exp_id)) return res.status(400).json({ error: 'ID do Flash inválido.' });
  if (!['Finalizada', 'Aberta', 'Reprovada', 'Cancelada'].includes(b.flash_status)) return res.status(400).json({ error: 'Status do Flash inválido.' });
  try {
    const up = await query('UPDATE erp_viaticos_despesas SET flash_exp_id=$1, flash_status=$2 WHERE id=$3 AND flash_exp_id IS NULL RETURNING id', [b.flash_exp_id, b.flash_status, req.params.id]);
    if (!up.length) return res.status(409).json({ error: 'A despesa não existe ou já está ligada a um ID do Flash.' });
  } catch (e) { if (e && e.code === '23505') return res.status(409).json({ error: 'Este ID do Flash já está em outra despesa.' }); throw e; }
  res.json({ ok: true });
}));

app.delete('/api/viaticos/despesas/:id', requireAuth`],
  [`  'DELETE /api/viaticos/despesas/:id':`,
  `  'PATCH /api/viaticos/despesas/:id/flash': req => \`Vinculou a despesa de viático ID \${req.params.id} ao \${req.body.flash_exp_id} do Flash (\${req.body.flash_status})\`,
  'DELETE /api/viaticos/despesas/:id':`]
]);

mudar('public/app.js', [
  [`📥 Importar lançamentos do Flash (Excel)</button>`,
  `📥 Importar lançamentos do Flash (Excel)</button>
      \${typeof viaFlashPdfModal === 'function' ? '<button class="btn primary" id="btn-import-flash-pdf" type="button" title="Lê o PDF de prestação de contas do Flash: despesas, status (Finalizada = aprovada) e comprovantes comprimidos">📄 Importar prestação (PDF do Flash)</button>' : ''}`],
  [`$('#btn-import-flash').onclick = () => importarFlashModal(s);`,
  `$('#btn-import-flash').onclick = () => importarFlashModal(s);
    const btnFlashPdf = $('#btn-import-flash-pdf'); if (btnFlashPdf) btnFlashPdf.onclick = () => viaFlashPdfModal(s);`],
  [`<td>\${esc(d.descricao || '—')}</td>
        <td class="num">\${brl(d.valor)}</td>`,
  `<td>\${esc(d.descricao || '—')}\${d.flash_exp_id ? \`<small class="fl-aviso" style="color:var(--muted)">Flash \${esc(d.flash_exp_id)}\${d.flash_status === 'Finalizada' ? ' · aprovada' : d.flash_status ? ' · ' + esc(d.flash_status.toLowerCase()) : ''}</small>\` : ''}</td>
        <td class="num">\${brl(d.valor)}</td>`]
]);

mudar('public/index.html', [
  [`<script src="/via-comprovantes-pasta.js"></script>`, `<script src="/via-comprovantes-pasta.js"></script>\n  <script src="/via-flash-pdf.js"></script>`]
]);
console.log('OK');
