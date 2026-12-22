// Propósito: gerar PREVISÃO (não oficial) do licenciamento 2027 para as UFs que têm 2026 mas ainda não têm 2027, repetindo o padrão de 2026:
//   data 2026 = último dia útil do mês -> último dia útil do mesmo mês em 2027; = último dia do mês -> último dia do mês; senão mesmo dia/mês.
//   Fora da previsão (padrão instável/incompleto): PA, CE, AC, RJ, BA; e SP já está em _b.json. UFs sem dado 2026 (AL, AM, AP, MA, PE) não têm base.
// Entradas: scripts/2026-12-22_licenciamento_dados_a.json e _b.json. Saídas: scripts/2026-12-22_licenciamento_dados_c.json.
// Como executar: node scripts/2026-12-22_licenciamento_previsao_2027.js && node scripts/2026-12-22_licenciamento_gerar_calendario.js
const fs = require('fs');
const base = ['a', 'b'].flatMap(x => JSON.parse(fs.readFileSync(`scripts/2026-12-22_licenciamento_dados_${x}.json`, 'utf8')));
const EXCLUI = new Set(['PA', 'CE', 'AC', 'RJ', 'BA', 'SP']);
const tem2027 = new Set(base.filter(d => d.ano === 2027).map(d => d.UF));
const ult = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();                       // m = 1..12
const ultUtil = (a, m) => { let d = ult(a, m); while ([0, 6].includes(new Date(Date.UTC(a, m - 1, d)).getUTCDay())) d--; return d; };
const iso = (a, m, d) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
function mapeia(data) {
  const [a, m, d] = data.split('-').map(Number);
  if (d === ultUtil(a, m) && d !== ult(a, m)) return iso(a + 1, m, ultUtil(a + 1, m));
  if (d === ult(a, m)) return iso(a + 1, m, ult(a + 1, m));
  if (d === ultUtil(a, m)) return iso(a + 1, m, ultUtil(a + 1, m));
  return iso(a + 1, m, d);
}
const out = [];
for (const d of base.filter(x => x.ano === 2026 && !EXCLUI.has(x.UF) && !tem2027.has(x.UF))) {
  if (d.confianca === 'baixa' || Object.keys(d.prazos).length < 3) continue;
  const prazos = {}; for (const [k, v] of Object.entries(d.prazos)) prazos[k] = mapeia(v);
  out.push({ UF: d.UF, ano: 2027, prazos, fonte: `Previsão pelo padrão de 2026 (${d.fonte})`, confianca: 'previsao', observacao: 'NÃO OFICIAL: calendário 2027 ainda não publicado em 22/12/2026; repete o padrão de 2026 (último dia/dia útil do mês ou mesma data). Substituir quando publicado.' });
}
fs.writeFileSync('scripts/2026-12-22_licenciamento_dados_c.json', JSON.stringify(out, null, 1));
console.log('previsões 2027:', out.map(x => x.UF).join(', '));
