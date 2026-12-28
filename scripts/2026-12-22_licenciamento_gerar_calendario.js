// Propósito: gera public/licenciamento-calendario.js (prazos limite do licenciamento por UF, ano e final de placa) a partir dos JSON pesquisados em fontes oficiais.
// Entradas: scripts/2026-12-22_licenciamento_dados_a.json, _b.json e _c.json (UF, ano, prazos, fonte, confianca, observacao). Saídas: public/licenciamento-calendario.js.
// Como executar: node scripts/2026-12-22_licenciamento_gerar_calendario.js   (para atualizar no ano seguinte: edite/adicione entradas nos JSON e rode de novo)
const fs = require('fs');
const dados = ['a', 'b', 'c'].flatMap(x => JSON.parse(fs.readFileSync(`scripts/2026-12-22_licenciamento_dados_${x}.json`, 'utf8')));
const cal = {};
for (const d of dados) {
  if (!d.prazos || !Object.keys(d.prazos).length) continue;
  (cal[d.UF] = cal[d.UF] || {})[d.ano] = { prazos: d.prazos, fonte: d.fonte, confianca: d.confianca, observacao: d.observacao || '', conferido_em: d.conferido_em || '2026-12-22' };
}
const resumo = Object.keys(cal).sort().map(uf => uf + ': ' + Object.keys(cal[uf]).join(', ')).join(' | ');
fs.writeFileSync('public/licenciamento-calendario.js',
`// Prazo limite do licenciamento anual por UF, exercício e final da placa (último dia para licenciar sem infração).
// GERADO por scripts/2026-12-22_licenciamento_gerar_calendario.js — não edite à mão; atualize os JSON e gere de novo.
// Fontes oficiais (Detran/Fazenda de cada estado), conferidas entre 22 e 28/12/2026 (ver conferido_em). "confianca": alta = fonte oficial lida; media = fonte oficial parcial/resumo;
// baixa = dado incompleto ou não conferido (a tela avisa para conferir). Chaves de "prazos": final da placa ("5") ou, no PA, grupos de DOIS dígitos ("01,11,21,31").
// UFs/anos SEM entrada = calendário não localizado em fonte oficial: a tela pede o prazo ao aprovador. Cobertura: ${resumo}
window.LICENCIAMENTO_CALENDARIO = ${JSON.stringify(cal, null, 1)};
`);
console.log('UFs com dados:', Object.keys(cal).length, '|', resumo);
