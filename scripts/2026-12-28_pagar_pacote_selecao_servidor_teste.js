// Propósito: servidor LOCAL de teste da tela Contas a Pagar, com dados 100% fictícios e em memória. Serve a pasta public/ e responde só às
//   rotas que essa tela usa. Não lê .env, não abre conexão com banco e não toca em produção. O lote do Santander usa o módulo real
//   (src/lote-santander.js) e repete a regra da rota: recusa quando nenhum título está completo e marca os incluídos como enviados.
// Entradas: porta (argv[2], padrão 4173). Saídas: http://127.0.0.1:<porta>/#pagar ; GET /__chamadas lista os POST recebidos.
// Como executar: node scripts/2026-12-28_pagar_pacote_selecao_servidor_teste.js 4173   (Ctrl+C encerra)
//   Também exporta criar() para o teste automático (2026-12-28_testa_pagar_pacote_selecao.js).
const http = require('http'), fs = require('fs'), path = require('path');
const { montarLote } = require('../src/lote-santander');
const PUBLICO = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon' };

function criar() {
  const iso = dias => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + dias); return d.toLocaleDateString('en-CA'); };
  const f = (nome, doc, extra) => Object.assign({ supplier_name: nome, supplier_doc: doc }, extra);
  const LIMPEZA = f('Limpeza Fictícia LTDA', '11222333000181'), IMOVEL = f('Locador Fictício', '11144477735'), CLIMA = f('Clima Fictício LTDA', '11222333000181');
  const PESSOA = f('Pessoa Fictícia Um', '11144477735'), BANCO = f('Transportes Fictícios LTDA', '11222333000181', { supplier_banco_numero: '341', supplier_agencia: '0001', supplier_conta: '12345-6' });
  const t = (id, dias, description, forn, amount, payment_method, extra) => Object.assign({ id, due_date: iso(dias), description, amount, payment_method, status: 'pendente', category: 'Outros', cost_center: 'Administrativo',
    document: '', payment_date: null, enviado_tesouraria_em: null, aprovacao_count: 0, comprovante_count: 0, attachment_count: 0, reconciled: false, pix_key: '', boleto_line: '' }, forn, extra);
  const rows = [
    t(901, -2, 'Serviço de limpeza (teste)', LIMPEZA, 1140, null, { aprovacao_count: 1, attachment_count: 2 }),
    t(902, 0, 'Aluguel (teste)', IMOVEL, 9075, null, { aprovacao_count: 1, attachment_count: 1 }),
    t(903, 2, 'Mensalidade (teste)', CLIMA, 7400, 'pix', { pix_key: 'pix@exemplo.com', enviado_tesouraria_em: iso(-1) + 'T12:00:00Z', aprovacao_count: 1, attachment_count: 1 }),
    t(904, 2, 'Rescisão (teste)', PESSOA, 557.6, 'pix', { pix_key: '111.444.777-35', aprovacao_count: 1, attachment_count: 1 }),
    t(905, 2, 'Frete (teste)', BANCO, 2500, 'transferencia'),
    t(906, 3, 'Internet (teste)', CLIMA, 321.09, 'boleto', { boleto_line: '23793381286000000012345000000400185870000032109', attachment_count: 1 }),
    t(907, 3, 'Consultoria (teste)', PESSOA, 1500, 'pix', { pix_key: '' }),
    ...Array.from({ length: 12 }, (_, i) => t(908 + i, 2 + (i % 3), 'Salário (teste ' + (i + 1) + ')', PESSOA, 8000 + i, 'pix', { pix_key: '111.444.777-35' })),
    t(930, -10, 'Conta já paga (teste)', CLIMA, 99.9, 'pix', { status: 'pago', payment_date: iso(-9) })
  ];
  const anexos = [
    { id: 1, payable_id: 901, kind: 'boleto', file_name: 'boleto limpeza.pdf' },
    { id: 2, payable_id: 901, kind: 'aprovacao', file_name: 'Aprovação diretoria A.pdf' },
    { id: 2, payable_id: 902, kind: 'aprovacao', file_name: 'Aprovação diretoria A.pdf' },   // compartilhada
    { id: 3, payable_id: 903, kind: 'aprovacao', file_name: 'Aprovação diretoria B.pdf' },
    { id: 3, payable_id: 904, kind: 'aprovacao', file_name: 'Aprovação diretoria B.pdf' },
    { id: 4, payable_id: 906, kind: 'boleto', file_name: 'boleto internet.pdf' }
  ];
  const chamadas = [];

  // devolve { status, json }
  function api(metodo, rota, corpo) {
    if (metodo !== 'GET') chamadas.push({ rota, corpo: corpo || {} });
    const ids = ((corpo && corpo.ids) || []).map(Number);
    if (rota === '/api/auth/me') return { status: 200, json: { user: { id: 1, name: 'Usuário de Teste', email: 'teste@exemplo.com', role: 'admin', is_super: true, permissions: {} } } };
    if (rota === '/api/settings') return { status: 200, json: { categories: { despesa: ['Outros'], receita: ['Outros'], fornecedor: ['Outros'] }, costCenters: ['Administrativo'] } };
    if (rota === '/api/company') return { status: 200, json: { legal_name: 'EMPRESA FICTÍCIA LTDA', trade_name: 'Empresa Fictícia', cnpj: '' } };
    if (rota === '/api/payables') return { status: 200, json: rows };
    if (rota === '/api/rh/aniversarios') return { status: 403, json: { error: 'teste' } };
    if (rota === '/api/payables/pacote') return { status: 200, json: anexos.filter(a => ids.includes(a.payable_id)) };
    const m = /^\/api\/attachments\/file\/(\d+)$/.exec(rota);
    if (m) { const a = anexos.find(x => x.id === Number(m[1])); return { status: 200, json: { file_name: a.file_name, mime_type: 'application/pdf', data: Buffer.from('%PDF-1.4 anexo fictício ' + a.id).toString('base64') } }; }
    if (rota === '/api/payables/lote-santander') {
      const out = montarLote(rows.filter(r => ids.includes(r.id)), { dataPagamento: corpo.data_pagamento || null, hoje: iso(0), reenviar: !!corpo.reenviar });
      const res = x => ({ qtd: x.qtd, total: x.total }), comum = { problemas: out.problemas, ignorados: out.ignorados };
      if (corpo.simular) return { status: 200, json: { simular: true, pix: res(out.pix), transf: res(out.transf), boleto: res(out.boleto), ...comum } };
      const inc = out.pix.ids.concat(out.boleto.ids, out.transf.ids);
      if (!inc.length) return { status: 400, json: { error: 'Nenhum título está completo para entrar no lote. Confira a lista de pendências.' } };
      rows.forEach(r => { if (inc.includes(r.id)) r.enviado_tesouraria_em = new Date().toISOString(); });
      return { status: 200, json: { ok: true, pix: { ...res(out.pix), csv: out.pix.csv }, transf: { ...res(out.transf), csv: out.transf.csv }, boleto: { ...res(out.boleto), csv: out.boleto.csv }, ...comum } };
    }
    return { status: 200, json: metodo === 'GET' ? [] : { ok: true } };
  }
  return { rows, anexos, chamadas, api };
}
module.exports = { criar };

if (require.main === module) {
  const porta = Number(process.argv[2]) || 4173, S = criar();
  http.createServer((req, res) => {
    const rota = decodeURIComponent(req.url.split('?')[0]);
    if (rota === '/__chamadas') { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); return res.end(JSON.stringify(S.chamadas)); }
    if (rota.startsWith('/api/')) {
      let b = ''; req.on('data', d => { b += d; }); req.on('end', () => {
        const r = S.api(req.method, rota, b ? JSON.parse(b) : null);
        res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(r.json));
      });
      return;
    }
    const arq = path.join(PUBLICO, rota === '/' ? 'index.html' : path.normalize(rota));
    if (!arq.startsWith(PUBLICO) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(arq)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(arq).pipe(res);
  }).listen(porta, '127.0.0.1', () => console.log('Teste em http://127.0.0.1:' + porta + '/#pagar (dados fictícios)'));
}
