// Propósito: acrescenta ao public/app.js o detalhamento (sub-subcategoria) do Orçamento Anual: botão "Detalhar" na linha de Viáticos, modal de edição e linhas-filhas somente leitura.
// Entradas: public/app.js, public/styles.css, public/tema-orcamento.css (idempotente). Saídas: os mesmos arquivos alterados.
// Como executar: node scripts/2026-12-08_orcamento_subcategorias_front.js (na raiz do projeto).
const fs = require('fs');
const lerArq = f => { const s = fs.readFileSync(f, 'utf8'); return { s, eol: s.includes('\r\n') ? '\r\n' : '\n' }; };
let { s, eol } = lerArq('public/app.js');
if (s.includes('ORC_DETALHA')) { console.log('já aplicado'); process.exit(0); }
const N = t => t.split('\n').join(eol);
function troca(a, b) { a = N(a); b = N(b); if (!s.includes(a)) throw new Error('não encontrado: ' + a.slice(0, 70)); if (s.split(a).length !== 2) throw new Error('ambíguo: ' + a.slice(0, 70)); s = s.replace(a, () => b); }

// 1) carrega o detalhamento junto com o orçamento
troca(`  let realAno = null;
  try {
    if (year <= new Date().getFullYear()) {`,
`  // Detalhamento (sub-categorias) de linhas como Viáticos: subs['Categoria\\u0001centro'] = { 'Sub': [12 meses] }.
  const ORC_DETALHA = ['Viáticos'];
  const subs = {};
  try {
    (await api('/api/budgets/' + year + '/subs')).forEach(r => {
      const k = r.category + '\\u0001' + (r.cost_center || '');
      subs[k] = subs[k] || {}; subs[k][r.sub] = subs[k][r.sub] || Array(12).fill(0); subs[k][r.sub][r.month - 1] = Number(r.amount) || 0;
    });
  } catch (e) { /* sem detalhamento disponível */ }
  const subDe = (cat, cc) => subs[cat + '\\u0001' + (cc || '')] || null;
  let realAno = null;
  try {
    if (year <= new Date().getFullYear()) {`);

// 2) linha: rótulo, células somente leitura, botões e linhas-filhas
troca("<td class=\"orc-c1 orc-cclabel\">${esc(grupo === 'cat' ? ccLabel(fl.cc) : fl.cat)}</td>",
      "<td class=\"orc-c1 orc-cclabel\">${esc(grupo === 'cat' ? ccLabel(fl.cc) : fl.cat)}${t === 'despesa' && subDe(fl.cat, fl.cc) ? ` <small class=\"orc-detn\">detalhado em ${Object.keys(subDe(fl.cat, fl.cc)).length} item(ns)</small>` : ''}</td>");
troca("inputmode=\"decimal\" autocomplete=\"off\" value=\"${fmtIn(v)}\" placeholder=\"0\"",
      "inputmode=\"decimal\" autocomplete=\"off\" ${t === 'despesa' && subDe(fl.cat, fl.cc) ? 'readonly title=\"Valor vem do detalhamento; use Detalhar para alterar\"' : ''} value=\"${fmtIn(v)}\" placeholder=\"0\"");
troca(`              <button class="btn sm" data-fill title="Replicar o valor de Jan para todos os meses">→12</button>
              <button class="btn sm" data-orc-reaj title="Aplicar um reajuste percentual nesta linha">%</button>
              <button class="btn sm danger-ghost" data-delline title="Remover esta linha">×</button>
            </td>
          </tr>\`).join('')}\`;`,
`              \${t === 'despesa' && ORC_DETALHA.includes(fl.cat) ? \`<button class="btn sm" data-orc-sub title="Detalhar esta linha em sub-categorias (alimentação, hospedagem, combustível...)">Detalhar</button>\` : ''}
              \${t === 'despesa' && subDe(fl.cat, fl.cc) ? '' : \`<button class="btn sm" data-fill title="Replicar o valor de Jan para todos os meses">→12</button>
              <button class="btn sm" data-orc-reaj title="Aplicar um reajuste percentual nesta linha">%</button>\`}
              <button class="btn sm danger-ghost" data-delline title="Remover esta linha">×</button>
            </td>
          </tr>
          \${t === 'despesa' && subDe(fl.cat, fl.cc) ? Object.keys(subDe(fl.cat, fl.cc)).map(nm => { const vs = subDe(fl.cat, fl.cc)[nm]; return \`
          <tr class="orc-subrow" data-grp="\${esc(k)}">
            <td class="orc-c1 orc-sublabel">↳ \${esc(nm)}</td>
            \${vs.map(v => \`<td class="num orc-subcel">\${fmtN(v)}</td>\`).join('')}
            <td class="num orc-tot">\${brl(soma(vs))}</td>
            <td class="orc-share"></td>
            \${mostraPrev ? '<td></td><td></td>' : ''}
            <td></td>
          </tr>\`; }).join('') : ''}\`).join('')}\`;`);

// 3) recolher/expandir e filtro levam as linhas-filhas junto
troca("    tr.closest('tbody').querySelectorAll(`tr.orc-cc[data-grp=\"${sel}\"]`).forEach(x => x.classList.toggle('orc-oculta', fechar));",
      "    tr.closest('tbody').querySelectorAll(`tr.orc-cc[data-grp=\"${sel}\"], tr.orc-subrow[data-grp=\"${sel}\"]`).forEach(x => x.classList.toggle('orc-oculta', fechar));");
troca("        cr.classList.toggle('orc-filtrada', !(gOk || algum));\n      });",
      `        cr.classList.toggle('orc-filtrada', !(gOk || algum));
      });
      tb.querySelectorAll('tr.orc-subrow').forEach(sr => {
        let p = sr.previousElementSibling; while (p && !p.classList.contains('orc-cc')) p = p.previousElementSibling;
        sr.classList.toggle('orc-filtrada', !!(p && p.classList.contains('orc-filtrada')));
      });`);

// 4) botão Detalhar + modal
troca("    const del = tr.querySelector('[data-delline]');\n    if (del) del.onclick = async () => {\n      if (!confirm(`Remover a linha",
`    const detBtn = tr.querySelector('[data-orc-sub]');
    if (detBtn) detBtn.onclick = async () => {
      try { await salvarSePreciso(); } catch (e) { return toast(e.message); }
      const atual = subDe(cat, cc);
      let linhasD = atual ? Object.keys(atual).map(nm => ({ sub: nm, v: atual[nm].slice() })) : [];
      const livres = () => Object.values(DESP_CAT_LABEL).filter(x => !linhasD.some(l => l.sub.toLowerCase() === x.toLowerCase()));
      const totD = () => { const m = Array(12).fill(0); linhasD.forEach(l => l.v.forEach((x, i) => { m[i] += x; })); return m; };
      const desenhaD = () => {
        const tm = totD();
        $('#sd-box').innerHTML = \`
          <div class="orc-scroll"><table class="orc-grid orc-sd">
            <thead><tr><th class="orc-c1">Sub-categoria</th>\${MESES.map(m => \`<th class="num">\${m}</th>\`).join('')}<th class="num orc-tot">Total</th><th></th></tr></thead>
            <tbody>\${linhasD.length ? linhasD.map((l, li) => \`
              <tr data-li="\${li}"><td class="orc-c1"><input class="sd-nome" value="\${esc(l.sub)}" maxlength="60" aria-label="Nome da sub-categoria"></td>
                \${l.v.map((v, i) => \`<td class="num orc-cel"><input data-sdm="\${i}" inputmode="decimal" autocomplete="off" value="\${fmtIn(v)}" placeholder="0" aria-label="\${esc(l.sub)} \${MESES[i]}"></td>\`).join('')}
                <td class="num orc-tot" data-sdt>\${brl(soma(l.v))}</td>
                <td class="actions"><button class="btn sm" data-sdfill title="Replicar o valor de Jan para todos os meses">→12</button><button class="btn sm danger-ghost" data-sddel title="Remover esta sub-categoria">×</button></td></tr>\`).join('')
              : \`<tr><td colspan="15"><div class="empty">Nenhuma sub-categoria ainda. Use "+ Sub-categoria" para começar.</div></td></tr>\`}</tbody>
            <tfoot><tr class="orc-foot"><td class="orc-c1">Total da linha</td>\${tm.map((v, i) => \`<td class="num" data-sdft="\${i}">\${fmtN(v)}</td>\`).join('')}<td class="num orc-tot" data-sdftt>\${brl(soma(tm))}</td><td></td></tr></tfoot>
          </table></div>
          <div style="display:flex; gap:8px; align-items:center; margin-top:10px; flex-wrap:wrap">
            <select id="sd-add">\${livres().map(x => \`<option>\${esc(x)}</option>\`).join('')}<option value="__outra">Outra (digitar o nome)…</option></select>
            <button class="btn sm" id="sd-add-btn" type="button">+ Sub-categoria</button>
          </div>\`;
        const box = $('#sd-box');
        const refaz = () => { const tt = totD(); box.querySelectorAll('[data-sdft]').forEach(td => { td.textContent = fmtN(tt[Number(td.dataset.sdft)]); }); box.querySelector('[data-sdftt]').textContent = brl(soma(tt)); };
        box.querySelectorAll('tbody tr[data-li]').forEach(r => {
          const l = linhasD[Number(r.dataset.li)];
          r.querySelector('.sd-nome').oninput = e => { l.sub = e.target.value; };
          r.querySelectorAll('[data-sdm]').forEach(inp => {
            inp.oninput = () => { l.v[Number(inp.dataset.sdm)] = num(inp.value); r.querySelector('[data-sdt]').textContent = brl(soma(l.v)); refaz(); };
            inp.onfocus = () => setTimeout(() => inp.select(), 0);
            inp.onblur = () => { inp.value = fmtIn(l.v[Number(inp.dataset.sdm)]); };
          });
          r.querySelector('[data-sdfill]').onclick = () => { l.v = Array(12).fill(l.v[0]); desenhaD(); };
          r.querySelector('[data-sddel]').onclick = () => { linhasD.splice(Number(r.dataset.li), 1); desenhaD(); };
        });
        $('#sd-add-btn').onclick = () => {
          let nome = $('#sd-add').value;
          if (nome === '__outra') { nome = (prompt('Nome da nova sub-categoria:') || '').trim(); if (!nome) return; }
          if (!nome) return;
          if (linhasD.some(l => l.sub.toLowerCase() === nome.toLowerCase())) return toast('Essa sub-categoria já está na lista.');
          linhasD.push({ sub: nome, v: Array(12).fill(0) }); desenhaD();
        };
      };
      const salvaD = async lista => {
        await api('/api/budgets/' + year + '/subs', { method: 'POST', body: { category: cat, cost_center: cc, subs: lista.map(l => ({ sub: l.sub.trim(), valores: l.v })) } });
        closeModal(); renderOrcamento();
      };
      openModal(\`Detalhar \${cat} — \${ccLabel(cc)} (\${year})\`, \`
        <p class="hint">Distribua o orçamento de <strong>\${esc(cat)}</strong> em sub-categorias, mês a mês. O total da linha passa a ser a <strong>soma</strong> delas (substitui o valor digitado hoje) e segue valendo nos totais e comparativos do orçamento.</p>
        <div id="sd-box"></div>\`,
        [{ label: 'Cancelar', onClick: closeModal },
         ...(atual ? [{ label: 'Remover detalhamento', onClick: async () => {
            if (!confirm('Remover o detalhamento? O total mensal da linha continua como está e volta a ser editável direto.')) return;
            try { await salvaD([]); } catch (e) { modalError(e.message); } } }] : []),
         { label: 'Salvar detalhamento', cls: 'primary', onClick: async () => {
            if (!linhasD.length) return modalError('Adicione ao menos uma sub-categoria (ou use Cancelar).');
            if (linhasD.some(l => !l.sub.trim())) return modalError('Toda sub-categoria precisa de um nome.');
            try { await salvaD(linhasD); } catch (e) { modalError(e.message); }
         } }], { xwide: true });
      desenhaD();
    };
    const del = tr.querySelector('[data-delline]');
    if (del) del.onclick = async () => {
      if (!confirm(\`Remover a linha`);

// 5) somente leitura desabilita o botão
troca("orcamento: ['[data-addcat]',", "orcamento: ['[data-orc-sub]', '[data-addcat]',");
fs.writeFileSync('public/app.js', s);

// CSS
const css = `
/* Orçamento: detalhamento (sub-categorias) de uma linha */
.orc-grid tr.orc-subrow td { font-size: 12px; color: var(--muted); }
.orc-grid td.orc-sublabel { padding-left: 62px !important; }
.orc-grid small.orc-detn { margin-left: 6px; color: var(--muted); font-weight: 400; }
.orc-grid input[readonly] { background: transparent; cursor: not-allowed; }
.orc-sd .sd-nome { width: 100%; min-width: 150px; }
.orc-sd input[data-sdm] { width: 78px; text-align: right; }
`;
['public/styles.css', 'public/tema-orcamento.css'].forEach(f => { const o = lerArq(f); if (!o.s.includes('detalhamento (sub-categorias)')) fs.writeFileSync(f, o.s + css.split('\n').join(o.eol)); });
console.log('aplicado');
