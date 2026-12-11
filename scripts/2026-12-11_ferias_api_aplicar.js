// Propósito: troca a seção "Férias" de api/index.js (do marcador "// ---- Férias ----" até "// ---- Benefícios ----") pelo bloco novo com programação, comprovante do Flash, pagamento e custo;
//            registra as rotas novas no log de auditoria e o tipo 'ferias_comprovante' no dossiê (opcional, não gera pendência).
// Entradas: api/index.js e scripts/2026-12-11_ferias_api_bloco.txt. Saídas: api/index.js alterado. Execução: node scripts/2026-12-11_ferias_api_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 70)); return s.replace(a, () => b); };
const bloco = fs.readFileSync('scripts/2026-12-11_ferias_api_bloco.txt', 'utf8').replace(/\r\n/g, '\n');

edita('api/index.js', s => {
  const a = s.indexOf('// ---- Férias ----\n'), b = s.indexOf('// ---- Benefícios ----\n');
  if (a < 0 || b < 0 || b < a) throw new Error('marcadores da seção Férias não encontrados');
  s = s.slice(0, a) + bloco + s.slice(b);
  s = troca(s, "  'DELETE /api/rh/dependentes/:id':",
`  'POST /api/rh/ferias/periodos/:id/gozos': req => \`Programou férias (\${req.body.inicio} a \${req.body.fim}) no período ID \${req.params.id}\`,
  'PUT /api/rh/ferias/gozos/:id': req => \`Atualizou a programação de férias ID \${req.params.id} (\${Object.keys(req.body || {}).join(', ')})\`,
  'POST /api/rh/ferias/gozos/:id/cancelar': req => \`CANCELOU a programação de férias ID \${req.params.id} — \${req.body.motivo}\`,
  'DELETE /api/rh/ferias/gozos/:id': req => \`Excluiu o registro de férias ID \${req.params.id}\`,
  'POST /api/rh/ferias/comprovantes/aplicar': (req, body) => \`Importou comprovante de férias do Flash (\${req.body.acao}) — \${req.body.dados && req.body.dados.nome}, \${req.body.dados && req.body.dados.inicio} a \${req.body.dados && req.body.dados.fim}\${body && body.id ? \` (registro \${body.id})\` : ''}\`,
  'DELETE /api/rh/dependentes/:id':`);
  s = troca(s, "  { cod: 'termo_equipamento',    nome: 'Termo de entrega de equipamento',     obrigatorio: false },",
`  { cod: 'termo_equipamento',    nome: 'Termo de entrega de equipamento',     obrigatorio: false },
  { cod: 'ferias_comprovante',   nome: 'Comprovante de férias (Flash)',       obrigatorio: false },`);
  return s;
});
console.log('ok');
