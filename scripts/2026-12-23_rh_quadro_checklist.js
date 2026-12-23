// Propósito: RH › Quadro de admissão: segunda visualização "Checklist" (uma linha por candidato, uma coluna por etapa com ✔/●/○,
//   pendências da etapa atual e botão Avançar), com alternância Quadro/Checklist lembrada no navegador (localStorage 'rh_quadro_modo').
// Entradas: public/app.js, public/styles.css. Saídas: os mesmos arquivos alterados (idempotente, preserva CRLF).
// Como executar: node scripts/2026-12-23_rh_quadro_checklist.js
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); if (crlf) s = s.replace(/\r\n/g, '\n'); const n = fn(s); if (n === s) return console.log('sem mudança em', f); fs.writeFileSync(f, crlf ? n.replace(/\n/g, '\r\n') : n); console.log('ok', f); }
function troca(s, a, b) { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 60)); return s.replace(a, () => b); }
edita('public/app.js', s => {
  if (s.includes('RH_QUADRO_MODO')) return s;
  s = troca(s, "let RH_QUADRO_VAGA = '';\n", `let RH_QUADRO_VAGA = '';
// Duas formas de olhar o mesmo quadro: 'kanban' (colunas) ou 'lista' (checklist: uma linha por candidato). Fica lembrada neste navegador.
let RH_QUADRO_MODO = (() => { try { return localStorage.getItem('rh_quadro_modo') === 'lista' ? 'lista' : 'kanban'; } catch (_) { return 'kanban'; } })();

// Checklist do quadro: cada candidato numa linha, cada etapa numa coluna (✔ feita · ● é a etapa atual · ○ ainda não chegou).
// Na etapa atual mostra o que falta para avançar e, estando tudo certo, o botão Avançar (mesmo "mover" do arrasto do Kanban).
function rhQuadroChecklist(cards, etapas, ed) {
  if (!cards.length) return '';
  const cod = etapas.map(e => e.cod);
  const cab = etapas.map(e => \`<th class="et" title="\${esc(e.nome)}"><span>\${RH_ETAPA_ICONE[e.cod] || ''}</span><small>\${esc(e.nome)}</small></th>\`).join('');
  const linhas = cards.map(a => {
    const i = cod.indexOf(a.etapa), prox = cod[i + 1];
    const cargo = [a.cargo_pretendido, a.nivel_pretendido ? ({ junior: 'Jr.', pleno: 'Pl.', senior: 'Sr.' }[a.nivel_pretendido] || a.nivel_pretendido) : ''].filter(Boolean).join(' ');
    const cel = etapas.map((e, k) => k < i ? '<td class="c ok" title="Etapa concluída">✔</td>'
      : k === i ? \`<td class="c atual \${a.liberado ? 'pronto' : 'falta'}" title="Etapa atual: \${esc(e.nome)}\${a.liberado ? ' — pronta para avançar' : ' — ' + a.pendencias.length + ' pendência(s)'}">\${a.liberado ? '✔' : '●'}</td>\`
      : '<td class="c nao" title="Ainda não chegou">○</td>').join('');
    const pend = a.liberado ? '<span class="lib">Tudo certo para avançar</span>'
      : \`<ul>\${a.pendencias.slice(0, 2).map(p => \`<li>\${esc(p)}</li>\`).join('')}</ul>\${a.pendencias.length > 2 ? \`<small class="mais" title="\${esc(a.pendencias.slice(2).join(' • '))}">+\${a.pendencias.length - 2} pendência(s)</small>\` : ''}\`;
    const acao = ed && a.liberado && prox ? \`<button class="btn sm primary" data-avancar="\${a.id}:\${prox}">Avançar →</button>\` : '';
    return \`<tr>
      <td class="nome"><button class="rh-link" data-card="\${a.id}"><b>\${esc(a.colaborador_nome)}</b></button>
        <small>\${esc(cargo || '—')}\${a.admissao_prevista ? ' · admissão ' + rhData(a.admissao_prevista) : ''}</small></td>
      \${cel}<td class="pend">\${pend}</td><td class="acao">\${acao}<button class="btn sm" data-card="\${a.id}">Abrir</button></td></tr>\`;
  }).join('');
  return \`<div class="rh-lista-wrap"><table class="rh-lista"><thead><tr><th>Candidato</th>\${cab}<th>Falta para avançar</th><th></th></tr></thead><tbody>\${linhas}</tbody></table></div>\`;
}
`);
  s = troca(s, `      <select id="rh-filtro-vaga">`, `      <div class="rh-modo" role="group" aria-label="Forma de visualização">
        <button type="button" class="\${RH_QUADRO_MODO === 'kanban' ? 'on' : ''}" data-modo="kanban">▦ Quadro</button>
        <button type="button" class="\${RH_QUADRO_MODO === 'lista' ? 'on' : ''}" data-modo="lista">☰ Checklist</button>
      </div>
      <select id="rh-filtro-vaga">`);
  s = troca(s, "    ${encerrados ? rhTabelaEncerrados(cards) : `\n    <div class=\"rh-kanban\">", "    ${encerrados ? rhTabelaEncerrados(cards) : RH_QUADRO_MODO === 'lista' ? rhQuadroChecklist(cards, d.etapas, ed) + vazioQuadro() : `\n    <div class=\"rh-kanban\">");
  // a mensagem de "vazio" vira função para servir às duas vistas (texto original preservado, só muda a moldura)
  const ini = s.indexOf("    ${cards.length ? '' : `<div class=\"rh-vazio\">"), fim = s.indexOf("`}`}`;", ini);
  if (ini < 0 || fim < 0) throw new Error('bloco vazio não encontrado');
  const interno = s.slice(ini + "    ${cards.length ? '' : ".length, fim + 1);      // o template do <div class="rh-vazio">…</div>, com crases
  s = s.slice(0, ini) + "    ${vazioQuadro()}`}`;" + s.slice(fim + 6);
  s = troca(s, "  c.innerHTML = rhAbasTopo() + `\n    <div class=\"rh-quadro-topo\">", "  const vazioQuadro = () => cards.length ? '' : " + interno + ";\n  c.innerHTML = rhAbasTopo() + `\n    <div class=\"rh-quadro-topo\">");
  s = troca(s, "  $('#rh-vista').onchange", `  c.querySelectorAll('[data-modo]').forEach(b => b.onclick = () => {
    RH_QUADRO_MODO = b.dataset.modo; try { localStorage.setItem('rh_quadro_modo', RH_QUADRO_MODO); } catch (_) {}
    renderRH();
  });
  c.querySelectorAll('[data-avancar]').forEach(b => b.onclick = e => { e.stopPropagation(); const [id, et] = b.dataset.avancar.split(':'); rhMoverCardArrastado(Number(id), et); });
  $('#rh-vista').onchange`);
  return s;
});
edita('public/styles.css', s => s.includes('.rh-lista') ? s : s + `
/* RH › Quadro de admissão › visualização Checklist */
.rh-modo { display: inline-flex; border: 1px solid var(--line, #d5dcd7); border-radius: 10px; overflow: hidden; }
.rh-modo button { border: 0; background: transparent; padding: 8px 12px; font: inherit; font-size: 13px; cursor: pointer; color: var(--muted, #6b7a71); }
.rh-modo button.on { background: var(--verde-050, #e8f5ec); color: var(--verde-700, #0a7d44); font-weight: 600; }
.rh-lista-wrap { overflow-x: auto; border: 1px solid var(--line, #e3e8e4); border-radius: 12px; background: var(--card, #fff); }
.rh-lista { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.rh-lista th { text-align: left; font-size: 11.5px; letter-spacing: .04em; color: var(--muted, #6b7a71); padding: 10px 8px; border-bottom: 1px solid var(--line, #e3e8e4); font-weight: 600; }
.rh-lista th.et { text-align: center; width: 54px; } .rh-lista th.et small { display: block; font-size: 9.5px; font-weight: 500; letter-spacing: 0; line-height: 1.1; }
.rh-lista td { padding: 9px 8px; border-bottom: 1px solid var(--line, #eef1ee); vertical-align: middle; }
.rh-lista tr:last-child td { border-bottom: 0; }
.rh-lista td.nome small { display: block; color: var(--muted, #6b7a71); margin-top: 2px; }
.rh-lista td.nome .rh-link { padding: 0; text-align: left; }
.rh-lista td.c { text-align: center; font-size: 16px; }
.rh-lista td.c.ok { color: var(--verde-700, #0a7d44); } .rh-lista td.c.nao { color: #c3cbc6; }
.rh-lista td.c.atual { background: #fdf6e3; color: #b7791f; } .rh-lista td.c.atual.pronto { background: var(--verde-050, #e8f5ec); color: var(--verde-700, #0a7d44); font-weight: 700; }
.rh-lista td.pend { min-width: 220px; max-width: 360px; } .rh-lista td.pend ul { margin: 0; padding-left: 16px; color: var(--danger, #a3281d); }
.rh-lista td.pend .lib { color: var(--verde-700, #0a7d44); font-weight: 600; } .rh-lista td.pend .mais { color: var(--muted, #6b7a71); cursor: help; }
.rh-lista td.acao { white-space: nowrap; text-align: right; } .rh-lista td.acao .btn { margin-left: 6px; }
`);
