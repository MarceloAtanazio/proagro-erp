// Propósito: Orçado x Realizado passa a abrir Viáticos por sub-categoria: orçado (detalhamento do Orçamento) x realizado (despesas de Viáticos por categoria).
// Entradas: api/index.js (CRLF), public/app.js, public/tema-orcado.js. Saídas: os mesmos arquivos alterados (idempotente).
// Como executar: node scripts/2026-12-08_ovr_viaticos_subcategorias.js (na raiz do projeto).
const fs = require('fs');
function patch(file, fn) {
  let s = fs.readFileSync(file, 'utf8'); const eol = s.includes('\r\n') ? '\r\n' : '\n';
  const N = t => t.split('\n').join(eol);
  const troca = (a, b) => { a = N(a); b = N(b); if (!s.includes(a)) throw new Error(file + ' não encontrado: ' + a.slice(0, 80)); if (s.split(a).length !== 2) throw new Error(file + ' ambíguo: ' + a.slice(0, 80)); s = s.replace(a, () => b); };
  if (fn(troca, () => s)) fs.writeFileSync(file, s);
}

// ---------- API: realizado de Viáticos por categoria ----------
patch('api/index.js', (troca, get) => {
  if (get().includes('SQL_VIATICOS_POR_CATEGORIA')) { console.log('api já aplicado'); return false; }
  troca(`// Somar por (mês, categoria) ANTES de responder.`,
`// Mesmo universo de SQL_VIATICOS_POR_MES (todas as despesas lançadas), aberto por categoria da despesa:
// é o realizado de cada sub-categoria do orçamento de Viáticos (alimentação, hospedagem, combustível...).
const SQL_VIATICOS_POR_CATEGORIA = \`
  SELECT EXTRACT(MONTH FROM d.data)::int AS month, d.categoria AS categoria, SUM(d.valor) AS total
    FROM erp_viaticos_despesas d
   WHERE EXTRACT(YEAR FROM d.data) = $1
   GROUP BY 1, 2\`;

// Somar por (mês, categoria) ANTES de responder.`);
  troca(`  const viaticos = await query(SQL_VIATICOS_POR_MES, [y]);
  const receitas = await query(\`
    SELECT EXTRACT(MONTH FROM receipt_date)::int AS month, category, SUM(amount) AS total
    FROM erp_receivables WHERE status='recebido' AND EXTRACT(YEAR FROM receipt_date) = $1
    GROUP BY month, category\`, [y]);`,
`  const viaticos = await query(SQL_VIATICOS_POR_MES, [y]);
  const viaticosCat = await query(SQL_VIATICOS_POR_CATEGORIA, [y]);
  const receitas = await query(\`
    SELECT EXTRACT(MONTH FROM receipt_date)::int AS month, category, SUM(amount) AS total
    FROM erp_receivables WHERE status='recebido' AND EXTRACT(YEAR FROM receipt_date) = $1
    GROUP BY month, category\`, [y]);`);
  troca(`      comprovado: viaticos.reduce((s, r) => s + n(r.total), 0),`,
`      comprovado: viaticos.reduce((s, r) => s + n(r.total), 0),
      por_categoria: viaticosCat.map(r => ({ month: r.month, categoria: r.categoria || 'outro', total: n(r.total) })),`);
  return true;
});

// ---------- Front: sub-linhas de Viáticos na tabela de despesas ----------
patch('public/app.js', (troca, get) => {
  if (get().includes('ovr-sub')) { console.log('app já aplicado'); return false; }
  // carrega o detalhamento orçado
  troca(`  const [budgets, actuals] = await Promise.all([api('/api/budgets/' + year), api('/api/reports/actuals/' + year)]);
  const c = $('#content');

  const nowM`,
`  const [budgets, actuals] = await Promise.all([api('/api/budgets/' + year), api('/api/reports/actuals/' + year)]);
  let subsOrc = [];
  try { subsOrc = await api('/api/budgets/' + year + '/subs'); } catch (e) { /* sem detalhamento */ }
  const c = $('#content');

  const nowM`);
  // monta as linhas de detalhe depois de desp
  troca(`  const desp = build('despesa', actuals.despesas);
  // visual Novo`,
`  const desp = build('despesa', actuals.despesas);
  // Viáticos aberto por sub-categoria: orçado = detalhamento do Orçamento; realizado = despesas de Viáticos por categoria.
  // O que o orçamento detalhou entra com o nome que o Marcelo deu; categorias gastas e não orçadas aparecem como "sem orçamento";
  // o que sobra do realizado de Viáticos (reembolsos pagos em Contas a Pagar) e do orçado (centro sem detalhamento) fecha a conta.
  const viaSubs = (() => {
    const linhaVia = desp.find(r => r.cat === 'Viáticos'); if (!linhaVia) return null;
    const semAc = s => String(s || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();
    const chaveDe = {}; Object.entries(DESP_CAT_LABEL).forEach(([k, l]) => { chaveDe[semAc(l)] = k; chaveDe[semAc(k)] = k; });
    const orc = {};   // nome da sub -> { orc, chave }
    subsOrc.filter(r => r.category === 'Viáticos' && r.month <= maxM).forEach(r => {
      const o = orc[r.sub] = orc[r.sub] || { orc: 0, chave: chaveDe[semAc(r.sub)] || null }; o.orc += Number(r.amount) || 0;
    });
    const real = {};  // chave da categoria -> realizado
    ((actuals.viaticos && actuals.viaticos.por_categoria) || []).filter(r => r.month <= maxM).forEach(r => { real[r.categoria] = (real[r.categoria] || 0) + r.total; });
    if (!Object.keys(orc).length && !Object.keys(real).length) return null;
    const usadas = new Set(), linhas = [];
    Object.entries(orc).forEach(([nome, o]) => {
      const rv = o.chave && !usadas.has(o.chave) ? (real[o.chave] || 0) : 0; if (o.chave) usadas.add(o.chave);
      linhas.push({ cat: nome, orc: o.orc, real: rv });
    });
    Object.keys(real).filter(k => !usadas.has(k)).sort((a, b) => real[b] - real[a]).forEach(k => linhas.push({ cat: DESP_CAT_LABEL[k] || k, orc: 0, real: real[k] }));
    const sOrc = linhas.reduce((q, l) => q + l.orc, 0), sReal = linhas.reduce((q, l) => q + l.real, 0);
    if (linhaVia.orc - sOrc > 0.004 || sOrc - linhaVia.orc > 0.004) linhas.push({ cat: 'Orçado sem detalhamento', orc: linhaVia.orc - sOrc, real: 0, nota: true });
    if (Math.abs(linhaVia.real - sReal) > 0.004) linhas.push({ cat: 'Reembolsos pagos (Contas a Pagar)', orc: 0, real: linhaVia.real - sReal, nota: true });
    return linhas.map(l => ({ ...l, dif: l.real - l.orc, pct: l.orc ? (l.real / l.orc) * 100 : null }));
  })();
  // visual Novo`);
  // renderiza sub-linhas
  troca(`          <td>\${r.pct == null ? '<span class="badge off">Sem orçamento</span>'
            : good ? '<span class="badge ok">Dentro do orçado</span>'
            : Math.abs(r.dif) / (r.orc || 1) <= 0.1 ? '<span class="badge warn">Atenção (±10%)</span>'
            : '<span class="badge late">' + (isReceita ? 'Abaixo do orçado' : 'Acima do orçado') + '</span>'}</td>
        </tr>\`;`,
`          <td>\${r.pct == null ? '<span class="badge off">Sem orçamento</span>'
            : good ? '<span class="badge ok">Dentro do orçado</span>'
            : Math.abs(r.dif) / (r.orc || 1) <= 0.1 ? '<span class="badge warn">Atenção (±10%)</span>'
            : '<span class="badge late">' + (isReceita ? 'Abaixo do orçado' : 'Acima do orçado') + '</span>'}</td>
        </tr>\${!isReceita && r.cat === 'Viáticos' && viaSubs ? viaSubs.map(s => \`
        <tr class="ovr-sub">
          <td class="ovr-sublabel">↳ \${esc(s.cat)}</td>
          <td class="num">\${brl(s.orc)}</td><td class="num">\${brl(s.real)}</td>
          <td class="num \${s.dif <= 0 ? 'pos' : 'neg'}">\${s.dif >= 0 ? '+' : ''}\${brl(s.dif)}</td>
          <td class="num">\${s.pct == null ? '—' : s.pct.toFixed(1).replace('.', ',') + '%'}</td>
          <td>\${s.nota ? '' : s.pct == null ? '<span class="badge off">Sem orçamento</span>'
            : s.dif <= 0 ? '<span class="badge ok">Dentro do orçado</span>'
            : s.dif / (s.orc || 1) <= 0.1 ? '<span class="badge warn">Atenção (±10%)</span>'
            : '<span class="badge late">Acima do orçado</span>'}</td>
        </tr>\`).join('') : ''}\`;`);
  return true;
});

// ---------- Tema Novo: ignora as sub-linhas ao casar linhas com dados ----------
patch('public/tema-orcado.js', (troca, get) => {
  if (get().includes("tr:not(.ovr-sub)")) { console.log('tema já aplicado'); return false; }
  troca("$$('tbody tr', t).forEach((tr, i) => {", "$$('tbody tr:not(.ovr-sub)', t).forEach((tr, i) => {");
  return true;
});

// ---------- CSS ----------
for (const f of ['public/styles.css', 'public/tema-orcado.css']) {
  const s = fs.readFileSync(f, 'utf8'), eol = s.includes('\r\n') ? '\r\n' : '\n';
  if (s.includes('Orçado x Realizado: sub-linhas')) continue;
  const css = `
/* Orçado x Realizado: sub-linhas de Viáticos */
tr.ovr-sub td { font-size: 12.5px; color: var(--muted); background: rgba(127,127,127,.05); }
tr.ovr-sub td.ovr-sublabel { padding-left: 34px; }
`;
  fs.writeFileSync(f, s + css.split('\n').join(eol));
}
console.log('ok');
