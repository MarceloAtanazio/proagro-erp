// Propósito: escala de sobreaviso dos técnicos de campo. Os dias de sobreaviso (fim de semana/feriado) marcados em calendário por pessoa somam vale-refeição e home office
//            no "Pagamento do mês" (sem vale-transporte). Tela de escala (matriz pessoa x dias não úteis do mês, com preenchimento em lote), API, cálculo, tela/PDF/Excel.
// Entradas: src/beneficios-mensal.js, api/index.js, public/app.js, public/styles.css, scripts/2026-12-14_testa_beneficios_mensal.js. Tabela nova: supabase/migrations/2026-12-14-rh-sobreaviso.sql.
// Saídas: os mesmos arquivos alterados (idempotente). Como executar: node scripts/2026-12-14_sobreaviso_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };

edita('src/beneficios-mensal.js', s => {
  if (s.includes('dias_sobreaviso')) return s;
  // calendário: dias não úteis (fim de semana e feriado) = dias em que o sobreaviso pode ser marcado
  s = troca(s, "  const dias = diasDoMes(mes), uteis = [], feriados = [], feriadosFimSemana = [];\n  let fimSemana = 0;", "  const dias = diasDoMes(mes), uteis = [], feriados = [], feriadosFimSemana = [], naoUteis = [];\n  let fimSemana = 0;");
  s = troca(s, "    if (w === 0 || w === 6) { fimSemana++;", "    if (w === 0 || w === 6 || ehFeriado(d)) naoUteis.push({ data: d, dia: ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][w], feriado: ehFeriado(d) ? nomeFeriado(d) : null });\n    if (w === 0 || w === 6) { fimSemana++;");
  s = troca(s, "return { mes, primeiro: dias[0], ultimo: dias[dias.length - 1], uteis, feriados, feriadosFimSemana,", "return { mes, primeiro: dias[0], ultimo: dias[dias.length - 1], uteis, feriados, feriadosFimSemana, naoUteis,");
  // cálculo
  s = troca(s, "function calcularColaborador(v, cal, ferias) {", "function calcularColaborador(v, cal, ferias, sobreaviso) {");
  s = troca(s, "  const avisos = [];\n  if (querVT && !vtDia)", `  // Sobreaviso: cada dia marcado que NÃO é dia útil (fim de semana/feriado) soma um dia de VR e um de home office (sem VT). Dia útil marcado já é pago normalmente: vira aviso.
  const marcados = [...new Set((sobreaviso || []).map(d10))].filter(d => d >= cal.primeiro && d <= cal.ultimo);
  const diasSobre = marcados.filter(d => !cal.uteis.includes(d)).length, sobreEmUtil = marcados.filter(d => cal.uteis.includes(d));
  const avisos = [];
  if (sobreEmUtil.length) avisos.push('Sobreaviso marcado em dia útil (' + sobreEmUtil.map(brData).join(', ') + '): já é pago como dia útil, não foi somado de novo.');
  if (querVT && !vtDia)`);
  s = troca(s, "  const memoria = [", "  const memoria = [diasSobre ? `Sobreaviso: ${diasSobre} dia${diasSobre > 1 ? 's' : ''} × (${brl(vr)} VR + ${brl(ho)} home office)` : '', ");
  s = troca(s, "return { dias_uteis: diasVR, vr_dia: vr, vr_total: r2(diasVR * vr),", "return { dias_uteis: diasVR, dias_sobreaviso: diasSobre, vr_dia: vr, vr_total: r2((diasVR + diasSobre) * vr),");
  s = troca(s, "ho_total: r2(diasHO * ho), dias_vt:", "ho_total: r2((diasHO + diasSobre) * ho), dias_vt:");
  s = troca(s, "total: r2(diasVR * vr + diasHO * ho + vtTotal),", "total: r2((diasVR + diasSobre) * vr + (diasHO + diasSobre) * ho + vtTotal),");
  s = troca(s, "function calcularMes(mes, vinculos, feriasPorVinculo) {", "function calcularMes(mes, vinculos, feriasPorVinculo, sobrePorVinculo) {");
  s = troca(s, "calcularColaborador(v, cal, (feriasPorVinculo || {})[v.id]) }", "calcularColaborador(v, cal, (feriasPorVinculo || {})[v.id], (sobrePorVinculo || {})[v.id]) }");
  s = troca(s, "vt: soma('vt_total'),", "vt: soma('vt_total'), dias_sobreaviso: soma('dias_sobreaviso'),");
  return s;
});

edita('api/index.js', s => {
  if (s.includes('erp_rh_sobreaviso')) return s;
  s = troca(s, "  const ferias = {};\n  gozos.forEach(", "  const sobreRows = vinculos.length ? await query('SELECT vinculo_id, data FROM erp_rh_sobreaviso WHERE vinculo_id = ANY($1::int[]) AND data BETWEEN $2::date AND $3::date', [vinculos.map(v => v.id), cal.primeiro, cal.ultimo]) : [];\n  const sobre = {};\n  sobreRows.forEach(r => { (sobre[r.vinculo_id] ||= []).push(String(r.data).slice(0, 10)); });\n  const ferias = {};\n  gozos.forEach(");
  s = troca(s, "desligamento: v.desligamento ? String(v.desligamento).slice(0, 10) : null }, catalogo)), ferias) };", "desligamento: v.desligamento ? String(v.desligamento).slice(0, 10) : null }, catalogo)), ferias, sobre) };");
  s = troca(s, "// Valores por dia da aba Benefícios (vale-refeição e home office), para pré-preencher", `// Escala de sobreaviso do mês: matriz pessoa x dias não úteis (fim de semana e feriado). Dia marcado soma VR e home office no Pagamento do mês.
async function rhSobreavisoPessoas(mes) {
  const cal = beneficiosMensal.calendarioMes(mes);
  const vinculos = await query(\`
    SELECT v.id, v.departamento, v.modelo_trabalho, c.name AS colaborador_nome
      FROM erp_rh_vinculos v JOIN erp_colaboradores c ON c.id = v.colaborador_id
     WHERE c.ativo = true AND c.arquivado_em IS NULL AND v.admissao <= $2::date AND (v.desligamento IS NULL OR v.desligamento >= $1::date)\`, [cal.primeiro, cal.ultimo]);
  const marcados = vinculos.length ? await query('SELECT vinculo_id, data FROM erp_rh_sobreaviso WHERE vinculo_id = ANY($1::int[]) AND data BETWEEN $2::date AND $3::date', [vinculos.map(v => v.id), cal.primeiro, cal.ultimo]) : [];
  const por = {};
  marcados.forEach(r => { (por[r.vinculo_id] ||= []).push(String(r.data).slice(0, 10)); });
  const pessoas = vinculos.map(v => ({ vinculo_id: v.id, nome: v.colaborador_nome, departamento: v.departamento || '', modelo: v.modelo_trabalho || 'presencial',
    campo: v.modelo_trabalho === 'externo' || /campo/i.test(v.departamento || ''), dias: (por[v.id] || []).sort() })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { cal, pessoas };
}
app.get('/api/rh/sobreaviso', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  if (!rhVeBeneficios(req.user)) return res.status(403).json({ error: 'A escala de sobreaviso exige a permissão “RH · benefícios”.' });
  const mes = String(req.query.mes || '');
  if (!/^\\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  const { cal, pessoas } = await rhSobreavisoPessoas(mes);
  res.json({ mes, dias_possiveis: cal.naoUteis, pessoas });
}));
// Grava a escala do mês das pessoas enviadas: { mes, escala: { [vinculo_id]: ['AAAA-MM-DD', ...] } }. Substitui o mês dessas pessoas; só aceita dias não úteis do mês.
app.put('/api/rh/sobreaviso', requireAuth, requireEdit('rh'), h(async (req, res) => {
  if (!rhVeBeneficios(req.user)) return res.status(403).json({ error: 'A escala de sobreaviso exige a permissão “RH · benefícios”.' });
  const mes = String((req.body || {}).mes || '');
  if (!/^\\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  const escala = (req.body || {}).escala;
  if (!escala || typeof escala !== 'object') return res.status(400).json({ error: 'Escala inválida.' });
  const { cal, pessoas } = await rhSobreavisoPessoas(mes);
  const validos = new Set(pessoas.map(p => p.vinculo_id)), permitidos = new Set(cal.naoUteis.map(d => d.data));
  let salvos = 0, dias = 0;
  for (const [idTxt, lista] of Object.entries(escala)) {
    const id = Number(idTxt);
    if (!validos.has(id) || !Array.isArray(lista)) continue;
    const novos = [...new Set(lista.map(String))].filter(d => isDate(d) && permitidos.has(d));
    await query('DELETE FROM erp_rh_sobreaviso WHERE vinculo_id=$1 AND data BETWEEN $2::date AND $3::date', [id, cal.primeiro, cal.ultimo]);
    if (novos.length) await query('INSERT INTO erp_rh_sobreaviso (vinculo_id, data, criado_por) SELECT $1, unnest($2::date[]), $3', [id, novos, req.user.id]);
    salvos++; dias += novos.length;
  }
  res.json({ ok: true, pessoas: salvos, dias });
}));

// Valores por dia da aba Benefícios (vale-refeição e home office), para pré-preencher`);
  s = troca(s, "  'PUT /api/rh/vinculos/:id':", "  'PUT /api/rh/sobreaviso': req => `Atualizou a escala de sobreaviso de ${req.body.mes}`,\n  'PUT /api/rh/vinculos/:id':");
  return s;
});

edita('public/app.js', s => {
  if (s.includes('rhSobreavisoModal')) return s;
  // tela
  s = troca(s, "<th class=\"num\">Vale-transporte</th><th class=\"num\">Total</th>", "<th class=\"num\">Vale-transporte</th><th class=\"num\">Sobreaviso</th><th class=\"num\">Total</th>");
  s = troca(s, "\n          <td class=\"num\"><b>${brl(l.total)}</b></td></tr>`).join('')}", "\n          <td class=\"num\">${l.dias_sobreaviso ? l.dias_sobreaviso + (l.dias_sobreaviso === 1 ? ' dia' : ' dias') : '—'}</td>\n          <td class=\"num\"><b>${brl(l.total)}</b></td></tr>`).join('')}");
  s = troca(s, "<div><small>Vale-refeição</small><b>${brl(r.totais.vr)}</b></div>", "<div><small>Vale-refeição</small><b>${brl(r.totais.vr)}</b>${r.totais.dias_sobreaviso ? `<span>inclui ${r.totais.dias_sobreaviso} dia(s) de sobreaviso (também no home office)</span>` : ''}</div>");
  s = troca(s, "<button class=\"btn sm\" id=\"rh-pm-excel\">⬇ Excel</button>", "<button class=\"btn sm\" id=\"rh-pm-sobre\">Escala de sobreaviso</button><button class=\"btn sm\" id=\"rh-pm-excel\">⬇ Excel</button>");
  s = troca(s, "  $('#rh-pm-excel').onclick = () => ultimo && rhPagamentoMesExcel(ultimo);", "  $('#rh-pm-sobre').onclick = () => rhSobreavisoModal(mes, desenhar);\n  $('#rh-pm-excel').onclick = () => ultimo && rhPagamentoMesExcel(ultimo);");
  s = troca(s, "Admissão, desligamento e férias no mês não alteram o valor:", "Dias de sobreaviso (fim de semana/feriado marcados em \"Escala de sobreaviso\") somam vale-refeição e home office, sem vale-transporte. Admissão, desligamento e férias no mês não alteram o valor:");
  // PDF
  s = troca(s, "'Dias VT', 'Vale-transporte', 'Total']],", "'Dias VT', 'Vale-transporte', 'Sobreaviso', 'Total']],");
  s = troca(s, "l.vt_total ? brl(l.vt_total) : '—', brl(l.total)]),", "l.vt_total ? brl(l.vt_total) : '—', l.dias_sobreaviso || '—', brl(l.total)]),");
  s = troca(s, "brl(r.totais.vt), brl(r.totais.geral)]],", "brl(r.totais.vt), '', brl(r.totais.geral)]],");
  s = troca(s, "10: M, 11: M }", "10: M, 11: { halign: 'center' }, 12: M }");
  // Excel
  s = troca(s, "const al = ['left', 'left', 'left', C, R, R, C, R, R, C, R, R];", "const al = ['left', 'left', 'left', C, R, R, C, R, R, C, R, C, R];");
  s = troca(s, "[32, 22, 22, 11, 12, 16, 11, 12, 16, 11, 16, 16], 'Pagamento de benefícios", "[32, 22, 22, 11, 12, 16, 11, 12, 16, 11, 16, 12, 16], 'Pagamento de benefícios");
  s = troca(s, "'Dias VT', 'Vale-transporte', 'Total'], al);", "'Dias VT', 'Vale-transporte', 'Sobreaviso', 'Total'], al);");
  s = troca(s, "l.dias_vt, l.vt_total, l.total]), [4, 5, 7, 8, 10, 11], al);", "l.dias_vt, l.vt_total, l.dias_sobreaviso, l.total]), [4, 5, 7, 8, 10, 12], al);");
  s = troca(s, "r.totais.vt, r.totais.geral], [5, 8, 10, 11], al);", "r.totais.vt, '', r.totais.geral], [5, 8, 10, 12], al);");
  // modal
  s = troca(s, "const rhPmTotaisLinha =", `// Escala de sobreaviso: matriz pessoa x dias não úteis do mês (sábados, domingos e feriados). Marcar = o dia soma VR e home office no Pagamento do mês.
async function rhSobreavisoModal(mes, aoSalvar) {
  let d; try { d = await api('/api/rh/sobreaviso?mes=' + mes); } catch (e) { return toast(e.message); }
  let todos = false;
  const estado = {}; d.pessoas.forEach(p => { estado[p.vinculo_id] = new Set(p.dias); });
  const html = () => {
    const pessoas = d.pessoas.filter(p => todos || p.campo || estado[p.vinculo_id].size);
    return \`<p class="rh-custo-nota" style="margin-top:0">Marque os dias de sobreaviso de cada pessoa em \${esc(rhPmMesRotulo(mes))}. Só sábados, domingos e feriados podem ser marcados; cada dia marcado soma vale-refeição e home office (sem vale-transporte).</p>
      <label class="check-chip" style="margin-bottom:8px"><input type="checkbox" id="sb-todos" \${todos ? 'checked' : ''}> Mostrar todos os colaboradores (por padrão: campo/externos)</label>
      <div class="table-wrap"><table class="rh-sb"><thead><tr><th>Colaborador</th>\${d.dias_possiveis.map(x => \`<th class="num" title="\${esc(x.feriado || '')}">\${x.dia}<br>\${x.data.slice(8)}\${x.feriado ? '*' : ''}</th>\`).join('')}<th>Lote</th></tr></thead><tbody>
      \${pessoas.map(p => \`<tr data-v="\${p.vinculo_id}"><td><b>\${esc(p.nome)}</b><small style="display:block;color:var(--muted)">\${esc(p.departamento)}</small></td>
        \${d.dias_possiveis.map(x => \`<td class="num"><input type="checkbox" class="sb-dia" data-data="\${x.data}" \${estado[p.vinculo_id].has(x.data) ? 'checked' : ''}></td>\`).join('')}
        <td style="white-space:nowrap"><button class="btn sm" data-lote="sab">Sábados</button> <button class="btn sm" data-lote="dom">Domingos</button> <button class="btn sm" data-lote="limpar">Limpar</button></td></tr>\`).join('') || '<tr><td colspan="99">Nenhum colaborador de campo. Marque "Mostrar todos".</td></tr>'}</tbody></table></div>
      <p class="rh-custo-nota">* feriado nacional (passe o mouse no cabeçalho para ver o nome).</p>\`;
  };
  const guardar = () => document.querySelectorAll('#modal-body tr[data-v], .modal tr[data-v]').forEach(tr => {
    const id = tr.dataset.v; estado[id] = new Set([...tr.querySelectorAll('.sb-dia:checked')].map(i => i.dataset.data));
  });
  const ligar = () => {
    const t = document.querySelector('#sb-todos'); if (t) t.onchange = () => { guardar(); todos = t.checked; corpo().innerHTML = html(); ligar(); };
    document.querySelectorAll('button[data-lote]').forEach(b => b.onclick = () => {
      const tr = b.closest('tr'), tipo = b.dataset.lote;
      tr.querySelectorAll('.sb-dia').forEach(i => { const dd = d.dias_possiveis.find(x => x.data === i.dataset.data); i.checked = tipo === 'limpar' ? false : (tipo === 'sab' ? dd.dia === 'sáb' : dd.dia === 'dom'); });
    });
  };
  const corpo = () => document.querySelector('#sb-corpo');
  openModal('Escala de sobreaviso', '<div id="sb-corpo">' + html() + '</div>',
    [{ label: 'Cancelar', onClick: closeModal },
     { label: 'Salvar escala', cls: 'primary', onClick: async () => {
        guardar();
        const escala = {}; d.pessoas.forEach(p => { escala[p.vinculo_id] = [...estado[p.vinculo_id]]; });
        try { const r = await api('/api/rh/sobreaviso', { method: 'PUT', body: { mes, escala } }); closeModal(); toast('Escala salva: ' + r.dias + ' dia(s) de sobreaviso.'); aoSalvar && aoSalvar(); }
        catch (e) { modalError(e.message); }
     } }], { wide: true });
  ligar();
}
const rhPmTotaisLinha =`);
  return s;
});

edita('scripts/2026-12-14_testa_beneficios_mensal.js', s => s.includes('sobreaviso') ? s : s.replace("console.log('OK');", `// sobreaviso: dias não úteis marcados somam VR e HO (sem VT); dia útil marcado vira aviso
c = B.calendarioMes('2026-12'); assert.strictEqual(c.naoUteis.length, 9);   // 8 sáb/dom + Natal (sex)
assert.strictEqual(c.naoUteis.find(x => x.data === '2026-12-25').feriado, 'Natal');
const calD = B.calendarioMes('2026-12'), tec = { ...base, modelo_trabalho: 'externo', vt_opcao: 'sim', vt_dia: 12, salario: 3000 };
const semS = B.calcularColaborador(tec, calD, [], []), comS = B.calcularColaborador(tec, calD, [], ['2026-12-05', '2026-12-13', '2026-12-25']);
assert.strictEqual(comS.dias_sobreaviso, 3); assert.strictEqual(r2(comS.vr_total - semS.vr_total), 99); assert.strictEqual(r2(comS.ho_total - semS.ho_total), 30); assert.strictEqual(comS.vt_total, semS.vt_total);
const util = B.calcularColaborador(tec, calD, [], ['2026-12-07']); assert.strictEqual(util.dias_sobreaviso, 0); assert(util.avisos.some(a => /já é pago como dia útil/.test(a)));
assert.strictEqual(B.calcularMes('2026-12', [{ ...tec, id: 7 }], {}, { 7: ['2026-12-05'] }).totais.dias_sobreaviso, 1);
console.log('OK');`).replace("const assert = require('assert')", "const r2 = x => Math.round(x * 100) / 100;\nconst assert = require('assert')"));
console.log('ok');
