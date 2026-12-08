// Propósito: tornar a API de despesas compatível com o banco ANTES da migração 2026-12-08-viaticos-despesa-flash-pdf.sql:
//   sem as colunas flash_*, o lançamento normal (e o Excel) segue igual; só o fluxo do PDF devolve um aviso claro.
// Entradas: api/index.js (rodar na raiz do repositório, depois de scripts/2026-12-08_flash_pdf_aplicar.js).
// Saídas: api/index.js alterado in loco; falha sem gravar se algum trecho não for encontrado.
// Como executar: node scripts/2026-12-08_flash_pdf_compat_migracao.js
const fs = require('fs');
const arq = 'api/index.js';
let s = fs.readFileSync(arq, 'utf8');
const eol = s.includes('\r\n') ? '\r\n' : '\n';
const troca = (a, b) => {
  a = a.replace(/\r?\n/g, eol); b = b.replace(/\r?\n/g, eol);
  if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 70));
  s = s.replace(a, () => b);
};

troca(`// ---- Despesas (itens de comprovação) ----`,
`// ---- Despesas (itens de comprovação) ----
// As colunas flash_exp_id/flash_status vêm da migração 2026-12-08-viaticos-despesa-flash-pdf.sql. Enquanto ela não foi aplicada, o
// lançamento comum segue como sempre e só a importação do PDF do Flash é recusada, com a explicação (consulta cacheada por 1 min).
let _flashCols = { ok: false, em: 0 };
async function despesaTemColunasFlash() {
  if (_flashCols.ok) return true;
  if (Date.now() - _flashCols.em < 60000) return false;
  const r = await query(\`SELECT COUNT(*)::int AS c FROM information_schema.columns WHERE table_name='erp_viaticos_despesas' AND column_name IN ('flash_exp_id','flash_status')\`);
  _flashCols = { ok: r[0].c === 2, em: Date.now() };
  return _flashCols.ok;
}
const MSG_SEM_COLUNAS_FLASH = 'A importação do PDF do Flash precisa de uma atualização do banco (migração 2026-12-08-viaticos-despesa-flash-pdf.sql). Peça para aplicá-la e tente de novo.';`);

troca(`  const ins = await query(\`INSERT INTO erp_viaticos_despesas (solicitacao_id, categoria, data, valor, descricao, flash_exp_id, flash_status)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (flash_exp_id) WHERE flash_exp_id IS NOT NULL DO NOTHING RETURNING id\`,
    [await raizFamilia(req.params.id), b.categoria, b.data, valor, sanitize(b.descricao), expId, fStatus]);
  if (!ins.length) return res.json({ ok: true, duplicada: true });`,
`  if (expId && !(await despesaTemColunasFlash())) return res.status(409).json({ error: MSG_SEM_COLUNAS_FLASH });
  const ins = expId
    ? await query(\`INSERT INTO erp_viaticos_despesas (solicitacao_id, categoria, data, valor, descricao, flash_exp_id, flash_status)
        VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (flash_exp_id) WHERE flash_exp_id IS NOT NULL DO NOTHING RETURNING id\`,
        [await raizFamilia(req.params.id), b.categoria, b.data, valor, sanitize(b.descricao), expId, fStatus])
    : await query(\`INSERT INTO erp_viaticos_despesas (solicitacao_id, categoria, data, valor, descricao)
        VALUES ($1,$2,$3,$4,$5) RETURNING id\`, [await raizFamilia(req.params.id), b.categoria, b.data, valor, sanitize(b.descricao)]);
  if (!ins.length) return res.json({ ok: true, duplicada: true });`);

troca(`  try {
    const up = await query('UPDATE erp_viaticos_despesas SET flash_exp_id=$1`,
`  if (!(await despesaTemColunasFlash())) return res.status(409).json({ error: MSG_SEM_COLUNAS_FLASH });
  try {
    const up = await query('UPDATE erp_viaticos_despesas SET flash_exp_id=$1`);

fs.writeFileSync(arq, s);
console.log('OK');
