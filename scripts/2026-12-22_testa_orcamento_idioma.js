// Propósito: testa a tradução PT-BR → ES-MX dos relatórios do Orçamento: unidades do tradutor, PDF (jsPDF simulado, mas com relatorioPDF/export reais) e Excel (ExcelJS real, relido do arquivo gerado); procura sobras de português.
// Entradas: public/app.js, public/orcamento-extra.js, public/orcamento-idioma.js, exceljs (EXCELJS_DIR = pasta com node_modules). Saídas: "OK" ou erro com as sobras. Como executar: EXCELJS_DIR=<pasta> node scripts/2026-12-22_testa_orcamento_idioma.js
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const ExcelJS = require(path.join(process.env.EXCELJS_DIR, 'node_modules', 'exceljs'));
const { orcamentoExtra } = require('../public/orcamento-extra');
global.window = { ORC_IDIOMA: 'es' };
const I = require('../public/orcamento-idioma');
const T = s => I.traduz(s);

// ---- 1) unidades ----
assert.strictEqual(T('Receita orçada'), 'Ingreso presupuestado');
assert.strictEqual(T('DESPESAS ORÇADAS'), 'GASTOS PRESUPUESTADOS');
assert.strictEqual(T('R$ 12.720.000,00'), 'R$ 12,720,000.00');
assert.strictEqual(T('10,7%'), '10.7%');
assert.strictEqual(T('Out (R$ 1.625.334,00)'), 'Oct (R$ 1,625,334.00)');
assert.strictEqual(T('Mês'), 'Mes'); assert.strictEqual(T('Ano'), 'Año'); assert.strictEqual(T('Média mensal'), 'Promedio mensual');
assert.strictEqual(T('Gerado em 21/12/2026 às 14:05 por Ana'), 'Generado el 21/12/2026 a las 14:05 por Ana');
assert.strictEqual(T('Folha de Pagamento'), 'Nómina');
assert.strictEqual(T('Tecnologia'), 'Tecnología');
assert.strictEqual(T('Categoria desconhecida XYZ'), 'Categoría desconhecida XYZ'); // texto livre fica como cadastrado
const pt = 'A despesa orçada cabe na meta, com folga de R$ 1.000,00 sobre o teto de R$ 9.000,00.';
assert.strictEqual(T(pt), 'El gasto presupuestado cabe en la meta, con holgura de R$ 1,000.00 sobre el techo de R$ 9,000.00.');
// idempotência: traduzir duas vezes não pode estragar
[pt, 'R$ 12.720.000,00', 'Despesas orçadas', '10,7%'].forEach(x => assert.strictEqual(T(T(x)), T(x)));
window.ORC_IDIOMA = 'pt'; assert.strictEqual(T('Receita orçada'), 'Receita orçada'); window.ORC_IDIOMA = 'es';
// toda frase/fragmento traduzido deve ser estável
Object.values(I.FRAGMENTOS).forEach(v => assert.strictEqual(T(v), T(T(v)), 'instável: ' + v));

// ---- 1b) outros relatórios: frases, razão social, SheetJS, pergunta de idioma ----
assert.strictEqual(T('Alerta: saldo fica negativo a partir de 01/02/2027, chegando ao pior momento em 10/02/2027 — aporte mínimo necessário de R$ 1.500,00 para não faltar caixa até 30/04/2027.'),
  'Alerta: el saldo queda negativo a partir del 01/02/2027, llegando al peor momento el 10/02/2027 — aportación mínima necesaria de R$ 1,500.00 para que no falte efectivo hasta el 30/04/2027.');
assert.strictEqual(T('Sem risco de saldo negativo até 30/04/2027.'), 'Sin riesgo de saldo negativo hasta el 30/04/2027.');
assert.strictEqual(T('PROTEÇÃO AGROPECUÁRIA SERVIÇOS TÉCNICOS E CORRETAGEM DE SEGUROS LTDA'), 'PROTEÇÃO AGROPECUÁRIA SERVIÇOS TÉCNICOS E CORRETAGEM DE SEGUROS LTDA');
assert.strictEqual(T('Período: 01/12/2026 a 31/12/2026 · Gerado em 21/12/2026 às 14:05 por Ana'), 'Periodo: 01/12/2026 a 31/12/2026 · Generado el 21/12/2026 a las 14:05 por Ana');
assert.strictEqual(T('Efetivamente pago: R$ 1.000,00 (3)  ·  Em aberto: R$ 2.000,00 (4)  ·  Vencido: R$ 0,00 (0)'), 'Efectivamente pagado: R$ 1,000.00 (3)  ·  Abierto: R$ 2,000.00 (4)  ·  Vencido: R$ 0.00 (0)');
const wbx = { SheetNames: ['Resumo Mensal', 'Fluxo de Caixa'], Sheets: { 'Resumo Mensal': { A1: { t: 's', v: 'Saldo inicial', w: 'Saldo inicial' }, B1: { t: 'n', v: 1234.5 }, '!ref': 'A1:B1' }, 'Fluxo de Caixa': { A1: { t: 's', v: 'Saídas' } } } };
I.xlsx(wbx); assert.deepStrictEqual(wbx.SheetNames, ['Resumen Mensual', 'Flujo de Efectivo']); assert.strictEqual(wbx.Sheets['Resumen Mensual'].A1.v, 'Saldo inicial'); assert.strictEqual(wbx.Sheets['Flujo de Efectivo'].A1.v, 'Salidas'); assert.strictEqual(wbx.Sheets['Resumen Mensual'].B1.v, 1234.5);
assert.strictEqual(I.sufixa('a_2026.pdf'), 'a_2026_es.pdf'); assert.strictEqual(I.sufixa('a_2026_es.pdf'), 'a_2026_es.pdf');
const testeExecuta = async () => { // pergunta de idioma: cancelar não executa; escolher traduz durante a execução e volta a pt
  window.ORC_IDIOMA = 'pt';
  let botoes; global.window.openModal = (t, h, b) => { botoes = b; }; global.window.closeModal = () => {};
  let rodou = 0; const lib = { ...global.window };
  const f1 = I.executa(async () => { rodou++; }); await new Promise(r => setImmediate(r)); botoes[0].onClick(); await f1; assert.strictEqual(rodou, 0, 'cancelar não pode exportar');
  let idiomaDentro; const f2 = I.executa(async () => { idiomaDentro = window.ORC_IDIOMA; await I.executa(async () => { rodou++; }); }); await new Promise(r => setImmediate(r)); botoes[1].onClick(); await f2;
  assert.strictEqual(idiomaDentro, 'es'); assert.strictEqual(rodou, 1, 'chamada aninhada não pergunta de novo'); assert.strictEqual(window.ORC_IDIOMA, 'pt');
  window.ORC_IDIOMA = 'es';
};

// ---- 2) PDF e Excel com o código real ----
const src = fs.readFileSync('public/app.js', 'utf8').replace(/\r\n/g, '\n');
const pega = (ini, fim) => { const i = src.indexOf(ini), j = src.indexOf(fim, i + 5); if (i < 0 || j < i) throw new Error(ini); return src.slice(i, j); };
const codigo = [pega('const MESES =', '\n'), pega('const APORTE_MONEY_FMT', '\n'), pega('const APORTE_XL = {', 'function aporteXlCabecalho('),
  pega('function aporteXlCabecalho(', 'function aporteXlCorpo('), pega('function aporteXlCorpo(', 'function aporteXlTotal('), pega('function aporteXlTotal(', '\n}\n') + '\n}\n',
  pega('const REL_VERDE', '\n\n'), pega('function relatorioPDF(', 'async function exportViaticosResumoPDF'), pega('function orcamentoAnalise(', 'function exportOrcamentoExcelSimples')].join('\n');
const textos = []; let baixado = null, buf = null;
class Doc {
  constructor() { this.lastAutoTable = null; this.pg = 1; this.internal = { pageSize: { getWidth: () => 297, getHeight: () => 210 }, getNumberOfPages: () => this.pg }; }
  text(t) { [].concat(t).forEach(x => textos.push(String(x))); } getTextWidth(t) { return String(t).length * 1.6; } splitTextToSize(t, w) { const s = String(t); const n = Math.max(1, Math.floor(w / 1.6)); const o = []; for (let i = 0; i < s.length; i += n) o.push(s.slice(i, i + n)); return o; }
  autoTable(o) { ['head', 'body', 'foot'].forEach(k => (o[k] || []).forEach(l => l.forEach(c => textos.push(String(c && c.content !== undefined ? c.content : c))))); this.lastAutoTable = { finalY: 60 }; // desenho interno da tabela: quebra em pedaços e escreve (não pode retraduzir)
    ['head', 'body', 'foot'].forEach(k => (o[k] || []).forEach(l => l.forEach(c => String(c && c.content !== undefined ? c.content : c).split(' ').forEach(p => this.text(p, 0, 0)))));
    if (o.didDrawPage) o.didDrawPage({}); }
  addPage() { this.pg++; } save() {} addImage() {}
}
['setFillColor', 'rect', 'setTextColor', 'setFont', 'setFontSize', 'setDrawColor', 'setLineWidth', 'line', 'roundedRect', 'setLineDashPattern'].forEach(m => { Doc.prototype[m] = function () {}; });
const ctx = { ExcelJS, Buffer, COMPANY_INFO: {}, COMPANY_LEGAL_NAME: 'ProAgro', LOGO_PROAGRO_PNG: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', USER: { name: 'Ana' },
  brl: v => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 }), todayISO: () => '2026-12-22', toast: () => {}, console, Blob: class { constructor(p) { this.p = p; } },
  aporteBaixarPlanilha: (b, nome) => { baixado = nome; buf = b.p[0]; }, window, orcPct: undefined, DESP_CAT_LABEL: { alimentacao: 'Alimentação', hospedagem: 'Hospedagem', aluguel_carro: 'Aluguel de Carro' } };
ctx.window.jspdf = { jsPDF: Doc }; ctx.window.ExcelJS = ExcelJS; ctx.window.orcIdioma = I;
vm.createContext(ctx); vm.runInContext(codigo + '\nthis.resumo=exportOrcamentoResumoPDF; this.completo=exportOrcamentoCompletoPDF; this.xl=exportOrcamentoExcel; this.analise=orcamentoAnalise;', ctx);

const rows = []; ['Folha de Pagamento', 'Viáticos', 'Tecnologia', 'Seguros'].forEach((c, k) => { for (let m = 1; m <= 12; m++) rows.push({ type: 'despesa', category: c, month: m, amount: (k + 1) * 400000, cost_center: '' }); }); for (let m = 1; m <= 12; m++) rows.push({ type: 'receita', category: 'Comissões', month: m, amount: 2e6 });
const subs = []; ['alimentacao', 'hospedagem', 'aluguel_carro'].forEach(s => { for (let m = 1; m <= 12; m++) subs.push({ category: 'Viáticos', sub: s, month: m, amount: 20000 + m }); });
const actuals = { despesas: [{ month: 1, category: 'Folha de Pagamento', total: 450000 }, { month: 2, category: 'Tecnologia', total: 900000 }, { month: 2, category: 'Marketing', total: 50000 }], receitas: [{ month: 1, category: 'Comissões', total: 1900000 }],
  viaticos: { por_categoria: [{ categoria: 'alimentacao', month: 1, total: 5000 }], comprovado: 5000, reembolsado: 0, repassado: 0, aguardando_comprovacao: { solicitacoes: 2, valor_liberado: 3000 } } };
const prev = { ok: true, despesa: { 'Folha de Pagamento': 4000000, Viáticos: 100000 }, receita: { Comissões: 20000000 } };
const monta = () => { const a = ctx.analise(2027, rows); a.extra = orcamentoExtra({ ano: 2027, linhas: rows, bp: { vendas_previstas: 159e6, meta_pct: 8, vendas_realizadas: 20e6 }, actuals, prev, subs, rotulos: ctx.DESP_CAT_LABEL, hoje: new Date(2027, 2, 10) }); a.alertas = a.alertas.concat(a.extra.alertas); return a; };

// palavras que só existem em português (as que o espanhol compartilha ficam de fora)
const SOBRAS = /(?<![\p{L}])(orçad\w*|despesa\w*|receita\w*|realizado|folga|excesso|teto|análise|média|projeção|não|mês|ano|acima|abaixo|até|comprova\w*|vendas|viage\w*|categoria\w*|sazonal\w*|observações|exercício|diferença|situação|variação|participação|aguardando|detalha\w*|execução|fechamento|reduzir|meta de despesas|resumo|geral|vermelho|dentro da|sobre o)(?![\p{L}])/giu;
const sobras = new Set();
const varre = (t, onde) => { const s = String(t); let m; SOBRAS.lastIndex = 0; while ((m = SOBRAS.exec(s))) sobras.add(onde + ': ' + m[1] + '  «' + s.slice(0, 90) + '»'); if (/R\$ ?\d{1,3}(\.\d{3})+,\d\d/.test(s)) sobras.add(onde + ': número em formato BR «' + s.slice(0, 60) + '»'); };

(async () => {
  await testeExecuta();
  window.ORC_IDIOMA = 'es';
  ctx.resumo(monta()); const nR = textos.length; ctx.completo(monta());
  textos.forEach(t => varre(t, 'PDF'));
  if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, [...new Set(textos)].filter(t => /[A-Za-zÀ-ú]{4}/.test(t)).join('\n'));
  assert(!textos.some(t => /\d{1,3}\.\d{3},\d/.test(t)), 'número corrompido por retradução');
  assert(textos.some(t => /Ingreso presupuestado: R\$ [\d,]+\.\d\d/.test(t)), 'faixa de resumo sem tradução/número');
  assert(textos.some(t => /Presupuesto Anual/.test(t)) && textos.some(t => /Generado el/.test(t)));
  console.log('PDF: textos', textos.length, '(resumo', nR + ')');
  for (const completo of [false, true]) {
    await ctx.xl(monta(), completo);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
    const nomes = []; wb.eachSheet(ws => { nomes.push(ws.name); varre(ws.name, 'aba'); ws.eachRow(r => r.eachCell(c => { if (typeof c.value === 'string') varre(c.value, 'XL ' + ws.name); })); });
    console.log(completo ? 'XL completo' : 'XL resumo', baixado, '->', nomes.join(' | '));
    assert(baixado.endsWith('_es.xlsx')); assert.strictEqual(nomes[0], 'Gastos x BP'); assert(nomes.includes('Resumen') && nomes.includes('Viáticos'));
  }
  // em português nada muda
  window.ORC_IDIOMA = 'pt'; const antes = textos.length; ctx.resumo(monta());
  assert(textos.slice(antes).some(t => t.startsWith('Receita orçada')) && !textos.slice(antes).some(t => /presupuestado/.test(t)));
  if (sobras.size) { console.log([...sobras].slice(0, 60).join('\n')); console.log('Total de sobras:', sobras.size); process.exit(1); }
  console.log('OK');
})().catch(e => { console.error('ERRO', e); process.exit(1); });
