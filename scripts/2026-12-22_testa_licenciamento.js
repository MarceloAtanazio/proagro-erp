// Propósito: testa a regra de validade do CRLV (public/licenciamento.js) e a leitura tolerante do texto do CRLV, com calendário fictício (a regra não depende dos dados reais).
// Entradas: public/licenciamento.js. Saídas: "OK" ou erro. Como executar: node scripts/2026-12-22_testa_licenciamento.js
const assert = require('assert');
global.window = { LICENCIAMENTO_CALENDARIO: {
  SP: { 2027: { prazos: { 0: '2027-12-31', 1: '2027-07-31', 2: '2027-07-31', 3: '2027-08-31', 4: '2027-08-31', 5: '2027-09-30', 6: '2027-09-30', 7: '2027-10-31', 8: '2027-10-31', 9: '2027-11-30' }, fonte: 'https://exemplo', confianca: 'alta' } },
  MG: { 2026: { prazos: { 0: '2026-03-31', 1: '2026-03-31', 2: '2026-03-31', 3: '2026-03-31', 4: '2026-03-31', 5: '2026-03-31', 6: '2026-03-31', 7: '2026-03-31', 8: '2026-03-31', 9: '2026-03-31' }, fonte: 'x', confianca: 'alta' } } } };
global.window.LICENCIAMENTO_CALENDARIO.PA = { 2027: { prazos: { '01,11,21': '2027-03-05', '15,25,35': '2027-06-18' }, fonte: 'x', confianca: 'media' } };
const L = require('../public/licenciamento');
assert.strictEqual(L.prazo('PA', 2027, 'ABC1D15').data, '2027-06-18'); assert.strictEqual(L.prazo('PA', 2027, 'ABC1D11').data, '2027-03-05'); assert.strictEqual(L.prazo('PA', 2027, 'ABC1D99'), null);
assert.strictEqual(L.finalDaPlaca('ABC1D25'), '5'); assert.strictEqual(L.finalDaPlaca('abc-1234'), '4');
// CRLV 2026, SP, final 5, hoje 22/12/2026: vale até o prazo de 2027 (30/09/2027) → regular
let r = L.avalia({ uf: 'SP', exercicio: 2026, placa: 'ABC1D25', hoje: '2026-12-22' });
assert.strictEqual(r.situacao, 'regular'); assert.strictEqual(r.validade, '2027-09-30'); assert(r.validadeConfirmada);
// mesmo CRLV, depois do prazo → vencido
r = L.avalia({ uf: 'SP', exercicio: 2026, placa: 'ABC1D25', hoje: '2027-10-05' }); assert.strictEqual(r.situacao, 'vencido');
// 20 dias antes → vencendo
r = L.avalia({ uf: 'SP', exercicio: 2026, placa: 'ABC1D25', hoje: '2027-09-10' }); assert.strictEqual(r.situacao, 'vencendo');
// calendário do ano seguinte ausente: dentro do ano do exercício ainda dá para afirmar até 31/12
r = L.avalia({ uf: 'RJ', exercicio: 2026, placa: 'ABC1D25', hoje: '2026-12-22' });
assert.strictEqual(r.validade, '2026-12-31'); assert.strictEqual(r.situacao, 'vencendo'); assert(!r.validadeConfirmada); assert(r.avisos.some(a => /não está cadastrado/.test(a)));
// ... mas passou de 31/12 sem calendário: não declara vencido, fica indeterminado
r = L.avalia({ uf: 'RJ', exercicio: 2026, placa: 'ABC1D25', hoje: '2027-02-10' }); assert.strictEqual(r.situacao, 'indeterminado');
// prazo informado à mão resolve
r = L.avalia({ uf: 'RJ', exercicio: 2026, placa: 'ABC1D25', hoje: '2027-02-10', prazoManual: '2027-05-31' }); assert.strictEqual(r.situacao, 'regular'); assert.strictEqual(r.validade, '2027-05-31');
// CRLV antigo (2025) em MG: prazo de 2026 foi 31/03/2026 → em dezembro de 2026 está vencido
r = L.avalia({ uf: 'MG', exercicio: 2025, placa: 'ABC1234', hoje: '2026-12-22' }); assert.strictEqual(r.situacao, 'vencido');
// dados faltando
r = L.avalia({ uf: '', exercicio: 2026, placa: 'ABC1D25', hoje: '2026-12-22' }); assert.strictEqual(r.situacao, 'indeterminado'); assert(r.avisos.length);

// leitura do texto (formatos plausíveis do CRLV-e; campos não achados voltam vazios)
const t = 'CERTIFICADO DE REGISTRO E LICENCIAMENTO DE VEÍCULO - DIGITAL CÓDIGO RENAVAM 01234567890 PLACA ABC1D25 EXERCÍCIO 2026 ANO FABRICAÇÃO 2025 ANO MODELO 2026 MARCA / MODELO / VERSÃO MARCA/MODELO TESTE HYB ESPÉCIE / TIPO PASSAGEIRO COR PRATA NOME JOAO DA SILVA CPF / CNPJ 123.456.789-00 LOCAL SAO PAULO SP DATA 15/01/2026';
const x = L.extraiCRLV(t);
assert.strictEqual(x.placa, 'ABC1D25'); assert.strictEqual(x.exercicio, '2026'); assert.strictEqual(x.renavam, '01234567890'); assert.strictEqual(x.anoMod, '2026'); assert.strictEqual(x.anoFab, '2025');
assert.strictEqual(x.modelo, 'MARCA/MODELO TESTE HYB'); assert.strictEqual(x.uf, 'SP'); assert(/SAO PAULO/.test(x.municipio));
// layout real do CRLV-e (Senatran), na ordem em que o texto sai do PDF: rótulos juntos e valores depois — nomes/CPF fictícios
const real = 'Valide este QRCode com app Vio REPÚBLICA FEDERATIVA DO BRASIL MINISTÉRIO DOS TRANSPORTES SECRETARIA NACIONAL DE TRÂNSITO - SENATRAN CÓDIGO RENAVAM DETRANCERTIFICADO DE REGISTRO E LICENCIAMENTO DE VEÍCULO - DIGITAL ANO FABRICAÇÃO ASSINADO DIGITALMENTE PELO DETRAN CATEGORIA CAPACIDADE POTÊNCIA/CILINDRADA PESO BRUTO TOTAL CMT EIXOS LOTAÇÃO ANO MODELO PLACA EXERCÍCIO MOTOR CARROCERIA OBSERVAÇÕES DO VEÍCULO INFORMAÇÕES DO SEGURO DPVAT NOME LOCAL DATA CPF / CNPJ MENSAGENS SENATRAN Você Sabia? NÚMERO DO CRV MARCA / MODELO / VERSÃO PLACA ANTERIOR / UF CHASSI COR PREDOMINANTE ESPÉCIE / TIPO COMBUSTÍVEL CÓDIGO DE SEGURANÇA DO CLA CAT QRCode Na Carteira Digital de Trânsito - CDT, você tem acesso ao CRLV 01234567890 ABC1D25 2026 2025 2026 111111111111 22222222222 *** MARCA/MODELO TESTE HYB MISTO CAMIONETA *******/** 9BDXXXXXXXXXX0000 CINZA GASOLINA/ALCOOL/ELETRICO PARTICULAR 0.4 130CV/999 1.63 333333333333333 2.03 2 05P NãO APLICAVEL JOSE DE TESTE SILVA 123.456.789-09 CURITIBA PR 28/08/2026 ALIENAÇÃO FIDUCIÁRIA * * * * * * PR * Documento emitido por CDT (758ef567) em 03/09/2026 às 05:44:32.';
const y = L.extraiCRLV(real);
assert.strictEqual(y.placa, 'ABC1D25'); assert.strictEqual(y.renavam, '01234567890'); assert.strictEqual(y.exercicio, '2026'); assert.strictEqual(y.anoFab, '2025'); assert.strictEqual(y.anoMod, '2026');
assert.strictEqual(y.modelo, 'MARCA/MODELO TESTE HYB'); assert.strictEqual(y.uf, 'PR'); assert.strictEqual(y.municipio, 'CURITIBA'); assert.strictEqual(y.nome, 'JOSE DE TESTE SILVA');
assert.strictEqual(y.alienacao, true); assert.strictEqual(y.emitidoEm, '03/09/2026');
const v = L.extraiCRLV('texto sem nada útil'); assert.strictEqual(v.placa, ''); assert.strictEqual(v.achados.length, 0);
console.log('OK');

// calendário real gerado: datas válidas, ano da data = ano da chave (exceto ES/RJ etc. que também ficam no mesmo ano), chaves coerentes
{
  const vm = require('vm'), fs = require('fs'); const w = {}; vm.runInNewContext(fs.readFileSync('public/licenciamento-calendario.js', 'utf8'), { window: w });
  const C = w.LICENCIAMENTO_CALENDARIO; let n = 0;
  for (const [uf, anos] of Object.entries(C)) for (const [ano, e] of Object.entries(anos)) for (const [k, d] of Object.entries(e.prazos)) {
    n++; assert(/^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(d)), `${uf} ${ano} ${k}: data inválida ${d}`);
    assert.strictEqual(d.slice(0, 4), ano, `${uf} ${ano} ${k}: ano da data difere (${d})`);
    k.split(',').forEach(t => assert(/^\d{1,2}$/.test(t.trim()), `${uf} ${k}: chave inválida`));
    assert(['alta', 'media', 'baixa', 'previsao'].includes(e.confianca), `${uf} ${ano}: confiança`);
  }
  global.window.LICENCIAMENTO_CALENDARIO = C;
  const r2 = L.avalia({ uf: 'PR', exercicio: 2026, placa: 'ABC1D25', hoje: '2026-12-22' });
  assert.strictEqual(r2.validade, '2027-09-28'); assert.strictEqual(r2.situacao, 'regular');
  const r3 = L.avalia({ uf: 'SP', exercicio: 2025, placa: 'ABC1D25', hoje: '2026-12-22' }); assert.strictEqual(r3.validade, '2026-09-30'); assert.strictEqual(r3.situacao, 'vencido');
  console.log('calendário real OK:', n, 'datas');
}
{ // previsão: valida até a data prevista, mas marcada como não confirmada e com aviso
  const r = L.avalia({ uf: 'SP', exercicio: 2026, placa: 'ABC1D21', hoje: '2026-12-22' });
  assert.strictEqual(r.validade, '2027-07-31'); assert.strictEqual(r.validadeConfirmada, false); assert.strictEqual(r.situacao, 'regular');
  assert(r.avisos.some(a => /PREVISÃO/.test(a))); console.log('previsão SP OK');
}
