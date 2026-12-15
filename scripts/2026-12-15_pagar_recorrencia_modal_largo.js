// Propósito: alarga o modal "Novo título a pagar" (900px) para o bloco "Repetir todo mês" não quebrar os textos.
// Entradas: public/app.js, public/styles.css. Saídas: os mesmos arquivos alterados (idempotente). Como executar: node scripts/2026-12-15_pagar_recorrencia_modal_largo.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };
edita('public/app.js', s => {
  if (s.includes("}}]);\n  rhLigarCampo('p-boleto'") === false && s.includes('{ wide: !isEdit }')) return s;
  return troca(s, "          closeModal(); toast(isEdit ? 'Título atualizado.' : criados > 1 ? criados + ' títulos criados.' : 'Título criado.'); renderPagar();\n        } catch (e) { modalError(e.message); }\n     }}]);", "          closeModal(); toast(isEdit ? 'Título atualizado.' : criados > 1 ? criados + ' títulos criados.' : 'Título criado.'); renderPagar();\n        } catch (e) { modalError(e.message); }\n     }}], { wide: !isEdit });");
});
edita('public/styles.css', s => s.includes('.p-rep-box label') ? s : s + '.p-rep-box .form-row { gap: 16px; }\n.p-rep-box label { white-space: nowrap; }\n.p-rep-box .p-rep-chk { flex-wrap: wrap; white-space: normal; }\n');
console.log('ok');
