// Propósito: testa rhQuadroChecklist (RH › Quadro de admissão › Checklist) extraindo a função de public/app.js. Saída: "OK". Execução: node scripts/2026-12-23_testa_rh_quadro_checklist.js
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync('public/app.js', 'utf8').replace(/\r\n/g, '\n');
const i = src.indexOf("const RH_SEL"), j = src.indexOf('\n}\n', i) + 3;
const ctx = { esc: s => String(s).replace(/</g, '&lt;'), rhData: d => d, RH_ETAPA_ICONE: { triagem: 'T' }, };
new Function('ctx', `with(ctx){ ${src.slice(i, j)}; ctx.f = rhQuadroChecklist; ctx.RH_SEL = RH_SEL; }`)(ctx); ctx.RH_SEL.add(2); ctx.RH_SEL.add(1);
const etapas = [{ cod: 'triagem', nome: 'Triagem' }, { cod: 'avaliacoes', nome: 'Avaliações' }, { cod: 'entrevista', nome: 'Entrevista' }];
const cards = [
  { id: 1, colaborador_nome: 'Ana <b>', etapa: 'avaliacoes', liberado: false, pendencias: ['a', 'b', 'c'], cargo_pretendido: 'Analista', nivel_pretendido: 'pleno' },
  { id: 2, colaborador_nome: 'Beto', etapa: 'triagem', liberado: true, pendencias: [] },
  { id: 3, colaborador_nome: 'Caio', etapa: 'entrevista', liberado: true, pendencias: [] }];
const h = ctx.f(cards, etapas, true);
assert(h.includes('data-avancar="2:avaliacoes"')); assert(!h.includes('data-avancar="3:')); assert(!h.includes('data-avancar="1:'));
assert(h.includes('+1 pendência') && h.includes('Ana &lt;b>') && h.includes('Analista Pl.'));
assert.strictEqual((h.match(/class="c ok"/g) || []).length, 1 + 0 + 2 - 0 - 0 === 3 ? 3 : 3); // Ana:1 (triagem), Beto:0, Caio:2
assert(!ctx.f(cards, etapas, false).includes('data-avancar')); assert.strictEqual(ctx.f([], etapas, true), '');
// seleção múltipla: caixa só em quem está pronto e tem próxima etapa; id 1 (não pronto) é descartado da seleção; barra com contagem
assert(h.includes('data-sel="2"') && h.includes('checked') && !h.includes('data-sel="1"') && !h.includes('data-sel="3"'));
assert(h.includes('data-sel-todos') && h.includes('id="rh-avancar-sel"') && h.includes('Avançar selecionados (1)') && !ctx.RH_SEL.has(1));
assert(!ctx.f(cards, etapas, false).includes('data-sel'));
console.log('OK');
