// Propósito: no modo "Carro" (beta), quando o carro locado é a opção, a diária, o nº de diárias e o caução do aluguel vêm do Direcionador e ficam travados (somente leitura);
//            o botão de adicionar/remover aluguel some (um único aluguel, alimentado pelo Direcionador).
// Entradas: public/app.js, public/styles.css. Saídas: os mesmos arquivos alterados (idempotente). Como executar: node scripts/2026-12-15_viaticos_aluguel_travado_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 90)); return s.replace(a, () => b); };
edita('public/app.js', s => {
  if (s.includes('travaDir')) return s;
  s = troca(s, "  if (!w.transporte.aluguel_carro) { box.innerHTML = ''; return; }\n  // Retirada/devolução por Estado", "  if (!w.transporte.aluguel_carro) { box.innerHTML = ''; return; }\n  // Modo \"Carro\" (beta): diária, nº de diárias e caução vêm do Direcionador de mobilidade e não podem ser alterados aqui.\n  const travaDir = typeof viaDirecionadorAtivo === 'function' && viaDirecionadorAtivo() && !!(w.dm && w.dm.carro);\n  const ro = travaDir ? ' readonly title=\"Preenchido pelo Direcionador de mobilidade\"' : '';\n  // Retirada/devolução por Estado");
  s = troca(s, "placeholder=\"0,00\" value=\"${esc(a.valor_diaria || '')}\">", "placeholder=\"0,00\" value=\"${esc(a.valor_diaria || '')}\"${ro}>");
  s = troca(s, "'Nº de diárias', 'number', a.dias || 1, 'min=\"1\"')", "'Nº de diárias', 'number', a.dias || 1, 'min=\"1\"' + ro)");
  s = troca(s, "value=\"${esc(a.caucao_valor || '')}\"></div>", "value=\"${esc(a.caucao_valor || '')}\"${ro}></div>");
  s = troca(s, "Informe à parte da diária.</p>", "Informe à parte da diária.${travaDir ? '<br>🔒 Diária, nº de diárias e caução vêm do Direcionador de mobilidade e não podem ser alterados aqui.' : ''}</p>");
  s = troca(s, "<button class=\"btn sm danger-ghost\" data-rmaluguel=\"${i}\" type=\"button\">Remover aluguel</button>", "${travaDir ? '' : `<button class=\"btn sm danger-ghost\" data-rmaluguel=\"${i}\" type=\"button\">Remover aluguel</button>`}");
  s = troca(s, "<button class=\"btn\" id=\"w3-add-aluguel\" type=\"button\">+ Adicionar aluguel</button>", "<button class=\"btn\" id=\"w3-add-aluguel\" type=\"button\"${travaDir ? ' style=\"display:none\"' : ''}>+ Adicionar aluguel</button>");
  return s;
});
edita('public/styles.css', s => s.includes('.via-item-row input[readonly]') ? s : s + '.via-item-row input[readonly] { background: #eef2ef; color: var(--muted, #5d6b63); cursor: not-allowed; }\n');
console.log('ok');
