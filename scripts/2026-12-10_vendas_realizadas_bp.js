// Propósito: permitir informar à mão as VENDAS REALIZADAS do ano (até o momento) em Orçado x Realizado e usar esse valor, no lugar das vendas
//            previstas do BP, no quadro "Despesas realizadas sobre as vendas" (e mostrar o resultado vendas - despesas).
// Entradas: api/index.js, public/tema-orcado.js. Saídas: os mesmos arquivos alterados (+ a migração supabase/migrations/2026-12-10-vendas-realizadas.sql, criada à parte).
// Execução: node scripts/2026-12-10_vendas_realizadas_bp.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) {
  let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s);
}
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 60)); return s.replace(a, () => b); };

// ---------------- API ----------------
edita('api/index.js', s => {
  s = troca(s, String.raw`  const r = (await query('SELECT vendas_previstas, meta_pct, observacao, updated_at FROM erp_budget_bp WHERE year = $1', [year]))[0];
  res.json(r
    ? { year, vendas_previstas: Number(r.vendas_previstas), meta_pct: Number(r.meta_pct), observacao: r.observacao, updated_at: r.updated_at }
    : { year, vendas_previstas: null, meta_pct: 8, observacao: null, updated_at: null });`,
  String.raw`  let r;
  try { r = (await query('SELECT vendas_previstas, meta_pct, observacao, updated_at, vendas_realizadas, vendas_realizadas_ate FROM erp_budget_bp WHERE year = $1', [year]))[0]; }
  catch (e) { // banco ainda sem a migração das vendas realizadas: segue só com o BP
    if (!(e.code === '42703' || /vendas_realizadas/.test(String(e.message || '')))) throw e;
    r = (await query('SELECT vendas_previstas, meta_pct, observacao, updated_at FROM erp_budget_bp WHERE year = $1', [year]))[0];
  }
  res.json(r
    ? { year, vendas_previstas: Number(r.vendas_previstas), meta_pct: Number(r.meta_pct), observacao: r.observacao, updated_at: r.updated_at,
        vendas_realizadas: r.vendas_realizadas == null ? null : Number(r.vendas_realizadas), vendas_realizadas_ate: r.vendas_realizadas_ate ? String(r.vendas_realizadas_ate).slice(0, 10) : null }
    : { year, vendas_previstas: null, meta_pct: 8, observacao: null, updated_at: null, vendas_realizadas: null, vendas_realizadas_ate: null });`);
  s = troca(s, `// Detalhamento de uma linha do orçamento em sub-categorias`, String.raw`// Vendas realizadas do ano até o momento (digitadas à mão enquanto não há integração com o sistema de vendas). valor vazio/null limpa.
app.put('/api/budgets/:year/bp/vendas-realizadas', requireAuth, requireEdit('orcamento'), h(async (req, res) => {
  const year = Number(req.params.year);
  if (!year || year < 2000 || year > 2100) return res.status(400).json({ error: 'Ano inválido.' });
  const bruto = req.body.valor, valor = (bruto === null || bruto === undefined || bruto === '') ? null : Number(bruto);
  if (valor !== null && (!isFinite(valor) || valor < 0)) return res.status(400).json({ error: 'Informe as vendas realizadas (valor maior ou igual a zero).' });
  const ate = valor === null ? null : (/^\d{4}-\d{2}-\d{2}$/.test(String(req.body.ate || '')) ? req.body.ate : new Date().toISOString().slice(0, 10));
  try {
    await query(String.raw${'`'}INSERT INTO erp_budget_bp (year, vendas_realizadas, vendas_realizadas_ate, updated_by, updated_at) VALUES ($1,$2,$3,$4, now())
      ON CONFLICT (year) DO UPDATE SET vendas_realizadas = excluded.vendas_realizadas, vendas_realizadas_ate = excluded.vendas_realizadas_ate,
        updated_by = excluded.updated_by, updated_at = now()${'`'}, [year, valor, ate, req.user.id]);
  } catch (e) {
    if (e.code === '42703' || /vendas_realizadas/.test(String(e.message || ''))) return res.status(409).json({ error: 'O banco ainda não tem as colunas de vendas realizadas. Rode a migração supabase/migrations/2026-12-10-vendas-realizadas.sql.' });
    throw e;
  }
  res.json({ ok: true });
}));

// Detalhamento de uma linha do orçamento em sub-categorias`);
  s = troca(s, `  'PUT /api/budgets/:year/bp': req =>`, `  'PUT /api/budgets/:year/bp/vendas-realizadas': req => ${'`'}Atualizou as vendas realizadas de ${'${req.params.year}'} (R$ ${'${req.body && req.body.valor}'})${'`'},\n  'PUT /api/budgets/:year/bp': req =>`);
  return s;
});

// ---------------- Front (Orçado x Realizado, tema Novo) ----------------
edita('public/tema-orcado.js', s => {
  const ini = s.indexOf("    const vendas = Number(bp.vendas_previstas) || 0, meta = Number(bp.meta_pct) || 0;\n    const hoje");
  const marca = "    $$('[data-ovr-bp]', alvo).forEach(b => clique(b, irOrcamento));";
  const fim = s.indexOf(marca);
  if (ini < 0 || fim < 0) throw new Error('bloco do BP não encontrado');
  const novo = String.raw`    const prev = Number(bp.vendas_previstas) || 0, meta = Number(bp.meta_pct) || 0;
    const real = bp.vendas_realizadas == null ? null : Number(bp.vendas_realizadas), temReal = real != null && isFinite(real) && real > 0;
    const vendas = temReal ? real : prev;   // base do percentual: o realizado, quando informado; senão a previsão do BP
    const hoje = new Date(), cur = hoje.getFullYear();
    const mesesDec = O.year < cur ? 12 : O.year === cur ? hoje.getMonth() + 1 : 0;
    const proj = temReal ? null : mesesDec === 12 ? tReal : mesesDec > 0 ? tReal / mesesDec * 12 : null;   // com vendas realizadas (acumulado) não se projeta
    const pct2 = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + '%';
    const irOrcamento = () => { try { sessionStorage.setItem('orc-year', String(O.year)); } catch (e) { /* segue */ } location.hash = 'orcamento'; };
    const teto = vendas ? vendas * meta / 100 : null;
    const pOrc = prev ? orcAno / prev * 100 : null, pReal = vendas ? tReal / vendas * 100 : null, pProj = vendas && proj != null ? proj / vendas * 100 : null;
    const ref = pProj != null ? pProj : pReal;   // o status olha o ano inteiro (projeção) quando ele ainda está em curso
    const estado = ref == null ? '' : ref <= meta ? 'ok' : ref <= meta * 1.1 ? 'warn' : 'late';
    const rot = { ok: 'dentro da meta', warn: 'até 10% acima da meta', late: 'acima da meta', '': 'vendas não informadas' }[estado];
    const periodo = O.scope === 'ytd' ? 'Jan–' + MESES[O.maxM - 1] : 'ano completo';
    const brData = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; };
    const escala = 150, fill = pReal == null || !meta ? 0 : Math.min(escala, pReal / meta * 100) / escala * 100;
    const fillProj = pProj == null || pReal == null || !meta ? 0 : Math.max(0, Math.min(escala, pProj / meta * 100) / escala * 100 - fill);
    const disp = teto == null ? null : teto - tReal;
    const resultado = temReal ? real - tReal : null, margem = temReal ? resultado / real * 100 : null;
    alvo.hidden = false;
    alvo.innerHTML = ${'`'}
      <article class="orc-bpc">
        <div class="orc-bp-top"><span class="orc-kpi-rot">${'${temReal ? '}'Vendas realizadas · até ' + (brData(bp.vendas_realizadas_ate) || 'hoje') : 'Vendas previstas no Business Plan · ' + O.year}</span>
          <span><button class="btn sm primary" data-ovr-vend type="button">${'${temReal ? '}'Atualizar vendas' : 'Informar vendas realizadas'}</button> <button class="btn sm" data-ovr-bp type="button" title="Abre o Orçamento Anual para editar o BP">Editar BP</button></span></div>
        <div class="orc-bp-val">${'${vendas ? brl(vendas) : '}'<span class="orc-bp-vazio">Não informado</span>'}</div>
        <div class="orc-kpi-det">${'${temReal ? '}${'`'}Resultado (vendas − despesas): <b class="${'${resultado >= 0 ? '}'orc-bom' : 'orc-ruim'}">${'${brl(resultado)}'}</b> · ${'${pct2(margem)}'} das vendas${'${prev ? '}${'`'}<br>Previsto no BP (ano): <b>${'${brl(prev)}'}</b> · ${'${pct2(real / prev * 100)}'} atingido${'`'} : ''}<br>${'`'} : ''}${'${vendas ? '}${'`'}Meta: despesas de até <b>${'${pct2(meta)}'}</b> das vendas ${'${temReal ? '}'realizadas' : 'previstas'} = <b>${'${brl(teto)}'}</b>${'`'} : 'Informe as vendas realizadas (ou o BP em Orçamento Anual) para medir as despesas contra a meta.'}${'${bp.observacao ? '}${'`'}<br>${'${E(bp.observacao)}'}${'`'} : ''}</div>
      </article>
      <article class="orc-bpc orc-bp-pct ${'${estado}'}">
        <div class="orc-bp-top"><span class="orc-kpi-rot">Despesas realizadas sobre ${'${temReal ? '}'as vendas realizadas' : 'o BP'} · ${'${periodo}'}</span><span class="orc-st ${'${estado}'}">${'${rot}'}</span></div>
        <div class="orc-bp-val">${'${pReal == null ? '}'—' : pct2(pReal)}<small>meta: até ${'${pct2(meta)}'}</small></div>
        <div class="orc-m" aria-hidden="true"><i style="width:${'${fill.toFixed(1)}'}%"></i>${'${fillProj ? '}${'`'}<em style="left:${'${fill.toFixed(1)}'}%;width:${'${fillProj.toFixed(1)}'}%"></em>${'`'} : ''}<u style="left:66.67%" title="Meta"></u></div>
        <div class="orc-kpi-det">${'${pReal == null ? '}'Sem vendas informadas, não há como calcular o percentual.'
          : ${'`'}Realizado ${'${brl(tReal)}'} · <b class="${'${disp >= 0 ? '}'orc-bom' : 'orc-ruim'}">${'${disp >= 0 ? '}'ainda cabem ' : 'acima do teto em '}${'${brl(Math.abs(disp))}'}</b> até o teto da meta${'${temReal ? '}'' : ${'`'}<br>Base: previsão do BP (informe as vendas realizadas para o cálculo real)${'`'}}${'${pOrc != null ? '}${'`'}<br>Orçado do ano: <b>${'${pct2(pOrc)}'}</b> do BP${'`'} : ''}${'${pProj != null && mesesDec < 12 ? '}${'`'} · Projeção do ano pelo ritmo atual: <b class="${'${pProj <= meta ? '}'orc-bom' : 'orc-ruim'}">${'${pct2(pProj)}'}</b> (${'${brl(proj)}'})${'`'} : ''}${'`'}}</div>
      </article>${'`'};
    $$('[data-ovr-vend]', alvo).forEach(b => clique(b, () => vendasModal(O, bp, sec, tReal, orcAno)));
`;
  s = s.slice(0, ini) + novo + s.slice(fim);
  // modal
  s = troca(s, "  function mensal(O, a, sec) {", String.raw`  // Vendas realizadas do ano até o momento (digitadas à mão). Valor vazio volta a usar a previsão do BP.
  function vendasModal(O, bp, sec, tReal, orcAno) {
    const d = new Date(), hojeISO = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    openModal('Vendas realizadas ' + O.year, ${'`'}
      ${'${fld('}'vr-valor', 'Vendas realizadas até o momento (R$)', 'number', bp.vendas_realizadas == null ? '' : bp.vendas_realizadas, 'step="0.01" min="0"')}
      ${'${fld('}'vr-ate', 'Posição em (data)', 'date', bp.vendas_realizadas_ate || hojeISO)}
      <p class="hint">Informe o <strong>acumulado de vendas do ano</strong> até a data. O percentual de despesas passa a usar este valor no lugar da previsão do BP, e o quadro mostra o resultado (vendas − despesas). Enquanto não houver integração, atualize aqui sempre que tiver o número novo. Salve vazio para voltar a usar a previsão do BP.</p>${'`'},
      [{ label: 'Cancelar', onClick: closeModal },
       { label: 'Salvar', cls: 'primary', onClick: async () => {
          const v = $('#vr-valor').value;
          if (v !== '' && (!isFinite(Number(v)) || Number(v) < 0)) return modalError('Informe um valor válido.');
          try {
            await api('/api/budgets/' + O.year + '/bp/vendas-realizadas', { method: 'PUT', body: { valor: v === '' ? null : Number(v), ate: $('#vr-ate').value } });
            closeModal(); toast(v === '' ? 'Voltou a usar a previsão do BP.' : 'Vendas realizadas salvas.');
            bpOvr(O, sec, tReal, orcAno);
          } catch (e) { modalError(e.message); }
       } }]);
  }

  function mensal(O, a, sec) {`);
  return s;
});
console.log('ok');
