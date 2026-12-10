// Propósito: servidor local de teste (mock da API) para a tela de Orçamento com detalhamento de Viáticos. Não toca em produção.
// Entradas: argumento = pasta public. Saídas: servidor em http://localhost:8766.
// Como executar: node scripts/2026-12-08_mock_orcamento_subcategorias.js public
// servidor de teste local: serve public/ e simula a API do orcamento (nao toca em nada de producao)
const http=require('http'),fs=require('fs'),path=require('path');
const root=process.argv[2];
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.ico':'image/x-icon'};
const cats={despesa:['Aluguel','Condomínio','Folha de Pagamento','Viáticos','Tecnologia','Água','Marketing'],receita:['Receitas Financeiras','Serviços'],fornecedor:['Geral']};
const subsDb=[]; const budgets=[]; const bps={};
const add=(year,type,category,cc,vals)=>vals.forEach((v,i)=>budgets.push({year,month:i+1,type,category,cost_center:cc,amount:v}));
for (const y of [2026,2027]) {
  add(y,'receita','Receitas Financeiras','',Array(12).fill(210000));
  add(y,'receita','Serviços','Comercial',[80000,82000,85000,90000,90000,95000,95000,98000,100000,100000,105000,120000]);
  add(y,'despesa','Aluguel','Infraestrutura/Facilities',Array(12).fill(9075));
  add(y,'despesa','Condomínio','Infraestrutura/Facilities',Array(12).fill(4800));
  add(y,'despesa','Folha de Pagamento','Comercial',Array(12).fill(120000));
  add(y,'despesa','Folha de Pagamento','Administrativo',Array(12).fill(60000));
  add(y,'despesa','Viáticos','Comercial',[20000,25000,30000,22000,18000,25000,30000,28000,26000,24000,22000,35000]);
  add(y,'despesa','Tecnologia','',[0,0,5000,0,0,5000,0,0,5000,0,0,5000]);
}
const actuals={receitas:[],despesas:[],viaticos:{categoria:'Viáticos',comprovado:0,reembolsado:3000,repassado:0,categoria_repasse:'Repasse de Viáticos',por_categoria:[],aguardando_comprovacao:{solicitacoes:0,valor_liberado:0}}};
for(let m=1;m<=12;m++){actuals.receitas.push({month:m,category:'Receitas Financeiras',total:200000+m*500});actuals.viaticos.por_categoria.push({month:m,categoria:'alimentacao',total:5000},{month:m,categoria:'hospedagem',total:9000},{month:m,categoria:'pedagio',total:1000}); actuals.despesas.push({month:m,category:'Viáticos',total:15000+(m==12?3000:0)},{month:m,category:'Aluguel',total:9075},{month:m,category:'Folha de Pagamento',total:170000+m*1000},{month:m,category:'Marketing',total:3000});}
const json=(r,o,c=200)=>{r.statusCode=c;r.setHeader('Content-Type','application/json');r.end(JSON.stringify(o));};
http.createServer((q,r)=>{
  const u=decodeURIComponent(q.url.split('?')[0]);
  if(u.startsWith('/api/')){
    let body='';q.on('data',d=>body+=d);q.on('end',()=>{
      if(u==='/api/auth/me') return json(r,{user:{id:1,name:'Teste',email:'t@t',role:'admin',permissions:{}}});
      if(u==='/api/settings') return json(r,{categories:cats,costCenters:['Comercial','Administrativo','Infraestrutura/Facilities','RH']});
      let m;
      if((m=u.match(/^\/api\/budgets\/(\d+)\/subs$/))){ if(q.method==='GET') return json(r,subsDb.filter(x=>x.year==m[1])); const b=JSON.parse(body||'{}'); console.log('POST subs',JSON.stringify(b).slice(0,200)); for(let i=subsDb.length-1;i>=0;i--){const x=subsDb[i]; if(x.year==m[1]&&x.category==b.category&&x.cost_center==(b.cost_center||'')) subsDb.splice(i,1);} (b.subs||[]).forEach(sb=>sb.valores.forEach((v,i)=>subsDb.push({year:+m[1],type:'despesa',category:b.category,cost_center:b.cost_center||'',sub:sb.sub,month:i+1,amount:v}))); if((b.subs||[]).length) for(let k=1;k<=12;k++){const tot=b.subs.reduce((q,sb)=>q+sb.valores[k-1],0); const bb=budgets.find(x=>x.year==m[1]&&x.month==k&&x.type=='despesa'&&x.category==b.category&&x.cost_center==(b.cost_center||'')); if(bb) bb.amount=tot;} return json(r,{ok:true}); }
      if(u==='/api/__xlsx'){ r.writeHead(200,{'Content-Type':'application/octet-stream'}); return r.end(require('fs').readFileSync(process.env.XLSX)); }
  if((m=u.match(/^\/api\/budgets\/(\d+)\/bp\/vendas-realizadas$/))){ const b=JSON.parse(body||'{}'); console.log('PUT vendas',m[1],JSON.stringify(b)); bps[m[1]]={...(bps[m[1]]||{year:+m[1],vendas_previstas:36960000,meta_pct:8,observacao:null}),vendas_realizadas:b.valor,vendas_realizadas_ate:b.valor==null?null:b.ate,vendas_meses:b.meses||null,vendas_realizadas_qtd:b.qtd||null,vendas_realizadas_fonte:b.fonte||null}; return json(r,{ok:true}); }
  if((m=u.match(/^\/api\/budgets\/(\d+)\/bp$/))){ if(q.method==='GET') return json(r,bps[m[1]]||{year:+m[1],vendas_previstas:null,meta_pct:8,observacao:null,updated_at:null}); const b=JSON.parse(body||'{}'); console.log('PUT bp',m[1],JSON.stringify(b)); bps[m[1]]={year:+m[1],...b,updated_at:new Date().toISOString()}; return json(r,{ok:true}); }
      if((m=u.match(/^\/api\/budgets\/(\d+)$/))){ if(q.method==='GET') return json(r,budgets.filter(b=>b.year==m[1]));
        const items=JSON.parse(body||'{}').items||[]; console.log('POST budgets',m[1],items.length); items.forEach(it=>{const b=budgets.find(x=>x.year==m[1]&&x.month==it.month&&x.type==it.type&&x.category==it.category&&x.cost_center==it.cost_center); if(b)b.amount=it.amount; else budgets.push({year:+m[1],...it});}); return json(r,{ok:true}); }
      if(u.match(/^\/api\/budgets\/\d+\/(line|category)$/)){const b=JSON.parse(body||'{}');console.log('DELETE',u,JSON.stringify(b));for(let i=budgets.length-1;i>=0;i--){const x=budgets[i];if(x.type==b.type&&x.category==b.category&&(u.endsWith('category')||x.cost_center==(b.cost_center||'')))budgets.splice(i,1);}return json(r,{ok:true});}
      if(u.startsWith('/api/reports/dre/')){const rec=[],desp=[],orc=[];for(let m=1;m<=12;m++){rec.push({month:m,category:'Serviços',total:300000+m*1000});desp.push({month:m,category:'Aluguel',total:9075},{month:m,category:'Folha de Pagamento',total:170000+m*1000});orc.push({month:m,category:'Aluguel',total:9000},{month:m,category:'Folha de Pagamento',total:175000});}return json(r,{ano:+u.split('/').pop(),regime:'competencia',hoje:'2026-12-02',mesAtual:12,atual:{rec,desp},anterior:{rec:[],desp:[]},orcado:{rec:[],desp:orc},posicao:{saldoCaixa:500000,receber30:1,pagar30:1,pagarVencido:0,receberVencido:0},clientes:[],fornecedores:[]});}
      if(u.startsWith('/api/reports/actuals/')) return json(r,actuals);
      return json(r,u.includes('company')?{}:[]);
    }); return;
  }
  const f=path.join(root,u==='/'?'index.html':u);
  fs.readFile(f,(e,d)=>{ if(e){r.statusCode=404;return r.end('x');} r.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream'); r.end(d); });
}).listen(8766,()=>console.log('mock em 8766'));
