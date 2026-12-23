// Propósito: seleção múltipla no Checklist do Quadro de admissão: caixa por linha pronta para avançar, "marcar todos prontos" e barra "Avançar selecionados (N)".
// Entradas: public/app.js, public/styles.css. Saídas: os mesmos arquivos alterados (idempotente, preserva CRLF). Como executar: node scripts/2026-12-23_rh_quadro_checklist_multi.js
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); if (crlf) s = s.replace(/\r\n/g, '\n'); const n = fn(s); if (n === s) return console.log('sem mudança em', f); fs.writeFileSync(f, crlf ? n.replace(/\n/g, '\r\n') : n); console.log('ok', f); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('não encontrado: ' + a.slice(0, 70)); return s.replace(a, () => b); };
edita('public/app.js', s => {
  if (s.includes('RH_SEL')) return s;
  s = troca(s, "function rhQuadroChecklist(cards, etapas, ed) {\n  if (!cards.length) return '';\n", `const RH_SEL = new Set();   // candidatos marcados no Checklist (ids)
function rhQuadroChecklist(cards, etapas, ed) {
  if (!cards.length) return '';
  const prontos = cards.filter(a => a.liberado && etapas.some(e => e.cod === a.etapa) && etapas[etapas.findIndex(e => e.cod === a.etapa) + 1]);
  for (const id of [...RH_SEL]) if (!prontos.some(a => a.id === id)) RH_SEL.delete(id);   // só fica marcado quem ainda pode avançar
`);
  s = troca(s, "    return `<tr>\n      <td class=\"nome\">", "    const marca = ed ? `<td class=\"sel\">${a.liberado && prox ? `<input type=\"checkbox\" data-sel=\"${a.id}\" ${RH_SEL.has(a.id) ? 'checked' : ''} aria-label=\"Selecionar ${esc(a.colaborador_nome)}\">` : ''}</td>` : '';\n    return `<tr>\n      ${marca}<td class=\"nome\">");
  s = troca(s, "<thead><tr><th>Candidato</th>", "<thead><tr>${ed ? `<th class=\"sel\"><input type=\"checkbox\" data-sel-todos ${prontos.length && prontos.every(a => RH_SEL.has(a.id)) ? 'checked' : ''} ${prontos.length ? '' : 'disabled'} title=\"Marcar todos os que estão prontos para avançar\" aria-label=\"Marcar todos os prontos\"></th>` : ''}<th>Candidato</th>");
  s = troca(s, "return `<div class=\"rh-lista-wrap\"><table", "const barra = ed && prontos.length ? `<div class=\"rh-lista-barra\"><span>${prontos.length} pronto(s) para avançar</span><div class=\"spacer\"></div><span id=\"rh-sel-n\">${RH_SEL.size ? RH_SEL.size + ' selecionado(s)' : 'Marque os candidatos que quer avançar'}</span><button class=\"btn primary\" id=\"rh-avancar-sel\" ${RH_SEL.size ? '' : 'disabled'}>Avançar selecionados${RH_SEL.size ? ' (' + RH_SEL.size + ')' : ''} →</button></div>` : '';\n  return `${barra}<div class=\"rh-lista-wrap\"><table");
  s = troca(s, "async function rhMoverCardArrastado(id, etapa) {", `// Avança vários candidatos de uma vez: cada um vai para a PRÓXIMA etapa dele, um por vez. Quem o servidor recusar fica onde está
// e entra no resumo final — nada de modal de pendência no meio, porque são só cards que já estavam prontos.
async function rhAvancarSelecionados(cards, etapas) {
  const cod = etapas.map(e => e.cod);
  const alvo = cards.filter(a => RH_SEL.has(a.id)).map(a => ({ a, prox: cod[cod.indexOf(a.etapa) + 1] })).filter(x => x.prox);
  if (!alvo.length) return;
  if (!confirm('Avançar ' + alvo.length + ' candidato(s) para a próxima etapa?\\n\\n' + alvo.map(x => '• ' + x.a.colaborador_nome + ' → ' + (RH_ETAPA_NOME[x.prox] || x.prox)).join('\\n'))) return;
  const falhas = []; let ok = 0;
  for (const x of alvo) {
    try { await api('/api/rh/admissoes/' + x.a.id + '/mover', { method: 'POST', body: { etapa: x.prox } }); ok++; RH_SEL.delete(x.a.id); }
    catch (e) { falhas.push(x.a.colaborador_nome + ': ' + ((e.dados && e.dados.pendencias && e.dados.pendencias[0]) || e.message)); }
  }
  toast(falhas.length ? ok + ' avançaram; ' + falhas.length + ' não: ' + falhas.join(' | ') : ok + ' candidato(s) avançaram de etapa.');
  renderRH();
}

async function rhMoverCardArrastado(id, etapa) {`);
  s = troca(s, "  c.querySelectorAll('[data-avancar]')", `  const marcaTodos = c.querySelector('[data-sel-todos]');
  const atualizaSel = () => { const n = RH_SEL.size, bt = $('#rh-avancar-sel'); if (!bt) return;
    bt.disabled = !n; bt.textContent = 'Avançar selecionados' + (n ? ' (' + n + ')' : '') + ' →'; $('#rh-sel-n').textContent = n ? n + ' selecionado(s)' : 'Marque os candidatos que quer avançar'; };
  c.querySelectorAll('[data-sel]').forEach(x => x.onchange = () => { const id = Number(x.dataset.sel); x.checked ? RH_SEL.add(id) : RH_SEL.delete(id);
    if (marcaTodos) marcaTodos.checked = [...c.querySelectorAll('[data-sel]')].every(y => y.checked); atualizaSel(); });
  if (marcaTodos) marcaTodos.onchange = () => { c.querySelectorAll('[data-sel]').forEach(y => { y.checked = marcaTodos.checked; marcaTodos.checked ? RH_SEL.add(Number(y.dataset.sel)) : RH_SEL.delete(Number(y.dataset.sel)); }); atualizaSel(); };
  const btSel = $('#rh-avancar-sel'); if (btSel) btSel.onclick = () => rhAvancarSelecionados(cards, d.etapas);
  c.querySelectorAll('[data-avancar]')`);
  return s;
});
edita('public/styles.css', s => s.includes('.rh-lista-barra') ? s : s + `.rh-lista-barra { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 0 0 10px; padding: 10px 14px; border: 1px solid var(--line, #e3e8e4); border-radius: 12px; background: var(--verde-050, #e8f5ec); font-size: 13.5px; }
.rh-lista-barra .spacer { flex: 1; }
.rh-lista th.sel, .rh-lista td.sel { width: 34px; text-align: center; padding-left: 12px; }
`);
