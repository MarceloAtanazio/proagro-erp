// Propósito: testa o "Pacote da tesouraria" só com os títulos selecionados em Contas a Pagar. Extrai as funções reais de public/app.js, gera o ZIP
//   com dados fictícios (servidor de teste em memória) e relê o conteúdo: nada de fora da seleção pode aparecer.
// Entradas: LIBS_DIR = pasta com node_modules/jszip; o pacote xlsx vem do próprio projeto (node_modules). Saída: "OK" ou o erro da conferência.
// Como executar: LIBS_DIR=<pasta> node scripts/2026-12-28_testa_pagar_pacote_selecao.js   (na raiz do projeto)
const fs = require('fs'), path = require('path'), assert = require('assert');
const JSZip = require(path.join(process.env.LIBS_DIR, 'node_modules/jszip')), XLSX = require('xlsx');
const { criar } = require('./2026-12-28_pagar_pacote_selecao_servidor_teste');
const src = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8').replace(/\r\n/g, '\n');
const fatia = (ini, fim) => { const a = src.indexOf(ini), b = src.indexOf(fim, a); assert(a >= 0 && b > a, 'trecho não achado: ' + ini); return src.slice(a, b); };
const codigo = fatia('function pagarMontarExcel(', '\n// ====') + fatia('const PAGAR_FORMA_LABEL', '\n') + '\n' + fatia('function pagarFiltrosTexto(', '\n// Gera o pacote ZIP') +
  fatia('function pagarPacoteComData(', '\nfunction baixaPagar(') + fatia('function boletoFormatarLinha(', '\n}\n') + '\n}\n' + fatia('const PAGAR_APROV_A_PARTIR_DE', '\n');

function montar(filtros) {
  const S = criar(), reg = { modais: [], toasts: [], pdf: [], zips: [], redesenhos: 0 }, campos = Object.assign({}, filtros);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ctx = {
    JSZip, XLSX, esc, USER: { name: 'Usuário de Teste' }, COMPANY_INFO: { trade_name: 'Empresa Fictícia' }, COMPANY_LEGAL_NAME: 'X', console,
    window: { JSZip, XLSX, jspdf: {} }, document: { getElementById: () => null },
    brl: v => 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'),
    brDate: d => { const [a, m, x] = String(d).slice(0, 10).split('-'); return `${x}/${m}/${a}`; }, todayISO: () => new Date().toLocaleDateString('en-CA'),
    $: s => (s === '#pk-data' ? { value: campos['pk-data'] } : (s.slice(1) in campos ? { value: campos[s.slice(1)] } : null)),
    openModal: (titulo, html, botoes) => reg.modais.push({ titulo, html, botoes }), closeModal: () => {}, modalError: m => reg.toasts.push(m), toast: m => reg.toasts.push(m),
    renderPagar: () => { reg.redesenhos++; },
    exportPagarPDF: async (rows, rotulo, o) => { reg.pdf.push({ ids: rows.map(r => r.id), rotulo, refs: o.refs }); return Buffer.from('%PDF teste'); },
    api: async (rota, o) => { const r = S.api((o && o.method) || 'GET', rota, o && o.body); if (r.status >= 400) throw new Error(r.json.error); return JSON.parse(JSON.stringify(r.json)); }
  };
  new Function('ctx', `with(ctx){ ${codigo}; ctx.pagarBaixarBlob = null; ctx.f = { pagarPacoteComData, pagarGerarPacote, pagarFiltrosTexto, troca: fn => { pagarBaixarBlob = fn; } }; }`)(ctx);
  ctx.f.troca((blob, nome) => reg.zips.push({ blob, nome }));
  return { S, reg, f: ctx.f, linhas: ids => S.rows.filter(r => ids.includes(r.id)).map(r => ({ ...r })) };
}
const abrir = async z => { const zip = await JSZip.loadAsync(await z.blob.arrayBuffer()); return { nomes: Object.keys(zip.files).filter(n => !zip.files[n].dir).sort(), ler: n => zip.file(n).async('string'), bytes: n => zip.file(n).async('nodebuffer') }; };
const loteReal = S => S.chamadas.filter(c => c.rota === '/api/payables/lote-santander' && !c.corpo.simular);

(async () => {
  // 1) quatro selecionados (dois sem forma de pagamento, um já enviado), com filtros ativos na tela
  {
    const T = montar({ 'f-status': 'enviado', 'f-de': '2026-12-26', 'f-ate': '2027-01-01', 'pk-data': '' }), rows = T.linhas([901, 902, 903, 904]);
    T.f.pagarPacoteComData(rows, true);
    const perg = T.reg.modais[0];
    assert(/só os selecionados/.test(perg.titulo)); assert(/os 4 títulos selecionados/.test(perg.html)); assert(perg.html.includes('R$ 18.172,60'));
    assert(/1 título já foi enviado à tesouraria<\/strong> e entra de novo/.test(perg.html));
    await T.f.pagarGerarPacote(rows, null, true);
    assert.deepStrictEqual(T.S.chamadas.filter(c => c.corpo.ids).map(c => c.corpo.ids), [[901, 902, 903, 904], [901, 902, 903, 904], [901, 902, 903, 904]], 'todas as chamadas levam só os selecionados');
    assert.strictEqual(loteReal(T.S).length, 1);
    const z = T.reg.zips[0], Z = await abrir(z);
    assert(/^Pacote_Tesouraria_selecao_\d{4}-\d\d-\d\d\.zip$/.test(z.nome), z.nome);
    const hoje = new Date().toLocaleDateString('en-CA');
    assert.deepStrictEqual(Z.nomes, ['Aprovacoes/Aprov-01 - Aprovação diretoria A.pdf', 'Aprovacoes/Aprov-02 - Aprovação diretoria B.pdf', 'Boletos/901 - Serviço de limpeza (teste) - Limpeza Fictícia LTDA.pdf',
      `Contas_a_Pagar_${hoje}.pdf`, `Contas_a_Pagar_${hoje}.xlsx`, 'LEIAME.txt', 'Lote_Santander/planilhaPix.csv'].sort());
    const xl = XLSX.utils.sheet_to_json(Object.values(XLSX.read(await Z.bytes(`Contas_a_Pagar_${hoje}.xlsx`)).Sheets)[0]);
    assert.deepStrictEqual(xl.map(l => l.ID), [901, 902, 903, 904]);
    const pix = (await Z.ler('Lote_Santander/planilhaPix.csv')).trim().split('\r\n').slice(1).map(l => Number(l.split(';')[1]));
    assert.deepStrictEqual(pix, [903, 904]);
    const leia = await Z.ler('LEIAME.txt');
    assert(leia.includes('Filtros aplicados: selección manual (4 pagos)')); assert(!/undefined/.test(leia)); assert(!/ID 9(0[5-9]|1\d|30)/.test(leia), 'LEIAME não pode citar título de fora');
    assert.deepStrictEqual(T.reg.pdf, [{ ids: [901, 902, 903, 904], rotulo: 'Seleção manual (4 título(s))', refs: T.reg.pdf[0].refs }]);
    const fim = T.reg.modais[T.reg.modais.length - 1].html;
    assert(/<strong>2<\/strong> PIX \(R\$ 7\.957,60\)/.test(fim)); assert(/2 título\(s\) sem forma de pagamento/.test(fim)); assert(/901 · Serviço/.test(fim) && /902 · Aluguel/.test(fim));
    assert.strictEqual(T.reg.redesenhos, 1);
    assert.deepStrictEqual(T.S.rows.filter(r => r.enviado_tesouraria_em).map(r => r.id), [903, 904], 'só os do lote ficam enviados; ninguém de fora da seleção é marcado');
  }
  // 2) nenhum completo: não pede o lote de verdade, lista as pendências, não marca ninguém
  {
    const T = montar({}); await T.f.pagarGerarPacote(T.linhas([902, 907]), null, true);
    assert.strictEqual(loteReal(T.S).length, 0); assert.strictEqual(T.reg.redesenhos, 0);
    const fim = T.reg.modais[T.reg.modais.length - 1].html;
    assert(/nenhum título entrou nas planilhas do banco/.test(fim)); assert(/sem chave PIX/.test(fim)); assert(/1 título\(s\) sem forma de pagamento/.test(fim)); assert(!/Não foi possível gerar o lote/.test(fim));
    const Z = await abrir(T.reg.zips[0]); assert(Z.nomes.includes('Lote_Santander/PENDENCIAS.txt') && !Z.nomes.some(n => n.endsWith('.csv')));
    assert.deepStrictEqual(T.S.rows.filter(r => r.enviado_tesouraria_em).map(r => r.id), [903]);
  }
  // 3) só uma transferência: aparece no resumo e a tela se redesenha
  {
    const T = montar({}), um = T.linhas([905]); T.f.pagarPacoteComData(um, true); assert(/Só <strong>o título selecionado<\/strong> entra/.test(T.reg.modais[0].html));
    await T.f.pagarGerarPacote(um, null, true);
    assert(/<strong>1<\/strong> transferência\(s\) \(R\$ 2\.500,00\)/.test(T.reg.modais[T.reg.modais.length - 1].html)); assert.strictEqual(T.reg.redesenhos, 1);
    assert((await abrir(T.reg.zips[0])).nomes.includes('Lote_Santander/planilhaPixDadosBancarios.csv')); assert((await (await abrir(T.reg.zips[0])).ler('LEIAME.txt')).includes('selección manual (1 pago)'));
  }
  // 4) fluxo do botão Exportar (tela filtrada) continua igual: nome do arquivo e filtros da tela
  {
    const T = montar({ 'f-status': 'pendsel', 'f-de': '2026-12-26', 'f-ate': '2027-01-01' }); T.f.pagarPacoteComData(T.linhas([904, 906])); assert.strictEqual(T.reg.modais[0].titulo, 'Data de pagamento do lote');
    assert(/Os 2 título\(s\) da tela entram/.test(T.reg.modais[0].html)); await T.f.pagarGerarPacote(T.linhas([904, 906]), null);
    assert(/^Pacote_Tesouraria_\d{4}/.test(T.reg.zips[0].nome)); assert.strictEqual(T.reg.pdf[0].rotulo, 'Status: Pendentes   ·   Período: 26/12/2026 a 01/01/2027');
    assert((await (await abrir(T.reg.zips[0])).ler('LEIAME.txt')).includes('Filtros aplicados: Estatus: Pendientes · Periodo: 26/12/2026 a 01/01/2027'));
    ['pendente', 'pendsel', 'aenviar', 'enviado', 'vencido', 'pago'].forEach(st => ['pt', 'es'].forEach(i => assert(!/undefined/.test(montar({ 'f-status': st }).f.pagarFiltrosTexto(i)), st + '/' + i)));
  }
  console.log('OK');
})().catch(e => { console.error(e); process.exit(1); });
