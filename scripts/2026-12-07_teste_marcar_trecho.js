// Proposito: teste do motor "acrescentar campo" (src/docx-merge.js: buscarTrecho / marcarTrecho / acharSlots).
// Entradas: nenhuma (usa um document.xml sintetico). Saidas: imprime OK ou falha com mensagem.
// Como executar (na raiz): node scripts/2026-12-07_teste_marcar_trecho.js
const assert = require('assert');
const { acharSlots, buscarTrecho, marcarTrecho, mesclar } = require('../src/docx-merge');
const hl = '<w:rPr><w:b/><w:highlight w:val="yellow"/></w:rPr>';
const xml = '<w:body><w:p><w:r><w:t xml:space="preserve">Fica ajustado o </w:t></w:r><w:r>' + hl + '<w:t>NOME</w:t></w:r>' +
  '<w:p><w:r><w:rPr><w:b/><w:u w:val="single"/></w:rPr><w:t>Foro: Comarca</w:t></w:r><w:r><w:t xml:space="preserve"> de CURITIBA/PR &amp; cia, </w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>fim CURITIBA/PR</w:t></w:r></w:p></w:body>';
const antes = acharSlots(xml);
assert.strictEqual(antes.length, 1);
const ach = buscarTrecho(xml, 'CURITIBA/PR');
assert.strictEqual(ach.length, 2, 'duas ocorrências');
const r = marcarTrecho(xml, 'CURITIBA/PR', 0);
const depois = acharSlots(r.xml);
assert.strictEqual(depois.length, 2, 'novo slot criado');
assert.strictEqual(depois[1].texto, 'CURITIBA/PR');
assert.ok(r.xml.indexOf('<w:highlight w:val="yellow"/>', r.xml.indexOf('Comarca')) > 0);
// ordem do schema: realce antes do sublinhado quando o run tem <w:u>
const x2 = marcarTrecho(xml, 'Comarca', 0).xml;
assert.ok(/<w:b\/><w:highlight w:val="yellow"\/><w:u /.test(x2), 'realce antes de <w:u>');
// trecho já realçado não é achado de novo; texto atravessando run complexo também não
assert.strictEqual(buscarTrecho(r.xml, 'NOME').length, 0);
assert.strictEqual(buscarTrecho(xml, 'cia, fim').length, 0);
// a mesclagem preenche o novo campo e preserva o resto
const m = mesclar(r.xml, depois, ['ANA', 'LONDRINA/PR']);
assert.ok(m.includes('LONDRINA/PR') && !m.includes('highlight') && m.includes('&amp; cia'));
// posição do novo campo entre os existentes (a regra usada na API)
const mk0 = marcarTrecho(xml, 'Fica ajustado', 0);
assert.strictEqual(antes.filter(s => s.ini < mk0.posicao).length, 0, 'antes do 1º campo');
assert.strictEqual(antes.filter(s => s.ini < r.posicao).length, 1, 'depois do 1º campo');
assert.strictEqual(acharSlots(mk0.xml)[0].texto, 'Fica ajustado');
console.log('OK');
