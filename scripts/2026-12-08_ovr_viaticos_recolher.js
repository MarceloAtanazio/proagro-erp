// Propósito: botão de recolher/expandir nas sub-linhas de Viáticos do Orçado x Realizado e remoção do vão de 90 px entre as tabelas (visual Novo).
// Entradas: public/app.js, public/tema-orcado.css, public/styles.css (idempotente). Saídas: os mesmos arquivos alterados.
// Como executar: node scripts/2026-12-08_ovr_viaticos_recolher.js (na raiz do projeto).
const fs = require('fs');
function arq(f) { const s = fs.readFileSync(f, 'utf8'); return { s, eol: s.includes('\r\n') ? '\r\n' : '\n' }; }
let { s, eol } = arq('public/app.js');
if (!s.includes('data-ovr-tg')) {
  const troca = (a, b) => { if (!s.includes(a) || s.split(a).length !== 2) throw new Error('trecho não único/encontrado: ' + a.slice(0, 70)); s = s.replace(a, () => b); };
  troca("          <td><strong>${esc(r.cat)}</strong></td>",
        "          <td>${!isReceita && r.cat === 'Viáticos' && viaSubs ? `<button type=\"button\" class=\"ovr-tg\" data-ovr-tg aria-expanded=\"${viaAberto}\" title=\"Recolher / expandir as sub-categorias\">${viaAberto ? '▾' : '▸'}</button>` : ''}<strong>${esc(r.cat)}</strong></td>");
  troca("        <tr class=\"ovr-sub\">", "        <tr class=\"ovr-sub${viaAberto ? '' : ' ovr-sub-oculta'}\">");
  troca("  const tableHTML = (rows, type) => {", "  const viaAberto = sessionStorage.getItem('ovr-via-aberto') !== '0';\n  const tableHTML = (rows, type) => {");
  troca("  c.querySelectorAll('[data-ir]').forEach(b => b.onclick = () => { location.hash = b.dataset.ir; });",
        "  c.querySelectorAll('[data-ir]').forEach(b => b.onclick = () => { location.hash = b.dataset.ir; });\n" +
        "  c.querySelectorAll('[data-ovr-tg]').forEach(b => b.onclick = () => {\n" +
        "    const fecha = b.getAttribute('aria-expanded') === 'true';\n" +
        "    sessionStorage.setItem('ovr-via-aberto', fecha ? '0' : '1');\n" +
        "    b.setAttribute('aria-expanded', String(!fecha)); b.textContent = fecha ? '▸' : '▾';\n" +
        "    c.querySelectorAll('tr.ovr-sub').forEach(tr => tr.classList.toggle('ovr-sub-oculta', fecha));\n" +
        "  });");
  fs.writeFileSync('public/app.js', s.split('\n').join(eol).replace(/\r\r/g, '\r'));
}
const css = `
/* Orçado x Realizado: recolher sub-linhas de Viáticos e sem vão entre as tabelas */
tr.ovr-sub-oculta { display: none; }
.ovr-tg { border: 0; background: transparent; cursor: pointer; padding: 0 6px 0 0; margin-left: -4px; font-size: 13px; color: var(--muted); }
.ovr-tg:hover { color: var(--ink); }
html[data-ui="novo"] .nd-ovr-page > .table-wrap { padding-bottom: 0; }
`;
for (const f of ['public/styles.css', 'public/tema-orcado.css']) {
  const o = arq(f); if (!o.s.includes('recolher sub-linhas de Viáticos')) fs.writeFileSync(f, o.s + css.split('\n').join(o.eol));
}
console.log('ok');
