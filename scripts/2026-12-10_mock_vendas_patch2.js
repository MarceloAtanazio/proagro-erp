// Propósito: estende o mock local (scripts/2026-12-08_mock_orcamento_subcategorias.js): a rota de vendas realizadas guarda o detalhe mensal e uma rota /__xlsx serve a planilha indicada em process.env.XLSX (só para o teste visual).
// Entradas: o arquivo do mock. Saídas: o mesmo arquivo alterado. Execução: node scripts/2026-12-10_mock_vendas_patch2.js
const fs = require('fs');
const f = 'scripts/2026-12-08_mock_orcamento_subcategorias.js';
let s = fs.readFileSync(f, 'utf8');
if (s.includes('__xlsx')) { console.log('já aplicado'); process.exit(0); }
const a = 'vendas_realizadas:b.valor,vendas_realizadas_ate:b.valor==null?null:b.ate}';
if (!s.includes(a)) throw new Error('trecho da rota de vendas não encontrado');
s = s.replace(a, () => 'vendas_realizadas:b.valor,vendas_realizadas_ate:b.valor==null?null:b.ate,vendas_meses:b.meses||null,vendas_realizadas_qtd:b.qtd||null,vendas_realizadas_fonte:b.fonte||null}');
const ini = 'if((m=u.match(/^\\/api\\/budgets\\/(\\d+)\\/bp\\/vendas-realizadas$/))){';
if (!s.includes(ini)) throw new Error('início da rota de vendas não encontrado');
s = s.replace(ini, () => "if(u==='/api/__xlsx'){ r.writeHead(200,{'Content-Type':'application/octet-stream'}); return r.end(require('fs').readFileSync(process.env.XLSX)); }\n  " + ini);
fs.writeFileSync(f, s);
console.log('ok');
