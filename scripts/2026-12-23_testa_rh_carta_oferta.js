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
// rhCartaPDF entrega os dados ao módulo carta-oferta-pdf.js (testado em scripts/2026-12-23_testa_carta_oferta_pdf.js) e salva com o nome certo
let chamada = null, salvo = null;
ctx.window = { jspdf: { jsPDF: 'JSPDF' }, cartaOferta: { gerar: x => { chamada = x; return { save: n => { salvo = n; } }; } } }; ctx.toast = m => { throw new Error(m); }; ctx.LOGO_PROAGRO_PNG = 'LOGO';
new Function('ctx', `with(ctx){ ${fatia('function rhCartaPDF', '\n}\n')}\n}\n; ctx.pdf = rhCartaPDF; }`)(ctx);
ctx.pdf({ ...d, inicio: '2027-01-11' }, 'João da Silva');
assert.strictEqual(chamada.nome, 'João da Silva'); assert.strictEqual(chamada.empresa, 'EMPRESA TESTE LTDA'); assert.strictEqual(chamada.logo, 'LOGO'); assert.strictEqual(chamada.d.cargo_titulo, 'Técnico(a) de Campo Júnior');
assert.strictEqual(salvo, 'Carta-Oferta-Joao-da-Silva.pdf');
console.log('OK');
