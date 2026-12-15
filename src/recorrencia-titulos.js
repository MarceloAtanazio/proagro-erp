// Recorrência de títulos a pagar: gera os vencimentos mensais de uma série (ex.: aluguel de jan a dez/2027).
// Funções puras, sem banco. Usado por POST /api/payables (api/index.js) e pelo teste scripts/2026-12-15_testa_recorrencia_titulos.js.
const { ehFeriado, d10, soma } = require('./ferias-regras');

const MAX_REPETICOES = 36;
const AJUSTES = ['manter', 'anterior', 'proximo'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const fimDeSemana = i => { const [y, m, d] = d10(i).split('-').map(Number); const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return w === 0 || w === 6; };
const diaUtil = i => !fimDeSemana(i) && !ehFeriado(i);

// Vencimento do mês i (0 = o primeiro): mantém o dia do mês; em mês mais curto, usa o último dia (31 → 28/29/30).
function vencimentoDoMes(primeiro, i) {
  const [y, m, d] = d10(primeiro).split('-').map(Number);
  const t = (m - 1) + i, ano = y + Math.floor(t / 12), mes = ((t % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  return `${ano}-${String(mes + 1).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

// ajuste: 'manter' (não mexe), 'anterior' (volta ao dia útil anterior), 'proximo' (avança ao próximo dia útil).
function ajustarDiaUtil(data, ajuste) {
  if (ajuste !== 'anterior' && ajuste !== 'proximo') return d10(data);
  const passo = ajuste === 'anterior' ? -1 : 1;
  let x = d10(data);
  for (let k = 0; k < 10 && !diaUtil(x); k++) x = soma(x, passo);
  return x;
}

// Devolve [{ vencimento, rotulo }] com `quantidade` títulos (incluindo o primeiro). rotulo = "jan/2027" (mês nominal, antes do ajuste).
function gerarVencimentos(primeiro, quantidade, ajuste) {
  const n = Math.floor(Number(quantidade));
  if (!Number.isFinite(n) || n < 1 || n > MAX_REPETICOES) throw new Error(`Quantidade de lançamentos deve ficar entre 1 e ${MAX_REPETICOES}.`);
  const aj = AJUSTES.includes(ajuste) ? ajuste : 'manter';
  const out = [];
  for (let i = 0; i < n; i++) {
    const nominal = vencimentoDoMes(primeiro, i);
    out.push({ vencimento: ajustarDiaUtil(nominal, aj), rotulo: `${MESES[Number(nominal.slice(5, 7)) - 1]}/${nominal.slice(0, 4)}` });
  }
  return out;
}

module.exports = { MAX_REPETICOES, AJUSTES, gerarVencimentos, vencimentoDoMes, ajustarDiaUtil };
