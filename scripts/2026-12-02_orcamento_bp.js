// Proposito: Business Plan no Orcamento Anual: endpoints GET/PUT /api/budgets/:year/bp (api/index.js) e, na tela
//   (public/app.js), dois cartoes de destaque: "Vendas previstas no BP" e "Despesas sobre o BP" (% x meta, padrao 8%),
//   com modal para informar/editar o BP do ano. Requer a migracao supabase/migrations/2026-12-02-orcamento-business-plan.sql.
// Entradas: api/index.js e public/app.js. Saidas: os dois arquivos alterados no lugar (preserva CRLF/LF).
// Como executar: node scripts/2026-12-02_orcamento_bp.js
const fs = require('fs');
function editar(p, fn) {
  let s = fs.readFileSync(p, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  const rep = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(p + ' trecho (' + n + '): ' + a.slice(0, 80)); s = s.replace(a, () => b); };
  fn(rep);
  if (crlf) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(p, s);
}

editar('api/index.js', rep => {
  rep("  'POST /api/budgets/:year': req => `Atualizou o orçamento de ${req.params.year}`,",
      "  'POST /api/budgets/:year': req => `Atualizou o orçamento de ${req.params.year}`,\n  'PUT /api/budgets/:year/bp': req => `Atualizou o Business Plan de ${req.params.year} (vendas previstas R$ ${req.body && req.body.vendas_previstas}, meta de despesas ${req.body && req.body.meta_pct}% do BP)`,");
  rep("// Remove a categoria inteira — todos os centros de custo dela junto.", `// Business Plan do ano: vendas previstas (digitadas à mão) e a meta de despesas em % do BP (padrão 8%).
app.get('/api/budgets/:year/bp', requireAuth, requireViewAny(['orcamento','orcadoreal']), h(async (req, res) => {
  const year = Number(req.params.year);
  const r = (await query('SELECT vendas_previstas, meta_pct, observacao, updated_at FROM erp_budget_bp WHERE year = $1', [year]))[0];
  res.json(r
    ? { year, vendas_previstas: Number(r.vendas_previstas), meta_pct: Number(r.meta_pct), observacao: r.observacao, updated_at: r.updated_at }
    : { year, vendas_previstas: null, meta_pct: 8, observacao: null, updated_at: null });
}));
app.put('/api/budgets/:year/bp', requireAuth, requireEdit('orcamento'), h(async (req, res) => {
  const year = Number(req.params.year);
  if (!year || year < 2000 || year > 2100) return res.status(400).json({ error: 'Ano inválido.' });
  const vendas = Number(req.body.vendas_previstas), meta = Number(req.body.meta_pct);
  if (!isFinite(vendas) || vendas < 0) return res.status(400).json({ error: 'Informe as vendas previstas do BP (valor maior ou igual a zero).' });
  if (!isFinite(meta) || meta < 0 || meta > 100) return res.status(400).json({ error: 'A meta de despesas deve ficar entre 0% e 100% do BP.' });
  const obs = sanitize(req.body.observacao) || null;
  await query(\`INSERT INTO erp_budget_bp (year, vendas_previstas, meta_pct, observacao, updated_by, updated_at) VALUES ($1,$2,$3,$4,$5, now())
    ON CONFLICT (year) DO UPDATE SET vendas_previstas = excluded.vendas_previstas, meta_pct = excluded.meta_pct, observacao = excluded.observacao,
      updated_by = excluded.updated_by, updated_at = now()\`, [year, vendas, meta, obs, req.user.id]);
  res.json({ ok: true });
}));

// Remove a categoria inteira — todos os centros de custo dela junto.`);
});

editar('public/app.js', rep => {
  // dados
  rep("  // Fonte da verdade da tela: st[tipo]", `  // Business Plan do ano: vendas previstas (digitadas à mão) e a meta de despesas em % do BP. O realizado do ano (se o
  // usuário puder ler) entra como linha de apoio no cartão.
  let bp = { vendas_previstas: null, meta_pct: 8, observacao: null, updated_at: null };
  try { bp = await api('/api/budgets/' + year + '/bp'); } catch (e) { /* sem acesso: segue sem o BP */ }
  let realAno = null;
  try {
    if (year <= new Date().getFullYear()) {
      const acAno = await api('/api/reports/actuals/' + year);
      realAno = (acAno.despesas || []).reduce((q, a) => q + (Number(a.total) || 0), 0);
    }
  } catch (e) { /* sem permissão para o realizado */ }

  // Fonte da verdade da tela: st[tipo]`);
  // marcação
  rep('    <div class="orc-kpis" id="orc-kpis"></div>', '    <div class="orc-bp" id="orc-bp"></div>\n    <div class="orc-kpis" id="orc-kpis"></div>');
  // cálculo
  rep("    const kpi = (cls, rot, valor, det) =>", `    // ---- Business Plan: vendas previstas e despesas orçadas como % do BP (meta da empresa: no máximo 8%) ----
    const meta = Number(bp.meta_pct) || 0, vendas = Number(bp.vendas_previstas) || 0;
    const pctBP = vendas > 0 ? tD / vendas * 100 : null;
    const teto = vendas > 0 ? vendas * meta / 100 : null;
    const estadoBP = pctBP == null ? '' : pctBP <= meta ? 'ok' : pctBP <= meta * 1.1 ? 'warn' : 'late';
    const rotBP = { ok: 'dentro da meta', warn: 'até 10% acima da meta', late: 'acima da meta', '': 'BP não informado' }[estadoBP];
    const pct2 = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + '%';
    const preench = pctBP == null || !meta ? 0 : Math.min(150, pctBP / meta * 100) / 150 * 100;   // a escala vai a 150% da meta; a marca da meta fica em 2/3
    const folga = teto == null ? null : teto - tD;
    c.querySelector('#orc-bp').innerHTML = \`
      <article class="orc-bpc">
        <div class="orc-bp-top"><span class="orc-kpi-rot">Vendas previstas no Business Plan · \${year}</span>
          <button class="btn sm" data-bp-edit type="button">\${vendas ? 'Editar BP' : 'Informar BP'}</button></div>
        <div class="orc-bp-val">\${vendas ? brl(vendas) : '<span class="orc-bp-vazio">Não informado</span>'}</div>
        <div class="orc-kpi-det">\${vendas
          ? \`Meta: despesas de até <b>\${pct1(meta)}</b> do BP = <b>\${brl(teto)}</b>\`
          : 'Informe as vendas previstas do BP para medir as despesas contra a meta.'}\${bp.updated_at ? \` · atualizado em \${brDate(String(bp.updated_at).slice(0, 10))}\` : ''}\${bp.observacao ? \`<br>\${esc(bp.observacao)}\` : ''}</div>
      </article>
      <article class="orc-bpc orc-bp-pct \${estadoBP}">
        <div class="orc-bp-top"><span class="orc-kpi-rot">Despesas orçadas sobre o BP</span><span class="orc-st \${estadoBP}">\${rotBP}</span></div>
        <div class="orc-bp-val">\${pctBP == null ? '—' : pct2(pctBP)}<small>meta: até \${pct1(meta)}</small></div>
        <div class="orc-m" aria-hidden="true"><i style="width:\${preench.toFixed(1)}%"></i><u style="left:66.67%" title="Meta"></u></div>
        <div class="orc-kpi-det">\${pctBP == null ? 'Sem BP informado, não há como calcular o percentual.'
          : \`Orçado \${brl(tD)} de um teto de \${brl(teto)} · <b class="\${folga >= 0 ? 'orc-bom' : 'orc-ruim'}">\${folga >= 0 ? 'folga de ' : 'excesso de '}\${brl(Math.abs(folga))}</b> (\${pct2(Math.abs(pctBP - meta))} p.p.)\`}\${realAno != null && vendas ? \`<br>Realizado no ano: \${brl(realAno)} = <b>\${pct2(realAno / vendas * 100)}</b> do BP\` : ''}</div>
      </article>\`;

    const kpi = (cls, rot, valor, det) =>`);
  // modal + clique (delegado, pois os cartões são redesenhados a cada recalc)
  rep("  // ---------- navegação ----------\n  $('#o-year')", `  // ---------- Business Plan ----------
  const bpModal = () => openModal(\`Business Plan \${year}\`, \`
    \${fld('bp-vendas', 'Vendas previstas no BP (R$) *', 'number', bp.vendas_previstas == null ? '' : bp.vendas_previstas, 'step="0.01" min="0"')}
    \${fld('bp-meta', 'Meta: despesas de no máximo (% do BP)', 'number', bp.meta_pct == null ? 8 : bp.meta_pct, 'step="0.1" min="0" max="100"')}
    \${fld('bp-obs', 'Observação / fonte (opcional)', 'text', bp.observacao || '', 'maxlength="200" placeholder="Ex.: BP aprovado em dez/2025, revisão 2"')}
    <p class="hint">O percentual compara o <strong>total de despesas orçadas</strong> do ano com as vendas previstas do BP. A meta padrão da empresa é de no máximo 8%.</p>\`,
    [{ label: 'Cancelar', onClick: closeModal },
     { label: 'Salvar', cls: 'primary', onClick: async () => {
        const v = $('#bp-vendas').value;
        if (v === '' || !isFinite(Number(v)) || Number(v) < 0) return modalError('Informe as vendas previstas do BP.');
        const body = { vendas_previstas: Number(v), meta_pct: Number($('#bp-meta').value), observacao: $('#bp-obs').value };
        try {
          await api('/api/budgets/' + year + '/bp', { method: 'PUT', body });
          bp = await api('/api/budgets/' + year + '/bp');
          closeModal(); toast(\`Business Plan \${year} salvo.\`); recalc();
        } catch (e) { modalError(e.message); }
     }}]);
  c.addEventListener('click', e => { const b = e.target.closest('[data-bp-edit]'); if (b && !b.disabled) bpModal(); });

  // ---------- navegação ----------
  $('#o-year')`);
  rep("'[data-delline]', '[data-addcatcc]', '[data-delcc]', '#btn-save'", "'[data-delline]', '[data-addcatcc]', '[data-delcc]', '[data-bp-edit]', '#btn-save'");
});
console.log('ok');

// Correcao: renderOrcamento() redesenhava a tela a cada recarga, mas os ouvintes de eventos colocados em #content
// (digitar, colar, teclas, clique do BP) acumulavam, e os antigos recalculavam com o estado velho. Passam a ser
// cancelados (AbortController) no inicio de cada renderizacao.
editar('public/app.js', rep => {
  rep("  const year = Number(sessionStorage.getItem('orc-year')) || new Date().getFullYear();\n  const rows = await api('/api/budgets/' + year);\n  const c = $('#content');\n",
      "  const year = Number(sessionStorage.getItem('orc-year')) || new Date().getFullYear();\n  const rows = await api('/api/budgets/' + year);\n  const c = $('#content');\n  if (window.__orcAb) window.__orcAb.abort();\n  const ab = window.__orcAb = new AbortController();\n  const ouvir = (tipo, fn) => c.addEventListener(tipo, fn, { signal: ab.signal });\n");
});
{
  let s = fs.readFileSync('public/app.js', 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  const ini = s.indexOf('async function renderOrcamento() {');
  const fim = s.indexOf('// ============================================================\n// ORÇADO x REALIZADO\n', ini);
  const corpo = s.slice(ini, fim).replace(/\bc\.addEventListener\('/g, "ouvir('");
  s = s.slice(0, ini) + corpo + s.slice(fim);
  if (crlf) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync('public/app.js', s);
  console.log('ouvintes:', (corpo.match(/ouvir\('/g) || []).length);
}
