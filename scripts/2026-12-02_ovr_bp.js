// Proposito: levar o Business Plan (BP) para a tela Orçado x Realizado (visual Novo): dois cartoes no topo com as
//   vendas previstas no BP do ano e as despesas sobre o BP (orcado, realizado ate agora e projecao) contra a meta
//   (padrao 8%). Le /api/budgets/:ano/bp (criado em scripts/2026-12-02_orcamento_bp.js).
// Entradas: public/tema-orcado.js e public/tema-orcamento.css. Saidas: os dois arquivos alterados no lugar.
// Como executar: node scripts/2026-12-02_ovr_bp.js
const fs = require('fs');
function editar(p, fn) {
  let s = fs.readFileSync(p, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  const rep = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(p + ' trecho (' + n + '): ' + a.slice(0, 80)); s = s.replace(a, () => b); };
  fn(rep, () => s, v => { s = v; });
  if (crlf) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(p, s);
}

editar('public/tema-orcado.js', rep => {
  rep('      <p class="nd-ovr-rotulo">Despesas — ${periodo} de ${O.year}</p>\n',
      '      <p class="nd-ovr-rotulo">Despesas — ${periodo} de ${O.year}</p>\n      <div class="orc-bp nd-ovr-bp" id="ovr-bp" hidden></div>\n');
  rep('    orig.parentNode.insertBefore(sec, orig);\n', '    orig.parentNode.insertBefore(sec, orig);\n    bpOvr(O, sec, tReal, orcAno);\n');
  rep('  function mensal(O, a, sec) {', `  // Business Plan: vendas previstas do ano (digitadas no Orçamento Anual) e as despesas como % do BP, contra a meta
  // (padrão 8%). Mostra o orçado do ano, o realizado até agora e a projeção do ano pelo ritmo atual.
  async function bpOvr(O, sec, tReal, orcAno) {
    const alvo = $('#ovr-bp', sec); if (!alvo || typeof api !== 'function') return;
    let bp; try { bp = await api('/api/budgets/' + O.year + '/bp'); } catch (e) { return; }
    if (!document.body.contains(alvo)) return;   // a tela já foi redesenhada enquanto o BP carregava
    const vendas = Number(bp.vendas_previstas) || 0, meta = Number(bp.meta_pct) || 0;
    const hoje = new Date(), cur = hoje.getFullYear();
    const mesesDec = O.year < cur ? 12 : O.year === cur ? hoje.getMonth() + 1 : 0;
    const proj = mesesDec === 12 ? tReal : mesesDec > 0 ? tReal / mesesDec * 12 : null;
    const pct2 = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + '%';
    const irOrcamento = () => { try { sessionStorage.setItem('orc-year', String(O.year)); } catch (e) { /* segue */ } location.hash = 'orcamento'; };
    const teto = vendas ? vendas * meta / 100 : null;
    const pOrc = vendas ? orcAno / vendas * 100 : null, pReal = vendas ? tReal / vendas * 100 : null, pProj = vendas && proj != null ? proj / vendas * 100 : null;
    const ref = pProj != null ? pProj : pReal;   // o status olha o ano inteiro (projeção) quando ele ainda está em curso
    const estado = ref == null ? '' : ref <= meta ? 'ok' : ref <= meta * 1.1 ? 'warn' : 'late';
    const rot = { ok: 'dentro da meta', warn: 'até 10% acima da meta', late: 'acima da meta', '': 'BP não informado' }[estado];
    const periodo = O.scope === 'ytd' ? 'Jan–' + MESES[O.maxM - 1] : 'ano completo';
    const escala = 150, fill = pReal == null || !meta ? 0 : Math.min(escala, pReal / meta * 100) / escala * 100;
    const fillProj = pProj == null || pReal == null || !meta ? 0 : Math.max(0, Math.min(escala, pProj / meta * 100) / escala * 100 - fill);
    const disp = teto == null ? null : teto - tReal;
    alvo.hidden = false;
    alvo.innerHTML = \`
      <article class="orc-bpc">
        <div class="orc-bp-top"><span class="orc-kpi-rot">Vendas previstas no Business Plan · \${O.year}</span>
          <button class="btn sm" data-ovr-bp type="button">\${vendas ? 'Editar no Orçamento' : 'Informar BP'}</button></div>
        <div class="orc-bp-val">\${vendas ? brl(vendas) : '<span class="orc-bp-vazio">Não informado</span>'}</div>
        <div class="orc-kpi-det">\${vendas ? \`Meta: despesas de até <b>\${pct2(meta)}</b> do BP = <b>\${brl(teto)}</b>\` : 'Informe as vendas previstas do BP (em Orçamento Anual) para medir as despesas contra a meta.'}\${bp.observacao ? \`<br>\${E(bp.observacao)}\` : ''}</div>
      </article>
      <article class="orc-bpc orc-bp-pct \${estado}">
        <div class="orc-bp-top"><span class="orc-kpi-rot">Despesas realizadas sobre o BP · \${periodo}</span><span class="orc-st \${estado}">\${rot}</span></div>
        <div class="orc-bp-val">\${pReal == null ? '—' : pct2(pReal)}<small>meta: até \${pct2(meta)}</small></div>
        <div class="orc-m" aria-hidden="true"><i style="width:\${fill.toFixed(1)}%"></i>\${fillProj ? \`<em style="left:\${fill.toFixed(1)}%;width:\${fillProj.toFixed(1)}%"></em>\` : ''}<u style="left:66.67%" title="Meta"></u></div>
        <div class="orc-kpi-det">\${pReal == null ? 'Sem BP informado, não há como calcular o percentual.'
          : \`Realizado \${brl(tReal)} · <b class="\${disp >= 0 ? 'orc-bom' : 'orc-ruim'}">\${disp >= 0 ? 'ainda cabem ' : 'acima do teto em '}\${brl(Math.abs(disp))}</b> até o teto da meta<br>Orçado do ano: <b>\${pct2(pOrc)}</b> do BP\${pProj != null && mesesDec < 12 ? \` · Projeção do ano pelo ritmo atual: <b class="\${pProj <= meta ? 'orc-bom' : 'orc-ruim'}">\${pct2(pProj)}</b> (\${brl(proj)})\` : ''}\`}</div>
      </article>\`;
    $$('[data-ovr-bp]', alvo).forEach(b => clique(b, irOrcamento));
  }

  function mensal(O, a, sec) {`);
});

editar('public/tema-orcamento.css', rep => {
  rep('@media (max-width: 900px) { .orc-bp { grid-template-columns: 1fr; } }', '.orc-m em { position: absolute; top: 0; height: 100%; border-radius: 0 999px 999px 0; background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--ac) 55%, transparent) 0 5px, transparent 5px 9px); }\n@media (max-width: 900px) { .orc-bp { grid-template-columns: 1fr; } }');
});
console.log('ok');
