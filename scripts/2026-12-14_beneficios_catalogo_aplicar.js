// Propósito: faz o VR e o auxílio home office virem SEMPRE da aba Benefícios (catálogo erp_rh_beneficios) e pré-preenche esses valores no vínculo conforme o modelo de trabalho/regime.
//            Catálogo -> VR = benefício ativo, categoria 'alimentacao', periodicidade 'dia'; Home office = benefício ativo, periodicidade 'dia', nome com "home office".
// Entradas: src/beneficios-mensal.js, api/index.js, public/app.js, scripts/2026-12-14_testa_beneficios_mensal.js. Saídas: os mesmos arquivos alterados (idempotente).
// Como executar: node scripts/2026-12-14_beneficios_catalogo_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };

edita('src/beneficios-mensal.js', s => {
  if (s.includes('valoresDoCatalogo')) return s;
  s = troca(s, "// v: vínculo {", `// Valores por dia vindos da aba Benefícios: VR = benefício ativo de categoria alimentação cobrado por dia; home office = benefício ativo por dia com "home office" no nome.
function valoresDoCatalogo(beneficios) {
  const dia = (beneficios || []).filter(b => b.ativo !== false && b.periodicidade === 'dia');
  const pega = b => b ? { id: b.id, nome: b.nome, valor: Number(b.custo_empresa) || 0 } : null;
  return { vr: pega(dia.find(b => b.categoria === 'alimentacao')), ho: pega(dia.find(b => /home[\\s-]*office/i.test(b.nome))) };
}
// Troca os valores do vínculo pelos do catálogo (o que estava no vínculo fica em *_cadastro, para conferência). Sem item no catálogo, mantém o do vínculo.
function aplicarCatalogo(v, cat) {
  return { ...v, vr_cadastro: Number(v.vr_dia) || 0, ho_cadastro: Number(v.home_office_dia) || 0,
    vr_dia: cat && cat.vr ? cat.vr.valor : v.vr_dia, home_office_dia: cat && cat.ho ? cat.ho.valor : v.home_office_dia };
}

// v: vínculo {`);
  s = troca(s, "'Sem valor de vale-refeição nem de home office no cadastro.'", "'Sem valor de vale-refeição nem de home office na aba Benefícios.'");
  s = troca(s, "' sem valor de home office/dia no cadastro.'", "' sem valor de home office/dia na aba Benefícios.'");
  s = troca(s, "  const memoria = [vr ? `VR: ${diasVR} dias úteis × ${brl(vr)}` : '',", "  const dif = (usado, cad) => cad && Math.abs(cad - usado) > 0.004;\n  const memoria = [vr ? `VR: ${diasVR} dias úteis × ${brl(vr)}` + (dif(vr, v.vr_cadastro) ? ` (o vínculo tinha ${brl(v.vr_cadastro)}/dia)` : '') : '',");
  s = troca(s, "ho && diasHO ? `Home office: ${diasHO} dia${diasHO > 1 ? 's' : ''} × ${brl(ho)}` : ''", "ho && diasHO ? `Home office: ${diasHO} dia${diasHO > 1 ? 's' : ''} × ${brl(ho)}` + (dif(ho, v.ho_cadastro) ? ` (o vínculo tinha ${brl(v.ho_cadastro)}/dia)` : '') : ''");
  s = troca(s, "modelo, regime: v.regime || 'regular',", "vr_cadastro: v.vr_cadastro || 0, ho_cadastro: v.ho_cadastro || 0, divergente: dif(vr, v.vr_cadastro) || dif(ho, v.ho_cadastro), modelo, regime: v.regime || 'regular',");
  s = troca(s, "com_aviso: linhas.filter(l => l.avisos.length).length }", "com_aviso: linhas.filter(l => l.avisos.length).length, divergentes: linhas.filter(l => l.divergente).length }");
  s = troca(s, "module.exports = { calendarioMes,", "module.exports = { valoresDoCatalogo, aplicarCatalogo, calendarioMes,");
  return s;
});

edita('api/index.js', s => {
  if (s.includes('/api/rh/beneficios/valores-dia')) return s;
  s = troca(s, "  const cal = beneficiosMensal.calendarioMes(mes);\n  const vinculos = await query(`", "  const cal = beneficiosMensal.calendarioMes(mes);\n  const catalogo = beneficiosMensal.valoresDoCatalogo(await query('SELECT id, nome, categoria, periodicidade, custo_empresa, ativo FROM erp_rh_beneficios'));\n  const vinculos = await query(`");
  s = troca(s, "  res.json(beneficiosMensal.calcularMes(mes, vinculos.map(v => ({ ...v, admissao:", "  res.json({ catalogo, ...beneficiosMensal.calcularMes(mes, vinculos.map(v => beneficiosMensal.aplicarCatalogo({ ...v, admissao:");
  s = troca(s, "desligamento: v.desligamento ? String(v.desligamento).slice(0, 10) : null })), ferias));", "desligamento: v.desligamento ? String(v.desligamento).slice(0, 10) : null }, catalogo)), ferias) });");
  s = troca(s, "app.get('/api/rh/beneficios', requireAuth, requireViewAny(['rh']), h(async (req, res) => {", `// Valores por dia da aba Benefícios (vale-refeição e home office), para pré-preencher o vínculo conforme o modelo de trabalho. Só quem vê remuneração.
app.get('/api/rh/beneficios/valores-dia', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  if (!rhVeRemuneracao(req.user)) return res.status(403).json({ error: 'Os valores de benefício são restritos a quem vê remuneração.' });
  res.json(beneficiosMensal.valoresDoCatalogo(await query('SELECT id, nome, categoria, periodicidade, custo_empresa, ativo FROM erp_rh_beneficios')));
}));

app.get('/api/rh/beneficios', requireAuth, requireViewAny(['rh']), h(async (req, res) => {`);
  return s;
});

edita('public/app.js', s => {
  if (s.includes('vc-benef-nota')) return s;
  s = troca(s, "    <div class=\"chip-row\">\n      <label class=\"check-chip\"><input type=\"checkbox\" id=\"vc-totalpass\"", "    <div class=\"rh-custo-nota\" id=\"vc-benef-nota\" style=\"margin-top:0\"></div>\n    <div class=\"chip-row\">\n      <label class=\"check-chip\"><input type=\"checkbox\" id=\"vc-totalpass\"");
  s = troca(s, "  rhLigarSelectCargo('vc-cargo', sincronizar);\n  sincronizar();", `  // Vale-refeição e home office vêm da aba Benefícios e acompanham o modelo de trabalho e o regime (confiança não recebe home office; presencial também não).
  const preencherBeneficios = async () => {
    if (!rem || !$('#vc-vr_dia')) return;
    let val; try { val = await api('/api/rh/beneficios/valores-dia'); } catch (e) { return; }
    const mod = $('#vc-modelo_trabalho').value, reg = $('#vc-regime').value, brlc = x => brl(Number(x));
    const semHO = mod === 'presencial' || ((mod === 'home_office' || mod === 'externo') && reg === 'confianca');
    if (val.vr) $('#vc-vr_dia').value = val.vr.valor;
    if (semHO) $('#vc-home_office_dia').value = ''; else if (val.ho) $('#vc-home_office_dia').value = val.ho.valor;
    $('#vc-benef-nota').textContent = 'Valores preenchidos pela aba Benefícios: ' + (val.vr ? 'vale-refeição ' + brlc(val.vr.valor) + '/dia' : 'sem vale-refeição cadastrado')
      + ' · ' + (semHO ? 'sem auxílio home office para este modelo/regime' : val.ho ? 'home office ' + brlc(val.ho.valor) + '/dia' : 'sem auxílio home office cadastrado') + '.';
  };
  ['vc-regime', 'vc-modelo_trabalho'].forEach(x => { const e2 = $('#' + x); if (e2) e2.addEventListener('change', preencherBeneficios); });
  if (novo) preencherBeneficios();
  rhLigarSelectCargo('vc-cargo', sincronizar);
  sincronizar();`);
  // aviso de divergência no card
  s = troca(s, "<span>${r.totais.pessoas} pessoa(s)${r.totais.com_aviso ?", "<span>${r.totais.pessoas} pessoa(s)${r.totais.divergentes ? ' · ' + r.totais.divergentes + ' com valor do vínculo diferente da aba' : ''}${r.totais.com_aviso ?");
  s = troca(s, "O vale-refeição vale para todos os dias úteis;", "Os valores por dia vêm sempre da aba Benefícios (\" + (r.catalogo && r.catalogo.vr ? esc(r.catalogo.vr.nome) : 'vale-refeição') + \" e \" + (r.catalogo && r.catalogo.ho ? esc(r.catalogo.ho.nome) : 'home office') + \"), não do que está digitado no vínculo. O vale-refeição vale para todos os dias úteis;");
  return s;
});
edita('scripts/2026-12-14_testa_beneficios_mensal.js', s => {
  if (s.includes('valoresDoCatalogo')) return s;
  return s.replace("console.log('OK');", `// catálogo: VR = alimentação por dia; HO = "Home-Office" por dia; inativo/mensal ignorados
const cat = B.valoresDoCatalogo([{ id: 5, nome: 'Auxílio Home-Office', categoria: 'bem_estar', periodicidade: 'dia', custo_empresa: 10, ativo: true }, { id: 1, nome: 'Flash Benefícios', categoria: 'alimentacao', periodicidade: 'dia', custo_empresa: 33, ativo: true },
  { id: 9, nome: 'Outro alimentação', categoria: 'alimentacao', periodicidade: 'mensal', custo_empresa: 500, ativo: true }, { id: 8, nome: 'Home Office antigo', categoria: 'bem_estar', periodicidade: 'dia', custo_empresa: 99, ativo: false }]);
assert.deepStrictEqual([cat.vr.valor, cat.ho.valor], [33, 10]);
let v2 = B.aplicarCatalogo({ ...base, vr_dia: 31, home_office_dia: null, modelo_trabalho: 'externo' }, cat); r = B.calcularColaborador(v2, cal, []);
assert.deepStrictEqual([r.vr_total, r.ho_total, r.divergente], [627, 190, true]); assert(/vínculo tinha R\\$\\s?31,00/.test(r.memoria));
assert.strictEqual(B.aplicarCatalogo({ ...base }, { vr: null, ho: null }).vr_dia, 33);
console.log('OK');`);
});
console.log('ok');
