// Propósito: cria a permissão fina "RH · benefícios" (rh_beneficios): vê e edita os valores de benefício por dia (vale-refeição, home office, vale-transporte), vê os valores do catálogo da aba Benefícios
//            e usa o "Pagamento do mês", SEM ver salário, periculosidade nem o desconto de 6% do VT (que revelaria o salário). Quem já tem "RH · remuneração e benefícios" continua vendo tudo.
// Entradas: api/index.js, public/app.js, scripts/2026-12-14_testa_beneficios_mensal.js. Saídas: os mesmos arquivos alterados (idempotente). Sem migração: as permissões são guardadas como JSON.
// Como executar: node scripts/2026-12-14_permissao_rh_beneficios_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b, todas) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return todas ? s.split(a).join(b) : s.replace(a, () => b); };

edita('api/index.js', s => {
  if (s.includes('rhVeBeneficios')) return s;
  s = troca(s, "const PERM_EXTRAS = ['rh_sensivel', 'rh_remuneracao'];", "const PERM_EXTRAS = ['rh_sensivel', 'rh_remuneracao', 'rh_beneficios'];");
  s = troca(s, "const RH_REMUNERACAO = ['salario', 'periculosidade_pct', 'vr_dia', 'home_office_dia', 'vt_dia'];", "const RH_REMUNERACAO = ['salario', 'periculosidade_pct', 'vr_dia', 'home_office_dia', 'vt_dia'];\n// Dos campos acima, os que a permissão \"RH · benefícios\" também libera (salário e periculosidade ficam só com \"remuneração\").\nconst RH_BENEF_VINC = ['vr_dia', 'home_office_dia', 'vt_dia'];");
  s = troca(s, "const rhVeRemuneracao = u => u.role === 'admin' || canView(u, 'rh_remuneracao');", "const rhVeRemuneracao = u => u.role === 'admin' || canView(u, 'rh_remuneracao');\nconst rhVeBeneficios = u => rhVeRemuneracao(u) || canView(u, 'rh_beneficios');");
  s = troca(s, "if (!rhVeRemuneracao(user)) RH_REMUNERACAO.forEach(c => { delete out[c]; });", "if (!rhVeRemuneracao(user)) RH_REMUNERACAO.forEach(c => { if (!(RH_BENEF_VINC.includes(c) && rhVeBeneficios(user))) delete out[c]; });");
  s = troca(s, "const permitidos = RH_CAMPOS_VINCULO.filter(c => rhVeRemuneracao(req.user) || !RH_REMUNERACAO.includes(c));", "const permitidos = RH_CAMPOS_VINCULO.filter(c => rhVeRemuneracao(req.user) || !RH_REMUNERACAO.includes(c) || (RH_BENEF_VINC.includes(c) && rhVeBeneficios(req.user)));", true);
  s = troca(s, "      remuneracao: rhVeRemuneracao(req.user) || rhEhProprio(req.user, colab),\n      dossie: podeDossie,", "      remuneracao: rhVeRemuneracao(req.user) || rhEhProprio(req.user, colab),\n      beneficios: rhVeBeneficios(req.user),\n      dossie: podeDossie,");
  s = troca(s, "if (!rhVeRemuneracao(req.user)) return res.status(403).json({ error: 'Os valores de benefício são restritos a quem vê remuneração.' });", "if (!rhVeBeneficios(req.user)) return res.status(403).json({ error: 'Os valores de benefício exigem a permissão “RH · benefícios”.' });", true);
  s = troca(s, "app.get('/api/rh/beneficios', requireAuth, requireViewAny(['rh']), h(async (req, res) => {\n  const verCusto = rhVeRemuneracao(req.user);", "app.get('/api/rh/beneficios', requireAuth, requireViewAny(['rh']), h(async (req, res) => {\n  const verCusto = rhVeBeneficios(req.user);");
  s = troca(s, "  res.json({ catalogo, ...beneficiosMensal.calcularMes(", "  const calc = { catalogo, ...beneficiosMensal.calcularMes(");
  s = troca(s, "desligamento: v.desligamento ? String(v.desligamento).slice(0, 10) : null }, catalogo)), ferias) });", "desligamento: v.desligamento ? String(v.desligamento).slice(0, 10) : null }, catalogo)), ferias) };\n  // O desconto de 6% do VT revela o salário (desconto ÷ 0,06): quem vê só benefícios não recebe o desconto nem o aviso de salário ausente.\n  if (!rhVeRemuneracao(req.user)) {\n    calc.totais.desconto_vt = null;\n    calc.linhas = calc.linhas.map(l => ({ ...l, desconto_vt: null, memoria: l.memoria.replace(/, desconto do colaborador [^(]*\\(até 6% do salário\\)/, ''), avisos: l.avisos.filter(a => !/Sem salário base/.test(a)) }));\n  }\n  res.json(calc);");
  return s;
});

edita('public/app.js', s => {
  if (s.includes('rh_beneficios')) return s;
  s = troca(s, "const PERM_EXTRAS = ['rh_sensivel','rh_remuneracao'];", "const PERM_EXTRAS = ['rh_sensivel','rh_remuneracao','rh_beneficios'];");
  s = troca(s, "  rh_remuneracao: 'RH · remuneração e benefícios'\n", "  rh_remuneracao: 'RH · remuneração e benefícios',\n  rh_beneficios: 'RH · benefícios (valores por dia, sem salário)'\n");
  // ficha (leitura)
  s = troca(s, "  const ed = d.pode.editar, rem = d.pode.remuneracao;", "  const ed = d.pode.editar, rem = d.pode.remuneracao, ben = rem || d.pode.beneficios;");
  s = troca(s, "    ${rem ? `<div class=\"rh-sec\"><h4>Remuneração e benefícios <span class=\"rh-lgpd\">restrito</span></h4>", "    ${ben ? `<div class=\"rh-sec\"><h4>${rem ? 'Remuneração e benefícios' : 'Benefícios'} <span class=\"rh-lgpd\">restrito</span></h4>");
  s = troca(s, "        ${linha('Salário base', v.salario != null ? brl(Number(v.salario)) : '—')}\n        ${linha('Periculosidade', v.periculosidade_pct != null ? Number(v.periculosidade_pct) + '%' : '—')}", "        ${rem ? linha('Salário base', v.salario != null ? brl(Number(v.salario)) : '—') : ''}\n        ${rem ? linha('Periculosidade', v.periculosidade_pct != null ? Number(v.periculosidade_pct) + '%' : '—') : ''}");
  // formulário
  s = troca(s, "  const rem = d.pode.remuneracao;\n  const nivelHab", "  const rem = d.pode.remuneracao, ben = rem || d.pode.beneficios;\n  const nivelHab");
  s = troca(s, "    ${rem ? `<div class=\"form-row\">\n      ${fld('vc-salario', 'Salário base (R$)', 'number', v.salario == null ? '' : v.salario, 'step=\"0.01\" min=\"0\"')}\n      ${fld('vc-periculosidade_pct', 'Periculosidade (%)', 'number', v.periculosidade_pct == null ? '' : v.periculosidade_pct, 'step=\"0.01\" min=\"0\" max=\"100\"')}\n    </div>\n    <div class=\"form-row\">",
    "    ${ben ? `${rem ? `<div class=\"form-row\">\n      ${fld('vc-salario', 'Salário base (R$)', 'number', v.salario == null ? '' : v.salario, 'step=\"0.01\" min=\"0\"')}\n      ${fld('vc-periculosidade_pct', 'Periculosidade (%)', 'number', v.periculosidade_pct == null ? '' : v.periculosidade_pct, 'step=\"0.01\" min=\"0\" max=\"100\"')}\n    </div>` : ''}\n    <div class=\"form-row\">");
  s = troca(s, "        if (rem) ['salario', 'periculosidade_pct', 'vr_dia',", "        if (ben) ['salario', 'periculosidade_pct', 'vr_dia',");
  s = troca(s, "    if (!rem || !$('#vc-vr_dia')) return;", "    if (!ben || !$('#vc-vr_dia')) return;");
  // desconto do VT só quando o servidor o enviou
  s = troca(s, "<span>desconto do colaborador: ${brl(r.totais.desconto_vt)} · líquido da empresa: ${brl(r.totais.vt - r.totais.desconto_vt)}</span>", "<span>${r.totais.desconto_vt == null ? 'o desconto do colaborador sai na folha' : 'desconto do colaborador: ' + brl(r.totais.desconto_vt) + ' · líquido da empresa: ' + brl(r.totais.vt - r.totais.desconto_vt)}</span>");
  s = troca(s, "${brl(l.vt_dia)}/dia · desc. ${brl(l.desconto_vt)}</small>", "${brl(l.vt_dia)}/dia${l.desconto_vt == null ? '' : ' · desc. ' + brl(l.desconto_vt)}</small>");
  s = troca(s, "Vale-transporte: ${brl(r.totais.vt)} (desconto do colaborador ${brl(r.totais.desconto_vt)})", "Vale-transporte: ${brl(r.totais.vt)}${r.totais.desconto_vt == null ? '' : ' (desconto do colaborador ' + brl(r.totais.desconto_vt) + ')'}");
  s = troca(s, "com o valor por dia do vínculo; o desconto do colaborador é de até 6% do salário base, limitado ao VT.", "com o valor por dia do vínculo; o desconto do colaborador é de até 6% do salário base, limitado ao VT (só aparece para quem vê salário).");
  return s;
});

edita('scripts/2026-12-14_testa_beneficios_mensal.js', s => s.includes('desconto do colaborador [^(]') ? s : s.replace("console.log('OK');", "// quem vê só benefícios não pode receber o desconto (revelaria o salário): a regex da API tira o trecho da memória\nr = B.calcularColaborador({ ...vt, modelo_trabalho: 'presencial' }, cal, []); assert(/desconto do colaborador/.test(r.memoria));\nconst semDesc = r.memoria.replace(/, desconto do colaborador [^(]*\\(até 6% do salário\\)/, ''); assert(!/desconto|180/.test(semDesc) && /VT: 19 dias presenciais/.test(semDesc));\nconsole.log('OK');"));
console.log('ok');
