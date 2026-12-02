// Proposito: levar o Business Plan (BP) e a meta de despesas (padrao 8% do BP) para os Relatorios Gerenciais (visual Novo):
//   dois cartoes logo abaixo dos KPIs (vendas previstas no BP; custos e despesas sobre o BP vs meta, com orcado,
//   folga ate o teto e projecao do ano) e um ponto de atencao quando a meta e superada. Le /api/budgets/:ano/bp.
// Entradas: public/tema-relatorios.js. Saidas: o arquivo alterado no lugar (preserva CRLF/LF).
// Como executar (na raiz do projeto): node scripts/2026-12-02_relatorio_bp.js
const fs = require('fs');
const p = 'public/tema-relatorios.js';
let s = fs.readFileSync(p, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const rep = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error('trecho (' + n + '): ' + a.slice(0, 80)); s = s.replace(a, () => b); };

rep("  function posicaoEInsights(m, K, d) {", `  // Business Plan: vendas previstas do ano (digitadas no Orçamento Anual) e as despesas como % do BP contra a meta
  // (padrão 8%). Usa o total de custos e despesas do próprio relatório (mesmo período/regime dos KPIs).
  function bpDados(K, d) {
    const bp = S.bp; if (!bp) return null;
    const vendas = Number(bp.vendas_previstas) || 0, meta = Number(bp.meta_pct) || 0, cur = new Date().getFullYear();
    const proj = d.ano === cur && K.meses < 12 && K.meses > 0 ? K.despesa / K.meses * 12 : null;
    const pReal = vendas ? K.despesa / vendas * 100 : null, pProj = vendas && proj != null ? proj / vendas * 100 : null, pOrc = vendas && K.despesaO > 0 ? K.despesaO / vendas * 100 : null;
    const ref = pProj != null ? pProj : pReal;
    const estado = ref == null ? '' : ref <= meta ? 'ok' : ref <= meta * 1.1 ? 'warn' : 'late';
    return { bp, vendas, meta, proj, pReal, pProj, pOrc, estado, teto: vendas ? vendas * meta / 100 : null };
  }
  function bpCards(K, d) {
    const B = bpDados(K, d); if (!B) return '';
    const p2 = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + '%';
    const rot = { ok: 'dentro da meta', warn: 'até 10% acima da meta', late: 'acima da meta', '': 'BP não informado' }[B.estado];
    const escala = 150, fill = B.pReal == null || !B.meta ? 0 : Math.min(escala, B.pReal / B.meta * 100) / escala * 100;
    const fillProj = B.pProj == null || B.pReal == null || !B.meta ? 0 : Math.max(0, Math.min(escala, B.pProj / B.meta * 100) / escala * 100 - fill);
    const disp = B.teto == null ? null : B.teto - K.despesa;
    const periodo = K.meses < 12 ? 'Jan–' + MES[K.meses - 1] : 'ano completo';
    return \`<div class="orc-bp nd-rel-bp">
      <article class="orc-bpc">
        <div class="orc-bp-top"><span class="orc-kpi-rot">Vendas previstas no Business Plan · \${d.ano}</span>
          <button class="nd-rel-bt" data-rel-bp type="button">\${B.vendas ? 'Editar no Orçamento' : 'Informar BP'}</button></div>
        <div class="orc-bp-val">\${B.vendas ? brlFull(B.vendas) : '<span class="orc-bp-vazio">Não informado</span>'}</div>
        <div class="orc-kpi-det">\${B.vendas ? \`Meta: despesas de até <b>\${p2(B.meta)}</b> do BP = <b>\${brlFull(B.teto)}</b>\` : 'Informe as vendas previstas do BP (em Orçamento Anual) para medir as despesas contra a meta.'}\${B.bp.observacao ? \`<br>\${E(B.bp.observacao)}\` : ''}</div>
      </article>
      <article class="orc-bpc orc-bp-pct \${B.estado}">
        <div class="orc-bp-top"><span class="orc-kpi-rot">Custos e despesas sobre o BP · \${periodo}</span><span class="orc-st \${B.estado}">\${rot}</span></div>
        <div class="orc-bp-val">\${B.pReal == null ? '—' : p2(B.pReal)}<small>meta: até \${p2(B.meta)}</small></div>
        <div class="orc-m" aria-hidden="true"><i style="width:\${fill.toFixed(1)}%"></i>\${fillProj ? \`<em style="left:\${fill.toFixed(1)}%;width:\${fillProj.toFixed(1)}%"></em>\` : ''}<u style="left:66.67%" title="Meta"></u></div>
        <div class="orc-kpi-det">\${B.pReal == null ? 'Sem BP informado, não há como calcular o percentual.'
          : \`Realizado \${brlFull(K.despesa)} · <b class="\${disp >= 0 ? 'orc-bom' : 'orc-ruim'}">\${disp >= 0 ? 'ainda cabem ' : 'acima do teto em '}\${brlFull(Math.abs(disp))}</b>\${disp >= 0 ? ' até o teto da meta' : ' (teto da meta)'}\${B.pOrc != null ? \`<br>Orçado do período: <b>\${p2(B.pOrc)}</b> do BP\` : ''}\${B.pProj != null ? \` · Projeção do ano pelo ritmo atual: <b class="\${B.pProj <= B.meta ? 'orc-bom' : 'orc-ruim'}">\${p2(B.pProj)}</b> (\${brlFull(B.proj)})\` : ''}\`}</div>
      </article></div>\`;
  }

  function posicaoEInsights(m, K, d) {`);

rep("    if (K.pesoPessoal != null && K.pesoPessoal >= 60) ins.push(",
`    const B = bpDados(K, d);
    if (B && B.estado === 'late') ins.push(['late', 'Despesas acima da meta do BP', \`\${(B.pProj != null ? B.pProj : B.pReal).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do BP\${B.pProj != null ? ' (projeção do ano)' : ''}, meta de até \${B.meta.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%.\`]);
    else if (B && B.estado === 'warn') ins.push(['warn', 'Despesas perto do limite da meta do BP', \`\${(B.pProj != null ? B.pProj : B.pReal).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do BP, meta de até \${B.meta.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%.\`]);
    if (K.pesoPessoal != null && K.pesoPessoal >= 60) ins.push(`);

rep("      ${kpis(K, d)}\n      ${posicaoEInsights(m, K, d)}", "      ${kpis(K, d)}\n      ${bpCards(K, d)}\n      ${posicaoEInsights(m, K, d)}");

rep("    const x = $('#nd-rel-xls', root); if (x) x.onclick = () => exportarExcel(m, d, ate);",
"    const x = $('#nd-rel-xls', root); if (x) x.onclick = () => exportarExcel(m, d, ate);\n    $$('[data-rel-bp]', root).forEach(b => { b.onclick = () => { gravaSS('orc-year', String(S.ano)); location.hash = 'orcamento'; }; });");

rep("    root.classList.remove('nd-rel-atualiza');\n    S.dados = d;",
"    root.classList.remove('nd-rel-atualiza');\n    S.bp = null;\n    try { const bp = await api(`/api/budgets/${S.ano}/bp`); if (meu === S.token) S.bp = bp; } catch (e) { /* sem acesso ao orçamento: segue sem o BP */ }\n    if (meu !== S.token || !$('.nd-rel')) return;\n    S.dados = d;");

fs.writeFileSync(p, crlf ? s.replace(/\n/g, '\r\n') : s);
console.log('ok');
