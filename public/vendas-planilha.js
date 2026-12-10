/* Orçado x Realizado > "Atualizar vendas" > importar a planilha gestao_propostas.xlsx.
   Regra (definida pelo Marcelo em 10/12/2026): conta como venda do ano A a proposta com Safra "A/A" ou "A/(A+1)" e Situação Aprovada ou Suscrito,
   pelo "Prêmio total (R$)" (prêmio emitido). Canceladas, Rejeitadas e as demais ficam fora; "Endossada" fica fora até o Marcelo decidir
   (basta incluí-la em SITUACOES_VALEM). O mês de cada venda é o da data de emissão (coluna fechaCaratula; se faltar, Vigencia inicio).
   vendasPlanilhaLer é pura (recebe as linhas já lidas pelo SheetJS) e é testada em Node: scripts/2026-12-10_verifica_vendas_planilha.js. */
(function () {
  'use strict';
  const SITUACOES_VALEM = ['aprovada', 'suscrito'];
  const SEM = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '');
  const r2 = v => Math.round(v * 100) / 100;
  const numero = v => {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    const s = String(v == null ? '' : v).trim(); if (!s) return 0;
    const t = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
    const n = Number(t.replace(/[^\d.\-]/g, '')); return isFinite(n) ? n : 0;
  };
  // "dd/mm/aaaa" (ou objeto Date) -> { a, m, d }
  const data = v => {
    if (v instanceof Date && !isNaN(v)) return { a: v.getFullYear(), m: v.getMonth() + 1, d: v.getDate() };
    const m = String(v == null ? '' : v).match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? { a: Number(m[3]), m: Number(m[2]), d: Number(m[1]) } : null;
  };
  const CAMPOS = { safra: 'safra', situacao: 'situacao', premio: 'premiototal(r$)', emissao: 'fechacaratula', vigencia: 'vigenciainicio', id: 'idproposta' };

  /* linhas: array de objetos { cabeçalho: valor } (sheet_to_json). ano: ano do orçamento. */
  function vendasPlanilhaLer(linhas, ano) {
    const out = { ok: false, erro: '', ano, qtd: 0, total: 0, valores: Array(12).fill(0), qtds: Array(12).fill(0), ate: null, ignoradas: {}, avisos: [] };
    if (!linhas || !linhas.length) { out.erro = 'A planilha está vazia.'; return out; }
    const mapa = {}; Object.keys(linhas[0]).forEach(k => { mapa[SEM(k)] = k; });
    const col = {}; for (const [k, h] of Object.entries(CAMPOS)) col[k] = mapa[h];
    const faltam = ['safra', 'situacao', 'premio'].filter(k => !col[k]).map(k => ({ safra: 'Safra', situacao: 'Situação', premio: 'Prêmio total (R$)' })[k]);
    if (faltam.length || (!col.emissao && !col.vigencia)) { out.erro = 'Não parece ser a planilha de gestão de propostas: faltam as colunas ' + faltam.concat(!col.emissao && !col.vigencia ? ['fechaCaratula'] : []).join(', ') + '.'; return out; }
    const vistos = new Set(); let maior = null;
    const ign = (chave, v) => { const g = out.ignoradas[chave] || (out.ignoradas[chave] = { qtd: 0, total: 0 }); g.qtd++; g.total = r2(g.total + v); };
    linhas.forEach(r => {
      const safra = String(r[col.safra] == null ? '' : r[col.safra]).trim(), sit = String(r[col.situacao] == null ? '' : r[col.situacao]).trim(), prem = numero(r[col.premio]);
      if (!safra && !sit && !prem) return;
      const ms = safra.match(/^(\d{4})\s*\/\s*(\d{4})$/), daSafra = !!ms && Number(ms[1]) === ano && (Number(ms[2]) === ano || Number(ms[2]) === ano + 1);
      if (!daSafra) { if (/^(endossada|suscrito|aprovada)$/i.test(sit) && !safra) ign((sit || 'Sem situação') + ' (sem safra)', prem); return; }
      if (!SITUACOES_VALEM.includes(SEM(sit))) { ign(sit || 'Sem situação', prem); return; }
      const id = col.id ? r[col.id] : null;
      if (id != null && id !== '') { if (vistos.has(String(id))) { out.avisos.push('Proposta ' + id + ' repetida na planilha — contada uma vez.'); return; } vistos.add(String(id)); }
      const d = data(r[col.emissao]) || data(r[col.vigencia]);
      if (!d) { out.avisos.push('Proposta ' + (id == null ? '' : id) + ' sem data de emissão — fora do detalhe por mês.'); }
      else if (d.a !== ano) { out.avisos.push('Proposta ' + (id == null ? '' : id) + ' da safra ' + safra + ' foi emitida em ' + d.a + ' — contada no mês ' + d.m + '/' + d.a + '.'); }
      out.qtd++; out.total = r2(out.total + prem);
      if (d && d.a === ano) { out.valores[d.m - 1] = r2(out.valores[d.m - 1] + prem); out.qtds[d.m - 1]++; }
      if (d && (!maior || d.a * 10000 + d.m * 100 + d.d > maior.a * 10000 + maior.m * 100 + maior.d)) maior = d;
    });
    out.ate = maior ? maior.a + '-' + String(maior.m).padStart(2, '0') + '-' + String(maior.d).padStart(2, '0') : null;
    out.ok = out.qtd > 0; if (!out.ok) out.erro = 'Nenhuma proposta da safra ' + ano + '/' + ano + ' ou ' + ano + '/' + (ano + 1) + ' com situação Aprovada ou Suscrito foi encontrada.';
    return out;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { vendasPlanilhaLer };
  if (typeof window !== 'undefined') window.vendasPlanilhaLer = vendasPlanilhaLer;
})();
