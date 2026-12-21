// Propósito: permite DESFAZER a decisão (aprovar/reprovar) sobre um excesso da TUD numa OT de viáticos, voltando-o a "pendente de análise" — caso de clique sem querer (OT 229).
// Entradas: api/index.js (rota excesso-status + rótulo da auditoria) e public/app.js (alertas de excesso da OT). Saídas: ambos alterados (idempotente). Como executar: node scripts/2026-12-21_viaticos_desfazer_decisao_excesso.js
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = fn(s.replace(/\r\n/g, '\n')); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };
edita('api/index.js', s => {
  if (s.includes("'pendente'].includes(status)")) return s;
  s = troca(s, "if (!chave || !['aprovado', 'reprovado'].includes(status)) return res.status(400)", "if (!chave || !['aprovado', 'reprovado', 'pendente'].includes(status)) return res.status(400)");
  s = troca(s, "  atual[chave] = status;\n", "  if (status === 'pendente') delete atual[chave]; else atual[chave] = status;   // 'pendente' = desfazer a decisão: volta a aguardar análise\n");
  s = troca(s, "  } else {\n    delete valores[chave];\n  }\n  await query('UPDATE erp_viaticos_solicitacoes SET excessos_status=$1",
               "  } else {\n    delete valores[chave];   // aprovado ou desfeito: sem valor guardado\n  }\n  await query('UPDATE erp_viaticos_solicitacoes SET excessos_status=$1");
  s = troca(s, "`${req.body.status === 'aprovado' ? 'Aprovou' : 'Reprovou'} o excesso da TUD", "`${req.body.status === 'aprovado' ? 'Aprovou' : req.body.status === 'pendente' ? 'Desfez a decisão sobre' : 'Reprovou'} o excesso da TUD");
  return s;
});
edita('public/app.js', s => {
  if (s.includes('data-desfazer-exc')) return s;
  const btn = "${somenteLeitura ? '' : ` <button class=\"btn sm\" data-desfazer-exc=\"${ex.chave}\" type=\"button\" style=\"margin-left:8px\" title=\"Volta este excesso para aguardando análise\">Desfazer</button>`}";
  s = troca(s, "alertBlocks.push(`<div class=\"alert-item ok\">✅ Aprovado (excesso de ${brl(ex.valor)}): ${ex.msg}</div>`);", "alertBlocks.push(`<div class=\"alert-item ok\">✅ Aprovado (excesso de ${brl(ex.valor)}): ${ex.msg}" + btn + "</div>`);");
  s = troca(s, " — vira pendência a descontar na próxima OT do colaborador.' : ''}</div>`);", " — vira pendência a descontar na próxima OT do colaborador.' : ''}" + btn + "</div>`);");
  s = troca(s, "  document.querySelectorAll('[data-aprovar]').forEach(b => b.onclick = async () => {",
    "  document.querySelectorAll('[data-desfazer-exc]').forEach(b => b.onclick = async () => {\n    try { await api(`/api/viaticos/solicitacoes/${id}/excesso-status`, { method: 'POST', body: { chave: b.dataset.desfazerExc, status: 'pendente' } }); toast('Decisão desfeita: o excesso voltou a aguardar análise.'); viewSolicitacao(id); }\n    catch (e) { toast(e.message); }\n  });\n  document.querySelectorAll('[data-aprovar]').forEach(b => b.onclick = async () => {");
  return s;
});
console.log('ok');
