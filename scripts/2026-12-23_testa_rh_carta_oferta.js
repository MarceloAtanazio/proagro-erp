// Propósito: testa a montagem da carta oferta (rhCartaPadrao + rhCartaPDF) extraindo as funções de public/app.js e capturando os parágrafos
//   que iriam para o PDF; se houver jsPDF em JSPDF_DIR/node_modules, roda também o rhContratoPDF real e confere que gera um PDF.
// Saída: "OK". Execução: [JSPDF_DIR=<pasta>] node scripts/2026-12-23_testa_rh_carta_oferta.js
const fs = require('fs'), assert = require('assert'), path = require('path');
const src = fs.readFileSync('public/app.js', 'utf8').replace(/\r\n/g, '\n');
const fatia = (ini, fim) => { const a = src.indexOf(ini), b = src.indexOf(fim, a); assert(a > 0 && b > a, ini); return src.slice(a, b); };
const codigo = fatia('const RH_CARTA_CAMPOS = [', '// Parâmetros da vaga') + fatia('function rhCartaPDF', '\n}\n') + '\n}\n';
let capturado = null, arquivo = null;
const ctx = { brl: v => 'R$ ' + Number(v).toFixed(2).replace('.', ','), RH_NIVEIS: [{ v: 'junior', t: 'Júnior' }], RH_REGIME: [{ v: 'regular', t: 'Empregado regular' }],
  RH_MODELO_TRAB: [{ v: 'externo', t: 'Jornada externa (art. 62, I)' }], rhRotulo: (l, v) => (l.find(x => x.v === v) || {}).t || '', COMPANY_INFO: {}, COMPANY_LEGAL_NAME: 'EMPRESA TESTE LTDA',
  RH_PDF: { cabecalhoDireita: 'CONTRATO' }, rhContratoPDF: (p, n) => { capturado = p; arquivo = n; }, fld: () => '', fldArea: () => '', $: () => ({ value: '' }) };
new Function('ctx', `with(ctx){ ${codigo}; ctx.padrao = rhCartaPadrao; ctx.pdf = rhCartaPDF; }`)(ctx);
const vaga = { cargo: 'Técnico(a) de Campo', nivel: 'junior', departamento: 'Operações', modelo_trabalho: 'externo', regime: 'regular', salario_previsto: 3000, vr_dia: 35,
  carta_oferta: { sobre_empresa: 'Somos a Proagro.', atribuicoes: 'Vistorias\n- Laudos', remuneracao_variavel: 'Adicional de insalubridade de 30%', periodo_experiencia: '90 dias (45 + 45)', assinante_nome: 'Fulana', assinante_cargo: 'Diretora' } };
const d = ctx.padrao(vaga, {});
assert.strictEqual(d.cargo_titulo, 'Técnico(a) de Campo Júnior'); assert.strictEqual(d.departamento, 'Operações');
assert(d.remuneracao_fixa.includes('3000') && d.beneficios.includes('35') && d.jornada.includes('externa') && d.tipo_vinculo.startsWith('CLT') && d.validade_dias === '5');
assert.strictEqual(ctx.padrao({}, { cargo_pretendido: 'X' }).cargo_titulo, 'X');
ctx.pdf({ ...d, inicio: '2027-01-11', cidade: 'São Paulo', data: '2026-12-23' }, 'João da Silva');
const txt = capturado.map(p => p.texto).join('\n');
for (const t of ['CARTA OFERTA', 'São Paulo, 23 de dezembro de 2026.', 'Prezado(a) João da Silva,', 'EMPRESA TESTE LTDA', 'SOBRE A EMPRESA', 'Cargo: Técnico(a) de Campo Júnior', 'Tipo de vínculo: CLT',
  '•  Vistorias', '•  Laudos', 'Remuneração variável / adicionais: Adicional de insalubridade de 30%', 'Período de experiência: 90 dias (45 + 45)', 'Início previsto: 11 de janeiro de 2027', 'BENEFÍCIOS', 'válida por 5 (5) dias', 'Fulana', 'Diretora', 'De acordo'])
  assert(txt.includes(t), 'faltou: ' + t);
assert(capturado.every(p => p.titulo || p.texto === '' || (p.runs && p.runs.length)), 'parágrafo sem runs');
assert.strictEqual(arquivo, 'Carta-Oferta-Joao-da-Silva.pdf'); assert.strictEqual(ctx.RH_PDF.cabecalhoDireita, 'CONTRATO');
console.log('OK');

// PDF real (opcional): usa o rhContratoPDF verdadeiro com jsPDF para garantir que os parágrafos da carta renderizam (várias páginas, sem erro).
if (process.env.JSPDF_DIR) {
  const { jsPDF } = require(path.join(process.env.JSPDF_DIR, 'node_modules/jspdf'));
  const pdfSrc = fatia('const RH_PDF = {', '\nfunction rhContratoPDF') + fatia('function rhContratoPDF', '\n}\n') + '\n}\n';
  const rhPtDef = (src.match(/const rhPt = [^\n]+|function rhPt[^\n]+\n[^\n]*\n}/) || [''])[0];
  const salvos = []; const j = { jsPDF: function (o) { const d = new jsPDF(o); d.save = n => salvos.push(n); const orig = d.addImage.bind(d); d.addImage = () => {}; return d; } };
  const c2 = { window: { jspdf: j }, toast: m => { throw new Error(m); }, LOGO_PROAGRO_PNG: 'x' };
  new Function('c2', `with(c2){ ${pdfSrc}; c2.gera = rhContratoPDF; c2.RH = RH_PDF; }`)(c2);
  c2.RH.cabecalhoDireita = 'CARTA OFERTA';
  c2.gera(capturado, 'x.pdf'); assert.deepStrictEqual(salvos, ['x.pdf']); console.log('PDF real OK');
}
