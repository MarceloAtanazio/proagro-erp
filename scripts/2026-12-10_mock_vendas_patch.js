// Propósito: acrescenta ao mock local (scripts/2026-12-08_mock_orcamento_subcategorias.js) a rota PUT /api/budgets/:ano/bp/vendas-realizadas, para teste visual.
// Entradas: o arquivo do mock. Saídas: o mesmo arquivo alterado. Execução: node scripts/2026-12-10_mock_vendas_patch.js
const fs = require('fs');
const f = 'scripts/2026-12-08_mock_orcamento_subcategorias.js';
let s = fs.readFileSync(f, 'utf8');
if (s.includes('vendas-realizadas')) { console.log('já aplicado'); process.exit(0); }
// no arquivo do mock as barras invertidas aparecem duplicadas (\)
const alvo = String.raw`if((m=u.match(/^\/api\/budgets\/(\d+)\/bp$/))){`;
if (!s.includes(alvo)) throw new Error('alvo não encontrado');
const novo = String.raw`if((m=u.match(/^\/api\/budgets\/(\d+)\/bp\/vendas-realizadas$/))){ const b=JSON.parse(body||'{}'); console.log('PUT vendas',m[1],JSON.stringify(b)); bps[m[1]]={...(bps[m[1]]||{year:+m[1],vendas_previstas:36960000,meta_pct:8,observacao:null}),vendas_realizadas:b.valor,vendas_realizadas_ate:b.valor==null?null:b.ate}; return json(r,{ok:true}); }
  `;
s = s.replace(alvo, () => novo + alvo);
fs.writeFileSync(f, s);
console.log('ok');
