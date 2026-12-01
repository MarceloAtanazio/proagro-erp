// Proposito: Orcamento Anual com agrupamento alternavel: "Centro de custo > Categoria" (novo padrao) ou
//   "Categoria > Centro de custo". Aplica o patch em renderOrcamento() de public/app.js.
// Entradas: public/app.js (estado pos scripts/2026-12-01_orcamento_aplicar.js). Saidas: public/app.js alterado no lugar.
// Como executar: node scripts/2026-12-01_orcamento_agrupar.js
const fs = require('fs');
const p = 'public/app.js';
let s = fs.readFileSync(p, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const ini = s.indexOf('async function renderOrcamento() {');
const fim = s.indexOf('// ============================================================\n// ORÇADO x REALIZADO\n', ini);
if (ini < 0 || fim < 0) throw new Error('funcao nao encontrada');
let f = s.slice(ini, fim);
const rep = (a, b) => { const n = f.split(a).length - 1; if (n !== 1) throw new Error('trecho (' + n + '): ' + a.slice(0, 80)); f = f.replace(a, () => b); };
const entre = (a, b, novo) => { const i = f.indexOf(a), j = f.indexOf(b, i + 1); if (i < 0 || j < 0) throw new Error('entre: ' + a.slice(0, 60)); f = f.slice(0, i) + novo + f.slice(j); };

// ---- helpers de agrupamento ----
rep("  const titulosPrev = `Realizado ${year - 1}`;\n", `  const titulosPrev = \`Realizado \${year - 1}\`;

  // Agrupamento da grade: 'cc' = Centro de custo > Categoria (padrão) | 'cat' = Categoria > Centro de custo.
  // O estado (st) é sempre [tipo][categoria][centro de custo]; só a forma de exibir muda. O realizado do ano anterior
  // é por categoria (não existe por centro de custo), então só aparece no agrupamento por categoria.
  const grupo = sessionStorage.getItem('orc-grupo') === 'cat' ? 'cat' : 'cc';
  const mostraPrev = prev.ok && grupo === 'cat';
  const grpTxt = k => (grupo === 'cat' ? k : ccLabel(k));
  const grpKeys = t => (grupo === 'cat' ? Object.keys(st[t]) : [...new Set(Object.keys(st[t]).flatMap(cat => Object.keys(st[t][cat])))]);
  const grpMeses = (t, k) => {
    if (grupo === 'cat') return catMeses(t, k);
    const m = Array(12).fill(0);
    Object.keys(st[t]).forEach(cat => { const v = st[t][cat][k]; if (v) v.forEach((x, i) => { m[i] += x; }); });
    return m;
  };
  const grpFilhos = (t, k) => (grupo === 'cat'
    ? Object.keys(st[t][k]).sort((a, b) => ccLabel(a).localeCompare(ccLabel(b))).map(cc => ({ cat: k, cc }))
    : Object.keys(st[t]).filter(cat => st[t][cat][k]).sort((a, b) => a.localeCompare(b)).map(cat => ({ cat, cc: k })));
  const grpOrd = t => grpKeys(t).sort((a, b) => soma(grpMeses(t, b)) - soma(grpMeses(t, a)) || grpTxt(a).localeCompare(grpTxt(b)));
`);

// ---- painel ----
entre('  const painel = t => {', '  c.innerHTML = `', `  const painel = t => {
    const grps = grpOrd(t);
    const nLinhas = grps.reduce((q, k) => q + grpFilhos(t, k).length, 0);
    return \`
    <section class="orc-painel" data-painel="\${t}" \${aba === t ? '' : 'hidden'}>
      <div class="orc-painel-cab">
        <h3>\${NOME[t]} orçadas</h3>
        <span class="orc-sub">\${grps.length} \${grupo === 'cat' ? 'categoria(s)' : 'centro(s) de custo'} · \${nLinhas} linha(s) · digite direto nas células; Enter/↓ desce, Tab avança, e dá para colar do Excel</span>
        <div class="spacer"></div>
        <button class="btn sm primary" data-addcat="\${t}">+ Adicionar categoria</button>
      </div>
      <div class="orc-scroll"><table class="orc-grid" data-type="\${t}">
        <thead><tr><th class="orc-c1">\${grupo === 'cat' ? 'Categoria / Centro de custo' : 'Centro de custo / Categoria'}</th>\${MESES.map(m => \`<th class="num">\${m}</th>\`).join('')}
          <th class="num orc-tot">Total \${year}</th><th class="orc-share-h">% do total</th>\${mostraPrev ? \`<th class="num">\${titulosPrev}</th><th class="num">Orçado vs \${year - 1}</th>\` : ''}<th class="orc-ac-h"></th></tr></thead>
        <tbody>\${grps.length ? grps.map(k => {
          const filhos = grpFilhos(t, k);
          return \`
          <tr class="orc-cat" data-grp="\${esc(k)}" \${grupo === 'cat' ? \`data-gcat="\${esc(k)}"\` : \`data-gcc="\${esc(k)}"\`}>
            <td class="orc-c1"><button type="button" class="orc-tg" data-tg aria-expanded="true" title="Recolher / expandir">▾</button><strong>\${esc(grpTxt(k))}</strong><small>\${filhos.length} linha(s)</small></td>
            \${MESES.map((m, i) => \`<td class="num orc-cm" data-cm="\${i}"></td>\`).join('')}
            <td class="num orc-tot" data-ct></td>
            <td class="orc-share"><div class="orc-bar"><i data-cbar></i></div><span data-cshare></span></td>
            \${mostraPrev ? \`<td class="num orc-prev" data-cprev></td><td class="num" data-cdelta></td>\` : ''}
            <td class="actions">
              \${grupo === 'cat'
                ? \`<button class="btn sm" data-addcc title="Adicionar centro de custo a esta categoria">+ CC</button>
                   <button class="btn sm danger-ghost" data-delcat title="Remover a categoria inteira">×</button>\`
                : \`<button class="btn sm" data-addcatcc title="Adicionar uma categoria a este centro de custo">+ Cat.</button>
                   <button class="btn sm danger-ghost" data-delcc title="Remover este centro de custo (todas as categorias dele)">×</button>\`}
            </td>
          </tr>
          \${filhos.map(fl => \`
          <tr class="orc-cc" data-grp="\${esc(k)}" data-cat="\${esc(fl.cat)}" data-cc="\${esc(fl.cc)}">
            <td class="orc-c1 orc-cclabel">\${esc(grupo === 'cat' ? ccLabel(fl.cc) : fl.cat)}</td>
            \${st[t][fl.cat][fl.cc].map((v, i) => \`<td class="num orc-cel"><input data-month="\${i + 1}" inputmode="decimal" autocomplete="off" value="\${fmtIn(v)}" placeholder="0" aria-label="\${esc(fl.cat)} \${esc(ccLabel(fl.cc))} \${MESES[i]}"></td>\`).join('')}
            <td class="num orc-tot" data-rt></td>
            <td class="orc-share"><span data-rshare></span></td>
            \${mostraPrev ? '<td></td><td></td>' : ''}
            <td class="actions">
              <button class="btn sm" data-fill title="Replicar o valor de Jan para todos os meses">→12</button>
              <button class="btn sm" data-orc-reaj title="Aplicar um reajuste percentual nesta linha">%</button>
              <button class="btn sm danger-ghost" data-delline title="Remover esta linha">×</button>
            </td>
          </tr>\`).join('')}\`;
        }).join('') : \`<tr><td colspan="\${mostraPrev ? 18 : 16}"><div class="empty">Nenhuma categoria orçada. Clique em "+ Adicionar categoria" ou em "Copiar de \${year - 1}…".</div></td></tr>\`}</tbody>
        <tfoot><tr class="orc-foot"><td class="orc-c1">Total de \${NOME[t].toLowerCase()}</td>\${MESES.map((m, i) => \`<td class="num" data-fm="\${i}"></td>\`).join('')}
          <td class="num orc-tot" data-ft></td><td class="orc-share">100%</td>\${mostraPrev ? \`<td class="num orc-prev" data-fprev></td><td class="num" data-fdelta></td>\` : ''}<td></td></tr></tfoot>
      </table></div>
    </section>\`;
  };

`);

// ---- barra superior: seletor de agrupamento ----
rep('      <input type="search" id="orc-q"', `      <div class="orc-seg" role="group" aria-label="Agrupar por"><span>Agrupar por</span>
        <button type="button" data-grupo="cc" aria-pressed="\${grupo === 'cc'}">Centro de custo</button>
        <button type="button" data-grupo="cat" aria-pressed="\${grupo === 'cat'}">Categoria</button></div>
      <input type="search" id="orc-q"`);

// ---- recalc ----
entre("      Object.keys(st[t]).forEach(cat => {\n        const sel = CSS.escape(cat);", "      tabela.querySelectorAll('[data-fm]')", `      grpKeys(t).forEach(k => {
        const sel = CSS.escape(k);
        const cr = tabela.querySelector(\`tr.orc-cat[data-grp="\${sel}"]\`); if (!cr) return;
        const cm = grpMeses(t, k), ct = soma(cm);
        cr.querySelectorAll('[data-cm]').forEach(td => txt(td, fmtN(cm[Number(td.dataset.cm)])));
        txt(cr.querySelector('[data-ct]'), brl(ct));
        const sh = totalT ? ct / totalT * 100 : 0;
        txt(cr.querySelector('[data-cshare]'), totalT ? pct1(sh) : '—');
        const barra = cr.querySelector('[data-cbar]'); if (barra) barra.style.width = Math.min(100, sh).toFixed(1) + '%';
        if (mostraPrev) {
          const pv = prev[t][k] || 0;
          txt(cr.querySelector('[data-cprev]'), pv ? brl(pv) : '—');
          deltaHtml(cr.querySelector('[data-cdelta]'), ct, pv, t === 'despesa');
        }
        tabela.querySelectorAll(\`tr.orc-cc[data-grp="\${sel}"]\`).forEach(tr => {
          const v = st[t][tr.dataset.cat][tr.dataset.cc], s = soma(v);
          txt(tr.querySelector('[data-rt]'), brl(s));
          txt(tr.querySelector('[data-rshare]'), ct ? pct1(s / ct * 100) : '—');
          tr.querySelectorAll('td.orc-cel').forEach((td, i) => {
            const b = base[t] && base[t][tr.dataset.cat] && base[t][tr.dataset.cat][tr.dataset.cc] ? base[t][tr.dataset.cat][tr.dataset.cc][i] : 0;
            td.classList.toggle('orc-alt', Math.abs(v[i] - b) > 0.004);
          });
        });
      });
`);
rep("      if (prev.ok) {\n        const pvT", "      if (mostraPrev) {\n        const pvT");
rep("      const nl = Object.keys(st[t]).length;", "      const nl = grpKeys(t).length;");

// ---- navegação ----
rep("    const sel = CSS.escape(tr.dataset.cat);\n    tr.closest('tbody').querySelectorAll(`tr.orc-cc[data-cat=\"${sel}\"]`)", "    const sel = CSS.escape(tr.dataset.grp);\n    tr.closest('tbody').querySelectorAll(`tr.orc-cc[data-grp=\"${sel}\"]`)");
rep("$('#orc-expandir').onclick = () => c.querySelectorAll('tr.orc-cat[data-cat]')", "$('#orc-expandir').onclick = () => c.querySelectorAll('tr.orc-cat[data-grp]')");
rep("$('#orc-recolher').onclick = () => c.querySelectorAll('tr.orc-cat[data-cat]')", "$('#orc-recolher').onclick = () => c.querySelectorAll('tr.orc-cat[data-grp]')");
entre("      tb.querySelectorAll('tr.orc-cat[data-cat]').forEach(cr => {", "  // ---------- edição das células", `      tb.querySelectorAll('tr.orc-cat[data-grp]').forEach(cr => {
        const k = cr.dataset.grp, sel = CSS.escape(k), linhas = [...tb.querySelectorAll(\`tr.orc-cc[data-grp="\${sel}"]\`)];
        const gOk = !q || grpTxt(k).toLowerCase().includes(q);
        let algum = false;
        linhas.forEach(l => { const ok = gOk || (l.dataset.cat + ' ' + ccLabel(l.dataset.cc)).toLowerCase().includes(q); l.classList.toggle('orc-filtrada', !ok); if (ok) algum = true; });
        cr.classList.toggle('orc-filtrada', !(gOk || algum));
      });
    });
  };

`);
rep("  $('#orc-q').oninput", `  c.querySelectorAll('[data-grupo]').forEach(b => b.onclick = async () => {
    if (b.dataset.grupo === grupo) return;
    if (sujos()) {
      if (!confirm('Há alterações não salvas. Salvar agora e trocar o agrupamento?')) return;
      try { await salvar(true); } catch (e) { return toast(e.message); }
    }
    sessionStorage.setItem('orc-grupo', b.dataset.grupo); renderOrcamento();
  });
  $('#orc-q').oninput`);

// ---- ações do grupo (categoria) só no agrupamento por categoria ----
rep("  c.querySelectorAll('tbody tr.orc-cat[data-cat]').forEach(tr => {\n    const type = tr.closest('table').dataset.type, cat = tr.dataset.cat;", "  c.querySelectorAll('tbody tr.orc-cat[data-gcat]').forEach(tr => {\n    const type = tr.closest('table').dataset.type, cat = tr.dataset.gcat;");

// ---- ações do grupo (centro de custo) ----
rep("  c.querySelectorAll('[data-addcat]').forEach(b => b.onclick = () => {", `  c.querySelectorAll('tbody tr.orc-cat[data-gcc]').forEach(tr => {
    const type = tr.closest('table').dataset.type, cc = tr.dataset.gcc;
    const del = tr.querySelector('[data-delcc]');
    if (del) del.onclick = async () => {
      if (!confirm(\`Remover o centro de custo "\${ccLabel(cc)}" do orçamento de \${year}? Isso apaga as linhas dele em todas as categorias de \${type === 'receita' ? 'receitas' : 'despesas'}.\`)) return;
      try {
        const cats = Object.keys(st[type]).filter(cat => st[type][cat][cc]);
        for (const cat of cats) {
          delete st[type][cat][cc]; if (!Object.keys(st[type][cat]).length) delete st[type][cat];
          await api('/api/budgets/' + year + '/line', { method: 'DELETE', body: { type, category: cat, cost_center: cc } });
        }
        if (sujos()) await salvar(true);
        toast('Centro de custo removido.'); renderOrcamento();
      } catch (e) { toast(e.message); }
    };
    const add = tr.querySelector('[data-addcatcc]');
    if (add) add.onclick = () => {
      const lista = type === 'receita' ? CAT_RECEITA : CAT_DESPESA;
      const livres = lista.filter(cat => !(st[type][cat] && st[type][cat][cc]));
      openModal(\`Adicionar categoria — \${ccLabel(cc)}\`, \`
        \${fldSel('ac-cat', 'Categoria', [...livres.map(x => ({ v: x, t: x })), { v: '__custom', t: 'Outra (digitar)…' }], livres[0] || '__custom')}
        <div class="field" id="ac-custom-wrap" style="display:none"><label>Nome da categoria</label><input id="ac-custom"></div>
        \${fld('ac-val', 'Valor mensal inicial (aplicado aos 12 meses)', 'number', '0', 'step="0.01" min="0"')}\`,
        [{ label: 'Cancelar', onClick: closeModal },
         { label: 'Adicionar', cls: 'primary', onClick: async () => {
            const sel = $('#ac-cat').value;
            const cat = sel === '__custom' ? $('#ac-custom').value.trim() : sel;
            if (!cat) return modalError('Informe a categoria.');
            const v = Number($('#ac-val').value) || 0;
            try {
              await salvarSePreciso();
              const items = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, type, category: cat, cost_center: cc, amount: v }));
              await api('/api/budgets/' + year, { method: 'POST', body: { items } });
              closeModal(); toast('Categoria adicionada.'); renderOrcamento();
            } catch (e) { modalError(e.message); }
         }}]);
      setTimeout(() => { $('#ac-cat').onchange = e => $('#ac-custom-wrap').style.display = e.target.value === '__custom' ? 'block' : 'none';
        if ($('#ac-cat').value === '__custom') $('#ac-custom-wrap').style.display = 'block'; }, 0);
    };
  });

  c.querySelectorAll('[data-addcat]').forEach(b => b.onclick = () => {`);

rep("As alterações só valem depois de <strong>Salvar orçamento</strong>.", "Use <strong>Agrupar por</strong> para ver por centro de custo ou por categoria (o comparativo com o realizado do ano anterior só existe por categoria). As alterações só valem depois de <strong>Salvar orçamento</strong>.");

s = s.slice(0, ini) + f + s.slice(fim);
const a = "'[data-delline]', '#btn-save'";
if (s.split(a).length !== 2) throw new Error('lista somente leitura');
s = s.replace(a, () => "'[data-delline]', '[data-addcatcc]', '[data-delcc]', '#btn-save'");
if (crlf) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(p, s); console.log('ok');
