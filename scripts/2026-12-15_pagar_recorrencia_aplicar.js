// Propósito: "Novo título a pagar" ganha a opção Repetir todo mês (série de 2 a 36 títulos: salário, aluguel, contabilidade…),
//            com ajuste para dia útil e mês na descrição. Cria os títulos de uma vez (API) e mostra a prévia no formulário.
// Entradas: api/index.js, public/app.js, src/recorrencia-titulos.js e os blocos scripts/2026-12-15_pagar_recorrencia_{api,form,salvar,previa}.txt.
// Saídas: api/index.js e public/app.js alterados (idempotente). Como executar: node scripts/2026-12-15_pagar_recorrencia_aplicar.js (raiz do repo)
const fs = require('fs');
const bloco = n => fs.readFileSync(`scripts/2026-12-15_pagar_recorrencia_${n}.txt`, 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, '');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };

edita('api/index.js', s => {
  if (s.includes('recorrencia-titulos')) return s;
  return troca(s, "app.post('/api/payables', requireAuth, requireEdit('pagar'), h(async (req, res) => {\n  const b = req.body, err = validateTitle(b);\n  if (err) return res.status(400).json({ error: err });\n  const pm = b.payment_method || null;", bloco('api'));
});
edita('public/app.js', s => {
  if (s.includes('p-rep-chk')) return s;
  s = troca(s, "    ${fld('p-notes', 'Observações', 'text', r.notes || '')}`,\n    [{ label: 'Cancelar', onClick: closeModal },\n     { label: isEdit ? 'Salvar alterações' : 'Criar título', cls: 'primary', onClick: async () => {", bloco('form'));
  s = troca(s, "          if (isEdit) await api('/api/payables/' + r.id, { method: 'PUT', body });\n          else await api('/api/payables', { method: 'POST', body });\n          closeModal(); toast(isEdit ? 'Título atualizado.' : 'Título criado.'); renderPagar();", bloco('salvar'));
  s = troca(s, "  rhLigarCampo('p-boleto', boletoFormatarLinha,", bloco('previa') + "\n  rhLigarCampo('p-boleto', boletoFormatarLinha,");
  return s;
});
console.log('ok');
