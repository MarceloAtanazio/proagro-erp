// Propósito: arruma o layout do caução no formulário de aluguel (título quebrado, texto largo): o caução entra na mesma linha de locadora, diária e nº de diárias
//            (título curto "Caução (R$)") e as explicações viram uma única nota curta abaixo da linha.
// Entradas: public/app.js, public/styles.css. Saídas: os mesmos arquivos alterados (idempotente). Como executar: node scripts/2026-12-15_viaticos_aluguel_caucao_layout.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 90)); return s.replace(a, () => b); };
edita('public/app.js', s => {
  if (s.includes('via-aluguel-nota')) return s;
  const ini = s.indexOf("          ${fld(`al-dias-${i}`, 'Nº de diárias'");
  const fim = s.indexOf("        ${temBase ? `<label class=\"check-chip\"");
  if (ini < 0 || fim < 0) throw new Error('bloco do caução não encontrado');
  const novo = "          ${fld(`al-dias-${i}`, 'Nº de diárias', 'number', a.dias || 1, 'min=\"1\"' + ro)}\n" +
    "          <div class=\"field\"><label for=\"al-caucao-${i}\" style=\"white-space:nowrap\">🔒 Caução (R$)</label><input id=\"al-caucao-${i}\" type=\"text\" inputmode=\"decimal\" placeholder=\"0,00\" value=\"${esc(a.caucao_valor || '')}\"${ro}></div>\n" +
    "        </div>\n" +
    "        <p class=\"hint via-aluguel-nota\">${travaDir ? '🔒 Diária, nº de diárias e caução vêm do Direcionador de mobilidade e não podem ser alterados aqui. ' : ''}Caução: valor bloqueado ou pago na retirada e devolvido pela locadora depois.</p>\n";
  return s.slice(0, ini) + novo + s.slice(fim);
});
edita('public/styles.css', s => s.includes('.via-aluguel-nota') ? s : s + '.via-aluguel-nota { margin: -6px 0 12px; font-size: 12px; line-height: 1.45; }\n');
console.log('ok');
