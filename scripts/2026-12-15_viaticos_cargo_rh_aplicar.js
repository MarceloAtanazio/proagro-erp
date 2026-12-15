// Propósito: o cargo e o Tier de viáticos passam a acompanhar o RH. (1) Movimentação de carreira (promoção etc.) ganha "Tier de viáticos" opcional e, ao entrar em vigor,
//            atualiza cargo (e Tier) do cadastro de viáticos; (2) editar o cargo no vínculo ou admitir também sincroniza; (3) Viáticos > Configurações ganha o botão
//            "Sincronizar cargos com o RH" (mostra a lista do que muda e só aplica ao confirmar); (4) a aplicação das movimentações também roda ao abrir telas de viáticos.
// Entradas: api/index.js, public/app.js, blocos scripts/2026-12-15_viaticos_cargo_rh_{helper,endpoints}.txt. Coluna nova: supabase/migrations/2026-12-15-rh-movimentacao-tier.sql (rodar antes de publicar).
// Saídas: api/index.js e public/app.js alterados (idempotente). Como executar: node scripts/2026-12-15_viaticos_cargo_rh_aplicar.js (raiz do repo)
const fs = require('fs');
const bloco = n => fs.readFileSync(`scripts/2026-12-15_viaticos_cargo_rh_${n}.txt`, 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, '');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 90)); return s.replace(a, () => b); };

edita('api/index.js', s => {
  if (s.includes('viaticosSincronizarCargo')) return s;
  s = troca(s, "app.use('/api/rh', (req, res, next) => {\n  if (Date.now() - rhMovUltimaRodada", "app.use(['/api/rh', '/api/colaboradores', '/api/viaticos'], (req, res, next) => {\n  if (Date.now() - rhMovUltimaRodada");
  s = troca(s, "async function rhAplicarMovimentacoes() {", bloco('helper'));
  s = troca(s, "        [m.id, salAnt, v.cargo, v.departamento]);\n", "        [m.id, salAnt, v.cargo, v.departamento]);\n      await query('UPDATE erp_rh_movimentacoes SET tier_anterior=(SELECT tier FROM erp_colaboradores WHERE id=$2) WHERE id=$1', [m.id, m.colaborador_id]);\n");
  s = troca(s, "          [v.id, m.cargo_novo, m.departamento_novo, m.salario_novo]);\n      }", "          [v.id, m.cargo_novo, m.departamento_novo, m.salario_novo]);\n        // Viáticos acompanha o RH: o cargo (e o Tier, se a promoção trouxe) passam a valer no cadastro de viáticos.\n        await query('UPDATE erp_colaboradores SET cargo=COALESCE($2,cargo), tier=COALESCE($3,tier) WHERE id=$1', [m.colaborador_id, m.cargo_novo, m.tier_novo]);\n      }");
  // POST movimentação
  s = troca(s, "  const mudaCargo = cargo && cargo !== v.cargo, mudaDepto = depto && depto !== v.departamento;\n  if (!mudaCargo && !mudaDepto && salario == null) return res.status(400).json({ error: 'Informe o que muda: cargo, departamento ou salário.' });",
    "  const mudaCargo = cargo && cargo !== v.cargo, mudaDepto = depto && depto !== v.departamento;\n  const tierNovo = ['A', 'B'].includes(b.tier_novo) ? b.tier_novo : null;\n  const tierAtual = (await query('SELECT tier FROM erp_colaboradores WHERE id=$1', [id]))[0];\n  const mudaTier = tierNovo && (!tierAtual || tierNovo !== tierAtual.tier);\n  if (!mudaCargo && !mudaDepto && salario == null && !mudaTier) return res.status(400).json({ error: 'Informe o que muda: cargo, departamento, salário ou Tier de viáticos.' });");
  s = troca(s, "        salario_novo, percentual, motivo, registrado_por)\n     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,", "        salario_novo, percentual, motivo, registrado_por, tier_novo)\n     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,");
  s = troca(s, "perc != null && Math.abs(perc) < 1000 ? perc : null, sanitize(b.motivo) || null, req.user.id]);\n  const aplicadas", "perc != null && Math.abs(perc) < 1000 ? perc : null, sanitize(b.motivo) || null, req.user.id, mudaTier ? tierNovo : null]);\n  const aplicadas");
  // GET movimentações
  s = troca(s, "m.salario_novo, m.salario_anterior, m.percentual, m.motivo, m.obs, m.aplicada_em\n       FROM erp_rh_movimentacoes m WHERE m.colaborador_id=$1", "m.salario_novo, m.salario_anterior, m.percentual, m.motivo, m.obs, m.aplicada_em, m.tier_novo, m.tier_anterior\n       FROM erp_rh_movimentacoes m WHERE m.colaborador_id=$1");
  s = troca(s, "app.get('/api/rh/colaboradores/:id/movimentacoes', requireAuth, requireViewAny(['rh']), h(async (req, res) => {", bloco('endpoints'));
  // vínculo: editar/admitir
  s = troca(s, "  await query(`UPDATE erp_rh_vinculos SET ${set}, updated_at=now() WHERE id=` + D + (cols.length + 1), [...vals, id]);\n", "  await query(`UPDATE erp_rh_vinculos SET ${set}, updated_at=now() WHERE id=` + D + (cols.length + 1), [...vals, id]);\n  if (corpo.cargo !== undefined) await viaticosSincronizarCargo(atual[0].colaborador_id);\n");
  s = troca(s, "    'Vigência inicial (admissão)', req.user.id);\n  res.json({ ok: true, id: ins[0].id });", "    'Vigência inicial (admissão)', req.user.id);\n  if (ins[0].cargo) await viaticosSincronizarCargo(id);\n  res.json({ ok: true, id: ins[0].id });");
  return s;
});

edita('public/app.js', s => {
  if (s.includes('mv-tier')) return s;
  // formulário da movimentação
  s = troca(s, "      ${fld('mv-motivo', 'Motivo', 'text', '', 'placeholder=\"Ex.: Promoção a Gerente\"')}\n    </div>", "      ${fld('mv-motivo', 'Motivo', 'text', '', 'placeholder=\"Ex.: Promoção a Gerente\"')}\n    </div>\n    <div class=\"form-row\">\n      ${fldSel('mv-tier', 'Tier de viáticos (diárias)', [{ v: '', t: 'Manter o atual' }, { v: 'A', t: 'Tier A' }, { v: 'B', t: 'Tier B' }], '')}\n      <p class=\"hint\" style=\"align-self:end; margin:0 0 8px\">O cargo desta movimentação também passa a valer em Viáticos. O Tier só muda se você escolher aqui.</p>\n    </div>");
  s = troca(s, "departamento_novo: $('#mv-depto').value, salario_novo: sal === '' ? null : Number(sal), motivo: $('#mv-motivo').value };", "departamento_novo: $('#mv-depto').value, salario_novo: sal === '' ? null : Number(sal), motivo: $('#mv-motivo').value, tier_novo: $('#mv-tier').value || null };");
  // exibição
  s = troca(s, "         m.salario_novo != null ? 'salário <strong>' + brl(Number(m.salario_novo)) + '</strong>' : ''].filter(Boolean).join(' · ')}.", "         m.salario_novo != null ? 'salário <strong>' + brl(Number(m.salario_novo)) + '</strong>' : '',\n         m.tier_novo ? 'Tier de viáticos <strong>' + esc(m.tier_novo) + '</strong>' : ''].filter(Boolean).join(' · ')}.");
  s = troca(s, "        <td>${m.cargo_novo ? mudanca(m.cargo_anterior, m.cargo_novo, x => x) : '—'}</td>", "        <td>${m.cargo_novo ? mudanca(m.cargo_anterior, m.cargo_novo, x => x) : '—'}${m.tier_novo ? `<div class=\"hint\" style=\"margin:0\">Tier de viáticos: ${m.tier_anterior ? esc(m.tier_anterior) + ' → ' : ''}<strong>${esc(m.tier_novo)}</strong></div>` : ''}</td>");
  // botão em Viáticos > Configurações
  s = troca(s, "      <span class=\"hint\" style=\"margin:0\">Inativar preserva o histórico", "      <button class=\"btn sm\" id=\"cb-sync-rh\" type=\"button\" title=\"Copia o cargo do contrato em vigor no RH para o cadastro de viáticos\">🔄 Sincronizar cargos com o RH</button>\n      <span class=\"hint\" style=\"margin:0\">Inativar preserva o histórico");
  s = troca(s, "  document.querySelectorAll('[data-editar-colab]').forEach(b => b.onclick = () => {", `  const sync = $('#cb-sync-rh');
  if (sync) sync.onclick = async () => {
    try {
      const dif = await api('/api/viaticos/cargos-divergentes');
      if (!dif.length) return toast('Os cargos de viáticos já estão iguais aos do RH.');
      openModal('Sincronizar cargos com o RH', \`<p class="hint" style="margin-top:0">O cargo de viáticos de <strong>\${dif.length}</strong> colaborador(es) ativo(s) difere do contrato em vigor no RH. Ao confirmar, o cadastro de viáticos passa a ter o cargo do RH. O Tier não é alterado.</p>
        <div class="table-wrap"><table><thead><tr><th>Colaborador</th><th>Cargo em Viáticos</th><th>Cargo no RH</th></tr></thead>
        <tbody>\${dif.map(d => \`<tr><td>\${esc(d.name)}</td><td>\${esc(d.cargo_viaticos || '—')}</td><td><strong>\${esc(d.cargo_rh)}</strong></td></tr>\`).join('')}</tbody></table></div>\`,
        [{ label: 'Cancelar', onClick: closeModal },
         { label: 'Atualizar ' + dif.length + ' cargo(s)', cls: 'primary', onClick: async () => {
            try { const r = await api('/api/viaticos/sincronizar-cargos', { method: 'POST', body: { ids: dif.map(d => d.id) } }); closeModal(); toast(r.atualizados + ' cargo(s) atualizado(s).'); renderViaticosConfig(); }
            catch (e) { modalError(e.message); }
         } }], { wide: true });
    } catch (e) { toast(e.message); }
  };
  document.querySelectorAll('[data-editar-colab]').forEach(b => b.onclick = () => {`);
  return s;
});
console.log('ok');
