// Propósito: os avisos "tem valor de home office mas o modelo/regime não recebe" passam a olhar o valor digitado no vínculo (ho_cadastro), não o do catálogo (que todos têm).
// Entradas: src/beneficios-mensal.js. Saídas: o mesmo arquivo alterado. Como executar: node scripts/2026-12-14_beneficios_catalogo_avisos.js
const fs = require('fs'); let s = fs.readFileSync('src/beneficios-mensal.js', 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const troca = (a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 60)); s = s.replace(a, () => b); };
troca("  if (ho > 0 && remoto && confianca)", "  const hoVinculo = v.ho_cadastro != null ? v.ho_cadastro : ho;   // o que está digitado no vínculo (o cálculo usa o da aba Benefícios)\n  if (hoVinculo > 0 && remoto && confianca)");
troca("  else if (ho > 0 && modelo === 'presencial')", "  else if (hoVinculo > 0 && modelo === 'presencial')");
fs.writeFileSync('src/beneficios-mensal.js', crlf ? s.replace(/\n/g, '\r\n') : s); console.log('ok');
