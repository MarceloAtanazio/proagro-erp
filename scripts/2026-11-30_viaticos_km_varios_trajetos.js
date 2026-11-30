// Proposito: permitir varios trajetos de quilometragem por viagem (botao sempre visivel apos o retorno),
//   com data do trajeto (dentro do periodo da OT) e descricao opcional. Prefill do odometro inicial com o final do ultimo trajeto.
// Entradas: public/app.js e api/index.js (relativo a raiz do repo). Migracao: supabase/migrations/2026-11-30-viaticos-km-trajeto.sql
// Saidas: os dois arquivos alterados no lugar (preserva CRLF/LF).
// Como executar: node scripts/2026-11-30_viaticos_km_varios_trajetos.js
const fs = require('fs');
function editar(p, fn) {
  let s = fs.readFileSync(p, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  const rep = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(p + ' trecho (' + n + '): ' + a.slice(0, 70)); s = s.replace(a, () => b); };
  fn(rep);
  if (crlf) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(p, s);
}
editar('api/index.js', rep => {
  rep("    SELECT k.*, s.ordem_trabalho, s.destino, s.data_inicio, s.data_fim, c.name AS colaborador_nome,",
      "    SELECT k.*, TO_CHAR(k.data_trajeto, 'YYYY-MM-DD') AS data_trajeto, s.ordem_trabalho, s.destino, s.data_inicio, s.data_fim, c.name AS colaborador_nome,");
  rep("     ORDER BY (k.status = 'enviado') DESC, k.enviado_em DESC NULLS LAST, k.id DESC`, params);",
      "     ORDER BY (k.status = 'enviado') DESC, k.enviado_em DESC NULLS LAST, k.data_trajeto NULLS LAST, k.id DESC`, params);");
  rep(`  const placa = sanitize(req.body.veiculo_placa) || null;
  const ultima =`, `  // Data do trajeto: obrigatória em registro novo e dentro do período da OT (uma viagem pode ter vários trajetos, cada um no seu dia).
  const dataTraj = String(req.body.data_trajeto || '').slice(0, 10);
  if (dataTraj && !/^\\d{4}-\\d{2}-\\d{2}$/.test(dataTraj)) return res.status(400).json({ error: 'Data do trajeto inválida.' });
  if (!dataTraj && !req.body.id) return res.status(400).json({ error: 'Informe a data do trajeto.' });
  if (dataTraj && (dataTraj < String(sol.data_inicio).slice(0, 10) || dataTraj > String(sol.data_fim).slice(0, 10))) {
    return res.status(400).json({ error: \`A data do trajeto deve estar dentro do período da viagem (\${brDateBR(sol.data_inicio)} a \${brDateBR(sol.data_fim)}).\` });
  }
  const trajetoTxt = (sanitize(req.body.trajeto) || '').slice(0, 120) || null;

  const placa = sanitize(req.body.veiculo_placa) || null;
  const ultima =`);
  rep(`          km_rodado=$6, km_previsto=$7, taxa_km=$8, valor_reembolso=$9, justificativa=$10,
          status='rascunho', decisao_motivo=NULL, updated_at=now() WHERE id=$11\`,
      [modelo, placa, sanitize(req.body.veiculo_modelo) || null, ini, fim, rodado, previsto, taxa, valor, just, atual.id]);`,
`          km_rodado=$6, km_previsto=$7, taxa_km=$8, valor_reembolso=$9, justificativa=$10,
          data_trajeto=COALESCE($12::date, data_trajeto), trajeto=$13,
          status='rascunho', decisao_motivo=NULL, updated_at=now() WHERE id=$11\`,
      [modelo, placa, sanitize(req.body.veiculo_modelo) || null, ini, fim, rodado, previsto, taxa, valor, just, atual.id, dataTraj || null, trajetoTxt]);`);
  rep(`        km_rodado, km_previsto, taxa_km, valor_reembolso, justificativa, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id\`,
    [solId, modelo, placa, sanitize(req.body.veiculo_modelo) || null, ini, fim, rodado, previsto, taxa, valor, just, req.user.id]);`,
`        km_rodado, km_previsto, taxa_km, valor_reembolso, justificativa, created_by, data_trajeto, trajeto)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id\`,
    [solId, modelo, placa, sanitize(req.body.veiculo_modelo) || null, ini, fim, rodado, previsto, taxa, valor, just, req.user.id, dataTraj, trajetoTxt]);`);
});
editar('public/app.js', rep => {
  rep(`        <strong>\${KM_MODELO_LABEL[k.modelo]}</strong>
        \${k.veiculo_placa ?`, `        <strong>\${KM_MODELO_LABEL[k.modelo]}</strong>
        \${k.data_trajeto ? \`<span class="via-km-placa">📅 \${brDate(k.data_trajeto)}</span>\` : ''}
        \${k.trajeto ? \`<span style="color:var(--ink-2);font-size:13px">\${esc(k.trajeto)}</span>\` : ''}
        \${k.veiculo_placa ?`);
  rep(`  const jaTem = m => regs.some(k => k.modelo === m && k.status !== 'rejeitado');
  const novos = [];
  if (t.carro_proprio && !jaTem('proprio')) novos.push('proprio');
  if (t.aluguel_carro && !t.troca_veiculo && !jaTem('alugado')) novos.push('alugado');`,
`  // Uma viagem pode ter vários trajetos (ex.: ida num dia, volta em outro): o botão fica sempre disponível.
  const novos = [];
  if (t.carro_proprio) novos.push('proprio');
  if (t.aluguel_carro && !t.troca_veiculo) novos.push('alugado');`);
  rep("        `<button class=\"btn sm primary\" data-kmnovo=\"${m}\">+ Informar km do ${KM_MODELO_LABEL[m].toLowerCase()}</button>`).join('')}</div>`",
      "        `<button class=\"btn sm primary\" data-kmnovo=\"${m}\">${regs.some(k => k.modelo === m && k.status !== 'rejeitado') ? '+ Adicionar outro trajeto' : '+ Informar km do ' + KM_MODELO_LABEL[m].toLowerCase()}</button>`).join('')}</div>`");
  rep(`  const linhas = regs.map(k => {
    const excedeu`, `  const linhas = [...regs].sort((a, b) => String(a.data_trajeto || '9999').localeCompare(String(b.data_trajeto || '9999')) || a.id - b.id).map(k => {
    const excedeu`);
  rep("viaKmForm(s, b.dataset.kmnovo, null, taxaKm, voltar));", "viaKmForm(s, b.dataset.kmnovo, null, taxaKm, voltar, km.registros || []));");
  rep(`function viaKmForm(s, modelo, existente, taxa, voltar) {
  const k = existente || {};`, `function viaKmForm(s, modelo, existente, taxa, voltar, registros = []) {
  const k = existente || {};
  // Novo trajeto: sugere o odômetro final do último trajeto do mesmo tipo (o carro continua de onde parou).
  const anteriores = registros.filter(x => x.modelo === modelo && x.status !== 'rejeitado');
  const ultimo = !existente && anteriores.length ? anteriores.reduce((a, b) => (Number(b.km_final) > Number(a.km_final) ? b : a)) : null;
  const dIni = String(s.data_inicio).slice(0, 10), dFim = String(s.data_fim).slice(0, 10);`);
  rep(`    <div class="form-row">
      \${fld('km-ini', 'Odômetro na saída (km)', 'number', k.km_inicial == null ? '' : k.km_inicial, 'step="0.1" min="0"')}`,
`    <div class="form-row">
      \${fld('km-data', 'Data do trajeto *', 'date', k.data_trajeto || '', \`min="\${dIni}" max="\${dFim}"\`)}
      \${fld('km-trajeto', 'Trajeto (opcional)', 'text', k.trajeto || '', 'maxlength="120" placeholder="Ex.: casa → cliente (ida)"')}
    </div>
    <div class="form-row">
      \${fld('km-ini', 'Odômetro na saída (km)', 'number', k.km_inicial == null ? (ultimo ? ultimo.km_final : '') : k.km_inicial, 'step="0.1" min="0"')}`);
  rep("km_inicial: $('#km-ini').value, km_final: $('#km-fim').value, justificativa: $('#km-just').value };",
      "km_inicial: $('#km-ini').value, km_final: $('#km-fim').value, justificativa: $('#km-just').value,\n          data_trajeto: $('#km-data').value, trajeto: $('#km-trajeto').value };");
});
console.log('ok');
