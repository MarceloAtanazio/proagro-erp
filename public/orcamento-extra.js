/* ============================================================
   ORÇAMENTO ANUAL — análises extras dos relatórios (PDF e Excel): despesas × Business Plan, previsto × realizado, comparativo com o ano anterior.
   Funções puras (sem tela, sem banco), testáveis no Node: scripts/2026-12-16_testa_orcamento_extra.js.
   Entrada de orcamentoExtra(opts):
     ano, linhas (erp_budgets do ano), bp ({ vendas_previstas, meta_pct, vendas_realizadas, vendas_realizadas_ate, vendas_meses:{valores[12]} } ou null),
     actuals ({ despesas:[{month,category,total}], receitas:[...] } ou null), prev ({ receita:{cat:valor}, despesa:{cat:valor}, ok } ou null), hoje (Date, opcional).
   As regras de situação são as mesmas da tela Orçado x Realizado (dentro do orçado / atenção ±10% / acima).
   ============================================================ */
(function () {
  const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const soma = a => a.reduce((s, v) => s + (Number(v) || 0), 0);
  const r2 = v => Math.round((Number(v) || 0) * 100) / 100;

  // Mesma regra da tela: despesa acima do orçado é ruim; receita abaixo é ruim; até 10% de desvio é "atenção".
  function situacao(l, tipo) {
    if (l.pct === null || l.pct === undefined) return 'Sem orçamento';
    const fav = tipo === 'receita' ? l.dif >= 0 : l.dif <= 0;
    if (fav) return 'Dentro do orçado';
    if (Math.abs(l.dif) / (l.orc || 1) <= 0.1) return 'Atenção (±10%)';
    return tipo === 'receita' ? 'Abaixo do orçado' : 'Acima do orçado';
  }

  // Meses já decorridos do ano analisado: ano passado = 12, ano corrente = mês atual, ano futuro = 0.
  function mesesDecorridos(ano, hoje) {
    const h = hoje || new Date(), a = h.getFullYear();
    return ano < a ? 12 : ano > a ? 0 : h.getMonth() + 1;
  }

  function orcamentoExtra(o) {
    const ano = o.ano, linhas = o.linhas || [], bp = o.bp || null, act = o.actuals || null, prev = o.prev && o.prev.ok ? o.prev : null;
    const nowM = mesesDecorridos(ano, o.hoje);
    const porTipo = (tipo) => {
      const cats = {};
      linhas.filter(l => l.type === tipo).forEach(l => { (cats[l.category] = cats[l.category] || Array(12).fill(0))[l.month - 1] += Number(l.amount) || 0; });
      return cats;
    };
    const orcD = porTipo('despesa'), orcR = porTipo('receita');
    const orcDMes = Array.from({ length: 12 }, (_, i) => soma(Object.values(orcD).map(m => m[i])));
    const orcDAno = soma(orcDMes);
    const out = { ano, nowM, bp: null, exec: null, anoAnterior: null, alertas: [] };

    // ---------------- Despesas orçadas × Business Plan ----------------
    const vendas = bp && Number(bp.vendas_previstas) > 0 ? Number(bp.vendas_previstas) : 0, meta = bp && Number(bp.meta_pct) > 0 ? Number(bp.meta_pct) : 0;
    if (vendas > 0) {
      const teto = vendas * meta / 100, pct = orcDAno / vendas * 100, folga = teto - orcDAno;
      const estado = pct <= meta ? 'ok' : pct <= meta * 1.1 ? 'warn' : 'late';
      let ac = 0;
      const mensal = MESES.map((mes, i) => {
        ac += orcDMes[i];
        const tetoMes = teto / 12, tetoAcum = teto / 12 * (i + 1);
        return { mes, despesa: orcDMes[i], acumulada: ac, tetoMes, tetoAcum, pctBP: orcDMes[i] / (vendas / 12) * 100, pctBPAcum: ac / (vendas / 12 * (i + 1)) * 100, difTetoAcum: ac - tetoAcum };
      });
      out.bp = {
        vendas, meta, teto, orcado: orcDAno, pct, folga, estado,
        rotulo: { ok: 'Dentro da meta', warn: 'Até 10% acima da meta', late: 'Acima da meta' }[estado],
        // corte linear necessário para caber na meta, vendas que o BP precisaria ter para a mesma despesa caber, e a meta proporcional de cada categoria
        cortePct: orcDAno > teto && orcDAno ? (orcDAno - teto) / orcDAno * 100 : 0,
        vendasNecessarias: meta ? orcDAno / (meta / 100) : null,
        cenarios: [-2, -1, 0, 1, 2].map(d => meta + d).filter(m => m > 0).map(m => { const t = vendas * m / 100; return { meta: m, teto: t, folga: t - orcDAno, pct: orcDAno / vendas * 100, vendasNecessarias: orcDAno / (m / 100), atual: m === meta }; }),
        porCategoria: Object.entries(orcD).map(([cat, m]) => { const t = soma(m), alvo = orcDAno ? t * Math.min(1, teto / orcDAno) : t; return { cat, orcado: t, pctBP: t / vendas * 100, pctTeto: teto ? t / teto * 100 : null, peso: orcDAno ? t / orcDAno * 100 : 0, alvo, reduzir: Math.max(0, t - alvo) }; }).sort((a, b) => b.orcado - a.orcado),
        mensal
      };
      if (estado === 'late') out.alertas.push(`Despesa orçada de ${r2(orcDAno).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} é ${pct.toFixed(1).replace('.', ',')}% do Business Plan, acima da meta de ${String(meta).replace('.', ',')}% (excesso de ${r2(-folga).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} sobre o teto).`);
      else if (estado === 'warn') out.alertas.push(`Despesa orçada está ${pct.toFixed(1).replace('.', ',')}% do Business Plan: até 10% acima da meta de ${String(meta).replace('.', ',')}%.`);
      const primeiroEstouro = mensal.find(m => m.difTetoAcum > 0.004);
      if (primeiroEstouro && estado === 'ok') out.alertas.push(`Embora o ano feche dentro da meta do BP, a despesa acumulada passa o teto proporcional já em ${primeiroEstouro.mes}.`);
    } else {
      out.alertas.push('Business Plan não informado para o ano: não foi possível comparar as despesas orçadas com a meta.');
    }

    // ---------------- Previsto × Realizado ----------------
    if (act && nowM > 0) {
      const realD = {}, realR = {};
      (act.despesas || []).filter(a => a.month <= nowM).forEach(a => { (realD[a.category] = realD[a.category] || Array(12).fill(0))[a.month - 1] += Number(a.total) || 0; });
      (act.receitas || []).filter(a => a.month <= nowM).forEach(a => { (realR[a.category] = realR[a.category] || Array(12).fill(0))[a.month - 1] += Number(a.total) || 0; });
      const cruza = (orc, real, tipo) => {
        const cats = new Set([...Object.keys(orc), ...Object.keys(real)]);
        return [...cats].map(cat => {
          const om = orc[cat] || Array(12).fill(0), rm = real[cat] || Array(12).fill(0);
          const orcYtd = soma(om.slice(0, nowM)), rl = soma(rm);
          const l = { cat, orcAno: soma(om), orc: orcYtd, real: rl, dif: rl - orcYtd, pct: orcYtd ? rl / orcYtd * 100 : null };
          return { ...l, situacao: situacao(l, tipo), pctAnoUsado: l.orcAno ? rl / l.orcAno * 100 : null };
        }).sort((a, b) => b.orc - a.orc || b.real - a.real);
      };
      const desp = cruza(orcD, realD, 'despesa'), rec = cruza(orcR, realR, 'receita');
      const tot = lista => { const orc = soma(lista.map(l => l.orc)), real = soma(lista.map(l => l.real)); return { orc, real, dif: real - orc, pct: orc ? real / orc * 100 : null, orcAno: soma(lista.map(l => l.orcAno)) }; };
      const tD = tot(desp), tR = tot(rec);
      let aO = 0, aR = 0;
      const mensal = MESES.slice(0, nowM).map((mes, i) => {
        const o = orcDMes[i], r = soma(Object.values(realD).map(m => m[i])), ro = soma(Object.values(orcR).map(m => m[i])), rr = soma(Object.values(realR).map(m => m[i]));
        aO += o; aR += r;
        return { mes, orc: o, real: r, dif: r - o, pct: o ? r / o * 100 : null, acumOrc: aO, acumReal: aR, receitaOrc: ro, receitaReal: rr };
      });
      const mediaMes = nowM ? tD.real / nowM : 0, fechamento = mediaMes * 12;
      const proj = { realYtd: tD.real, mediaMes, fechamento, orcAno: orcDAno, difProj: fechamento - orcDAno, pctProj: orcDAno ? fechamento / orcDAno * 100 : null, tetoBP: out.bp ? out.bp.teto : null, difTeto: out.bp ? fechamento - out.bp.teto : null };
      // Vendas realizadas (digitadas/importadas no BP): quanto a despesa realizada pesa sobre elas.
      let vendasReal = null;
      if (bp && Number(bp.vendas_realizadas) > 0) vendasReal = { valor: Number(bp.vendas_realizadas), ate: bp.vendas_realizadas_ate || null, pctDespesa: tD.real / Number(bp.vendas_realizadas) * 100, meta: meta || null };
      out.exec = {
        ate: nowM, despesas: desp, receitas: rec, totDespesa: tD, totReceita: tR, mensal, projecao: proj, vendasReal,
        semOrcamento: desp.filter(l => l.orc === 0 && l.real > 0), semRealizado: desp.filter(l => l.orc > 0 && l.real === 0),
        acima: desp.filter(l => l.situacao === 'Acima do orçado').sort((a, b) => b.dif - a.dif)
      };
      const e = out.exec;
      if (e.acima.length) out.alertas.push(`${e.acima.length} categoria(s) de despesa acima do orçado até ${MESES[nowM - 1]}: ${e.acima.slice(0, 5).map(l => l.cat).join(', ')}${e.acima.length > 5 ? '…' : ''}.`);
      if (e.semOrcamento.length) out.alertas.push(`${e.semOrcamento.length} categoria(s) com gasto e sem orçamento no ano: ${e.semOrcamento.slice(0, 5).map(l => l.cat).join(', ')}${e.semOrcamento.length > 5 ? '…' : ''}.`);
      if (proj.pctProj != null && proj.pctProj > 100) out.alertas.push(`No ritmo atual (média de ${r2(mediaMes).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/mês), a despesa fecharia o ano em ${proj.pctProj.toFixed(1).replace('.', ',')}% do orçado.`);
      if (vendasReal && meta && vendasReal.pctDespesa > meta) out.alertas.push(`A despesa realizada equivale a ${vendasReal.pctDespesa.toFixed(1).replace('.', ',')}% das vendas realizadas, acima da meta de ${String(meta).replace('.', ',')}% do BP.`);
    }

    // ---------------- Comparativo com o ano anterior (realizado) ----------------
    if (prev) {
      const mk = (orc, pv) => {
        const cats = new Set([...Object.keys(orc), ...Object.keys(pv)]);
        const lista = [...cats].map(cat => {
          const o = soma(orc[cat] || []), p = Number(pv[cat]) || 0;
          return { cat, orcado: o, anterior: p, dif: o - p, pct: p ? (o / p - 1) * 100 : null };
        }).sort((a, b) => b.orcado - a.orcado || b.anterior - a.anterior);
        const o = soma(lista.map(l => l.orcado)), p = soma(lista.map(l => l.anterior));
        return { lista, orcado: o, anterior: p, dif: o - p, pct: p ? (o / p - 1) * 100 : null };
      };
      out.anoAnterior = { ano: ano - 1, despesas: mk(orcD, prev.despesa || {}), receitas: mk(orcR, prev.receita || {}) };
      const big = out.anoAnterior.despesas.lista.filter(l => l.anterior > 0 && l.pct != null).sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif))[0];
      if (big && Math.abs(big.pct) >= 10) out.alertas.push(`Maior variação em dinheiro contra o realizado de ${ano - 1}: ${big.cat} (${big.pct >= 0 ? '+' : ''}${big.pct.toFixed(1).replace('.', ',')}%).`);
    }
    return out;
  }

  const api = { orcamentoExtra, situacao, mesesDecorridos };
  if (typeof window !== 'undefined') { window.orcamentoExtra = orcamentoExtra; window.orcamentoExtraSituacao = situacao; }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
