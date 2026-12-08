// Propósito: acrescenta ao api/index.js as rotas do detalhamento (sub-subcategoria) do Orçamento Anual: GET/POST /api/budgets/:year/subs.
// Entradas: api/index.js (CRLF). Saídas: api/index.js alterado (idempotente).
// Como executar: node scripts/2026-12-08_orcamento_subcategorias_api.js (na raiz do projeto).
const fs = require('fs');
const f = 'api/index.js';
let s = fs.readFileSync(f, 'utf8');
if (s.includes("'/api/budgets/:year/subs'")) { console.log('já aplicado'); process.exit(0); }
const eol = s.includes('\r\n') ? '\r\n' : '\n';
const ancora = "// Remove a categoria inteira — todos os centros de custo dela junto.";
if (!s.includes(ancora)) throw new Error('âncora não encontrada');
const bloco = `// Detalhamento de uma linha do orçamento em sub-categorias (ex.: Viáticos > Alimentação, Hospedagem...).
// A linha continua existindo em erp_budgets com o TOTAL de cada mês (a soma das sub-categorias), então
// Orçado x Realizado, KPIs e exportações seguem iguais; erp_budget_subs guarda só o detalhe.
const ORC_DETALHAVEIS = ['Viáticos'];
const orcSemTabela = e => e && (e.code === '42P01' || /erp_budget_subs/.test(String(e.message || '')));
app.get('/api/budgets/:year/subs', requireAuth, requireViewAny(['orcamento','orcadoreal']), h(async (req, res) => {
  try {
    res.json(await query('SELECT type, category, cost_center, sub, month, amount FROM erp_budget_subs WHERE year = $1 ORDER BY category, cost_center, sub, month', [Number(req.params.year)]));
  } catch (e) { if (orcSemTabela(e)) return res.json([]); throw e; }
}));
// Substitui o detalhamento de UMA linha (categoria + centro de custo) e regrava o total dela em erp_budgets.
// Corpo: { category, cost_center, subs: [{ sub, valores: [12 números] }] }. subs vazio = remove o detalhamento (o total fica como está).
app.post('/api/budgets/:year/subs', requireAuth, requireEdit('orcamento'), h(async (req, res) => {
  const year = Number(req.params.year);
  if (!year || year < 2000 || year > 2100) return res.status(400).json({ error: 'Ano inválido.' });
  const category = sanitize(req.body.category), cc = sanitize(req.body.cost_center) || '';
  if (!ORC_DETALHAVEIS.includes(category)) return res.status(400).json({ error: 'Esta categoria não aceita detalhamento.' });
  const subs = Array.isArray(req.body.subs) ? req.body.subs : [];
  const limpas = [], vistos = new Set();
  for (const x of subs) {
    const nome = String(sanitize(x && x.sub) || '').slice(0, 60);
    if (!nome) return res.status(400).json({ error: 'Toda sub-categoria precisa de um nome.' });
    if (vistos.has(nome.toLowerCase())) return res.status(400).json({ error: 'Sub-categoria repetida: ' + nome + '.' });
    vistos.add(nome.toLowerCase());
    const v = Array.isArray(x.valores) ? x.valores.slice(0, 12).map(Number) : [];
    while (v.length < 12) v.push(0);
    if (v.some(n => !isFinite(n) || n < 0)) return res.status(400).json({ error: 'Valores inválidos em ' + nome + '.' });
    limpas.push({ nome, v });
  }
  try {
    await query('DELETE FROM erp_budget_subs WHERE year=$1 AND type=$2 AND category=$3 AND cost_center=$4', [year, 'despesa', category, cc]);
    for (const x of limpas) for (let m = 1; m <= 12; m++) {
      await query('INSERT INTO erp_budget_subs (year, type, category, cost_center, sub, month, amount) VALUES ($1,$2,$3,$4,$5,$6,$7)', [year, 'despesa', category, cc, x.nome, m, x.v[m - 1]]);
    }
  } catch (e) {
    if (orcSemTabela(e)) return res.status(409).json({ error: 'O detalhamento do orçamento precisa de uma atualização do banco (migração 2026-12-08-orcamento-subcategorias.sql). Peça para aplicá-la e tente de novo.' });
    throw e;
  }
  if (limpas.length) for (let m = 1; m <= 12; m++) {
    const total = limpas.reduce((q, x) => q + x.v[m - 1], 0);
    await query(\`INSERT INTO erp_budgets (year, month, type, category, cost_center, amount) VALUES ($1,$2,'despesa',$3,$4,$5)
      ON CONFLICT (year, month, type, category, cost_center) DO UPDATE SET amount = excluded.amount\`, [year, m, category, cc, total]);
  }
  res.json({ ok: true });
}));
// Apagar a linha/categoria do orçamento leva o detalhamento junto.
const orcLimpaSubs = async (year, category, cc) => {
  try {
    if (cc === undefined) await query("DELETE FROM erp_budget_subs WHERE year=$1 AND type='despesa' AND category=$2", [year, category]);
    else await query("DELETE FROM erp_budget_subs WHERE year=$1 AND type='despesa' AND category=$2 AND cost_center=$3", [year, category, cc]);
  } catch (e) { if (!orcSemTabela(e)) throw e; }
};

`.split('\n').join(eol);
s = s.replace(ancora, bloco + ancora);
// limpeza nos DELETEs existentes
const a1 = "  await query('DELETE FROM erp_budgets WHERE year=$1 AND type=$2 AND category=$3', [Number(req.params.year), type, category]);";
const a2 = "  await query('DELETE FROM erp_budgets WHERE year=$1 AND type=$2 AND category=$3 AND cost_center=$4',";
if (!s.includes(a1) || !s.includes(a2)) throw new Error('DELETEs não encontrados');
s = s.replace(a1, a1 + eol + "  if (type === 'despesa') await orcLimpaSubs(Number(req.params.year), category);");
s = s.replace(a2 + eol + "    [Number(req.params.year), type, category, sanitize(cost_center) || '']);",
  a2 + eol + "    [Number(req.params.year), type, category, sanitize(cost_center) || '']);" + eol + "  if (type === 'despesa') await orcLimpaSubs(Number(req.params.year), category, sanitize(cost_center) || '');");
fs.writeFileSync(f, s);
console.log('aplicado');
