// Propósito: acrescenta o "Pagamento do mês" (vale-refeição e auxílio home office por dia útil, conforme o modelo de trabalho) à aba Benefícios do RH:
//            endpoint GET /api/rh/beneficios/mensal (api/index.js), campo "dias de home office" no vínculo, e tela + Excel + PDF (public/app.js).
// Entradas: api/index.js, public/app.js. Saídas: os dois arquivos alterados (idempotente). Cálculo em src/beneficios-mensal.js; coluna nova em supabase/migrations/2026-12-14-rh-home-office-dias.sql.
// Como executar: node scripts/2026-12-14_beneficios_mensal_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };

edita('api/index.js', s => {
  if (s.includes('/api/rh/beneficios/mensal')) return s;
  s = troca(s, "'periculosidade_pct', 'vr_dia', 'home_office_dia', 'vt_opcao', 'totalpass', 'clube_saude',\n  'seguro_vida', 'cct', 'sindicato', 'observacao'];", "'periculosidade_pct', 'vr_dia', 'home_office_dia', 'home_office_dias', 'vt_opcao', 'totalpass', 'clube_saude',\n  'seguro_vida', 'cct', 'sindicato', 'observacao'];");
  s = troca(s, "app.get('/api/rh/beneficios', requireAuth, requireViewAny(['rh']), h(async (req, res) => {",
`// Quanto pagar de benefício por dia (vale-refeição e auxílio home office) no mês: dias úteis (sem feriados nacionais) × valor/dia de cada vínculo ativo,
// com o home office conforme o modelo de trabalho (home office = todos os dias; híbrido = os dias fixos marcados no vínculo). Só quem vê remuneração.
// Admissão, desligamento e férias no mês não alteram o valor: vêm como avisos. Registrada antes de /api/rh/beneficios para não haver ambiguidade de rota.
app.get('/api/rh/beneficios/mensal', requireAuth, requireViewAny(['rh']), h(async (req, res) => {
  if (!rhVeRemuneracao(req.user)) return res.status(403).json({ error: 'Os valores de benefício são restritos a quem vê remuneração.' });
  const mes = String(req.query.mes || '');
  if (!/^\\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  const cal = beneficiosMensal.calendarioMes(mes);
  const vinculos = await query(\`
    SELECT v.*, c.name AS colaborador_nome
      FROM erp_rh_vinculos v JOIN erp_colaboradores c ON c.id = v.colaborador_id
     WHERE c.ativo = true AND c.arquivado_em IS NULL AND v.admissao <= $2::date AND (v.desligamento IS NULL OR v.desligamento >= $1::date)
       AND (COALESCE(v.vr_dia,0) > 0 OR COALESCE(v.home_office_dia,0) > 0 OR v.modelo_trabalho IN ('hibrido','home_office'))\`, [cal.primeiro, cal.ultimo]);
  const gozos = vinculos.length ? await query(\`
    SELECT p.vinculo_id, g.inicio, g.fim FROM erp_rh_ferias_gozos g JOIN erp_rh_ferias_periodos p ON p.id = g.periodo_id
     WHERE p.vinculo_id = ANY($1::int[]) AND g.cancelado_em IS NULL AND COALESCE(g.abono_pecuniario,false) = false AND g.inicio <= $3::date AND g.fim >= $2::date\`,
    [vinculos.map(v => v.id), cal.primeiro, cal.ultimo]).catch(() => []) : [];
  const ferias = {};
  gozos.forEach(g => { (ferias[g.vinculo_id] ||= []).push({ inicio: g.inicio, fim: g.fim }); });
  res.json(beneficiosMensal.calcularMes(mes, vinculos.map(v => ({ ...v, admissao: String(v.admissao).slice(0, 10), desligamento: v.desligamento ? String(v.desligamento).slice(0, 10) : null })), ferias));
}));

app.get('/api/rh/beneficios', requireAuth, requireViewAny(['rh']), h(async (req, res) => {`);
  s = troca(s, "const feriasRegras = require('../src/ferias-regras');", "const feriasRegras = require('../src/ferias-regras');\nconst beneficiosMensal = require('../src/beneficios-mensal');");
  return s;
});

edita('public/app.js', s => {
  if (s.includes('rhPagamentoMes')) return s;
  // 1) tela: bloco acima dos cards
  s = troca(s, "    ${lista.length ? `<div class=\"rh-benef-grid\">${lista.map(cartao).join('')}</div>`", "    <div id=\"rh-pagmes\"></div>\n    ${lista.length ? `<div class=\"rh-benef-grid\">${lista.map(cartao).join('')}</div>`");
  s = troca(s, "  rhLigarAbas();\n  const bn = $('#rh-novo-beneficio');", "  rhLigarAbas();\n  rhPagamentoMes($('#rh-pagmes'));\n  const bn = $('#rh-novo-beneficio');");
  // 2) funções
  const fn = `
// ---------- Pagamento do mês: vale-refeição e auxílio home office por dia útil ----------
const RH_PM_MODELO = { presencial: 'Presencial', hibrido: 'Híbrido', home_office: 'Home office', externo: 'Externo' };
const rhPmMesRotulo = mes => { const [a, m] = mes.split('-'); return ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][Number(m) - 1] + ' de ' + a; };
function rhPmProximoMes() { const [a, m] = todayISO().slice(0, 7).split('-').map(Number); return m === 12 ? (a + 1) + '-01' : a + '-' + String(m + 1).padStart(2, '0'); }
async function rhPagamentoMes(el) {
  if (!el) return;
  let mes = rhPmProximoMes(), ultimo = null;
  const desenhar = async () => {
    const corpo = $('#rh-pm-corpo'); if (!corpo) return;
    corpo.innerHTML = '<p class="hint">Calculando…</p>';
    try {
      const r = await api('/api/rh/beneficios/mensal?mes=' + mes); ultimo = r;
      const feriados = r.feriados.length ? r.feriados.map(f => brDate(f.data).slice(0, 5) + ' (' + f.dia + ')').join(', ') : 'nenhum em dia de semana';
      corpo.innerHTML = \`<div class="rh-pm-kpis">
          <div><small>Dias úteis</small><b>\${r.dias_uteis}</b><span>feriados: \${esc(feriados)}</span></div>
          <div><small>Vale-refeição</small><b>\${brl(r.totais.vr)}</b></div>
          <div><small>Home office</small><b>\${brl(r.totais.ho)}</b></div>
          <div class="rh-pm-total"><small>Total a pagar</small><b>\${brl(r.totais.geral)}</b><span>\${r.totais.pessoas} pessoa(s)\${r.totais.com_aviso ? ' · ' + r.totais.com_aviso + ' com aviso' : ''}</span></div></div>
        <div class="table-wrap"><table><thead><tr><th>Colaborador</th><th>Modelo</th><th class="num">Dias úteis</th><th class="num">Vale-refeição</th><th class="num">Dias home office</th><th class="num">Home office</th><th class="num">Total</th></tr></thead><tbody>
        \${r.linhas.map(l => \`<tr><td><b>\${esc(l.nome)}</b><small style="display:block;color:var(--muted)">\${esc(l.departamento || '')}</small>
            \${l.avisos.map(a => \`<small style="display:block;color:var(--warn,#8a6414)">⚠ \${esc(a)}</small>\`).join('')}</td>
          <td>\${esc(RH_PM_MODELO[l.modelo] || l.modelo)}\${l.dias_semana_ho ? \`<small style="display:block;color:var(--muted)">\${esc(l.dias_semana_ho)}</small>\` : ''}</td>
          <td class="num">\${l.dias_uteis}</td><td class="num">\${l.vr_dia ? brl(l.vr_total) + \`<small style="display:block;color:var(--muted)">\${brl(l.vr_dia)}/dia</small>\` : '—'}</td>
          <td class="num">\${l.dias_ho || '—'}</td><td class="num">\${l.dias_ho && l.ho_dia ? brl(l.ho_total) + \`<small style="display:block;color:var(--muted)">\${brl(l.ho_dia)}/dia</small>\` : '—'}</td>
          <td class="num"><b>\${brl(l.total)}</b></td></tr>\`).join('')}</tbody></table></div>
        <p class="rh-custo-nota">Dia útil = segunda a sexta, menos feriados nacionais. O vale-refeição vale para todos os dias úteis; o home office, para os dias em casa (home office = todos; híbrido = os dias marcados no vínculo). Admissão, desligamento e férias no mês não alteram o valor: aparecem como aviso para você conferir.</p>\`;
    } catch (e) { corpo.innerHTML = '<p style="color:var(--danger)">' + esc(e.message) + '</p>'; }
  };
  try { await api('/api/rh/beneficios/mensal?mes=' + mes); } catch (e) { if (/restritos|403/i.test(e.message)) return; }   // sem acesso a remuneração: nada a mostrar
  el.innerHTML = \`<div class="card rh-pm" style="margin:0 0 16px;padding:16px 20px">
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;margin-bottom:10px">
        <div><h3 style="margin:0">Pagamento do mês <small style="color:var(--muted);font-weight:400">— vale-refeição e home office</small></h3></div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label for="rh-pm-mes" style="font-size:12.5px;color:var(--muted)">Mês</label><input type="month" id="rh-pm-mes" value="\${mes}" style="width:auto">
          <button class="btn sm" id="rh-pm-excel">⬇ Excel</button><button class="btn sm" id="rh-pm-pdf">⬇ PDF</button></div></div>
      <div id="rh-pm-corpo"></div></div>\`;
  $('#rh-pm-mes').onchange = () => { if ($('#rh-pm-mes').value) { mes = $('#rh-pm-mes').value; desenhar(); } };
  $('#rh-pm-excel').onclick = () => ultimo && rhPagamentoMesExcel(ultimo);
  $('#rh-pm-pdf').onclick = () => ultimo && rhPagamentoMesPDF(ultimo);
  desenhar();
}
const rhPmTotaisLinha = r => ['Total', '', r.dias_uteis, r.totais.vr, '', r.totais.ho, r.totais.geral];

async function rhPagamentoMesPDF(r) {
  if (!window.jspdf) return toast('A biblioteca de PDF ainda está carregando. Tente novamente em instantes.');
  try {
    const { doc, pageW, rodape } = relatorioPDF('Pagamento de benefícios — ' + rhPmMesRotulo(r.mes), { modulo: 'Recursos Humanos', subtitulo: 'Vale-refeição e auxílio home office por dia útil' });
    const feriados = r.feriados.length ? r.feriados.map(f => brDate(f.data).slice(0, 5) + ' (' + f.dia + ')').join(', ') : 'nenhum em dia de semana';
    relatorioFaixa(doc, pageW, 29, \`\${r.dias_uteis} dias úteis (feriados: \${feriados})  ·  \${r.totais.pessoas} pessoa(s)\`);
    relatorioFaixa(doc, pageW, 47, \`Vale-refeição: \${brl(r.totais.vr)}  ·  Home office: \${brl(r.totais.ho)}  ·  TOTAL A PAGAR: \${brl(r.totais.geral)}\`);
    const M = { halign: 'right' };
    doc.autoTable(relatorioTabelaEstilo(rodape, {
      startY: 67,
      head: [['Colaborador', 'Departamento', 'Modelo', 'Dias úteis', 'VR/dia', 'Vale-refeição', 'Dias HO', 'HO/dia', 'Home office', 'Total']],
      body: r.linhas.map(l => [l.nome, l.departamento || '—', (RH_PM_MODELO[l.modelo] || l.modelo) + (l.dias_semana_ho ? ' (' + l.dias_semana_ho + ')' : ''), l.dias_uteis, l.vr_dia ? brl(l.vr_dia) : '—', brl(l.vr_total), l.dias_ho || '—', l.ho_dia ? brl(l.ho_dia) : '—', brl(l.ho_total), brl(l.total)]),
      foot: [['Total', '', '', '', '', brl(r.totais.vr), '', '', brl(r.totais.ho), brl(r.totais.geral)]],
      footStyles: { fillColor: REL_VERDE_CLARO, textColor: REL_VERDE, fontStyle: 'bold', fontSize: 8 },
      columnStyles: { 3: { halign: 'center' }, 4: M, 5: M, 6: { halign: 'center' }, 7: M, 8: M, 9: M }
    }));
    const comAviso = r.linhas.filter(l => l.avisos.length);
    if (comAviso.length) {
      doc.autoTable(relatorioTabelaEstilo(rodape, {
        startY: doc.lastAutoTable.finalY + 8, head: [['Pontos para conferir antes de pagar', '']],
        body: comAviso.flatMap(l => l.avisos.map(a => [l.nome, a])), columnStyles: { 0: { cellWidth: 60 } }
      }));
    }
    doc.save(\`beneficios_\${r.mes}.pdf\`);
    toast('PDF gerado.');
  } catch (e) { console.error(e); toast('Não foi possível gerar o PDF: ' + e.message); }
}

async function rhPagamentoMesExcel(r) {
  if (!window.ExcelJS) return toast('Biblioteca de Excel ainda carregando. Tente novamente em instantes.');
  try {
    const wb = new ExcelJS.Workbook(); wb.creator = COMPANY_INFO.legal_name || COMPANY_LEGAL_NAME; wb.created = new Date();
    const now = new Date(), C = 'center', R = 'right';
    const sub = \`\${rhPmMesRotulo(r.mes)} · gerado em \${now.toLocaleDateString('pt-BR')} às \${now.toLocaleTimeString('pt-BR').slice(0, 5)} por \${USER.name}\`;
    const idLogo = wb.addImage({ base64: LOGO_PROAGRO_PNG, extension: 'png' });
    const ws = wb.addWorksheet('Pagamento do mês', { views: [{ showGridLines: false }] });
    const al = ['left', 'left', 'left', C, R, R, C, R, R, R];
    let L = aporteXlCabecalho(wb, ws, sub, idLogo, [32, 22, 22, 11, 12, 16, 11, 12, 16, 16], 'Pagamento de benefícios — vale-refeição e home office');
    aporteXlCabecalhoColunas(ws, L, ['Colaborador', 'Departamento', 'Modelo', 'Dias úteis', 'VR/dia', 'Vale-refeição', 'Dias HO', 'HO/dia', 'Home office', 'Total'], al);
    const cab = L; L++;
    L = aporteXlCorpo(ws, L, r.linhas.map(l => [l.nome, l.departamento || '—', (RH_PM_MODELO[l.modelo] || l.modelo) + (l.dias_semana_ho ? ' (' + l.dias_semana_ho + ')' : ''), l.dias_uteis, l.vr_dia, l.vr_total, l.dias_ho, l.ho_dia, l.ho_total, l.total]), [4, 5, 7, 8, 9], al);
    aporteXlTotal(ws, L, ['Total', '', '', '', '', r.totais.vr, '', '', r.totais.ho, r.totais.geral], [5, 8, 9], al);
    ws.views = [{ state: 'frozen', xSplit: 1, ySplit: cab, showGridLines: false }];
    const ws2 = wb.addWorksheet('Memória e avisos', { views: [{ showGridLines: false }] });
    let L2 = aporteXlCabecalho(wb, ws2, sub, idLogo, [32, 60, 80], 'Memória de cálculo e pontos para conferir');
    aporteXlCabecalhoColunas(ws2, L2, ['Colaborador', 'Memória de cálculo', 'Avisos'], ['left', 'left', 'left']); L2++;
    L2 = aporteXlCorpo(ws2, L2, r.linhas.map(l => [l.nome, l.memoria || '—', l.avisos.join(' | ') || '—']), [], ['left', 'left', 'left']);
    L2 += 1; ws2.getCell(L2, 1).value = \`Dias úteis em \${rhPmMesRotulo(r.mes)}: \${r.dias_uteis}. Feriados nacionais em dia de semana: \${r.feriados.map(f => brDate(f.data).slice(0, 5) + ' (' + f.dia + ')').join(', ') || 'nenhum'}.\`;
    const buf = await wb.xlsx.writeBuffer();
    aporteBaixarPlanilha(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), \`beneficios_\${r.mes}.xlsx\`);
    toast('Excel gerado.');
  } catch (e) { console.error(e); toast('Não foi possível gerar o Excel: ' + e.message); }
}

const RH_BENEF_PERIODICIDADE = `;
  s = troca(s, "\nconst RH_BENEF_PERIODICIDADE = ", fn);
  // 3) vínculo: dias de home office (híbrido)
  s = troca(s, "      ${fld('vc-home_office_dia', 'Home office/dia (R$)', 'number', v.home_office_dia == null ? '' : v.home_office_dia, 'step=\"0.01\" min=\"0\"')}\n      ${fldSel('vc-vt_opcao'",
    "      ${fld('vc-home_office_dia', 'Home office/dia (R$)', 'number', v.home_office_dia == null ? '' : v.home_office_dia, 'step=\"0.01\" min=\"0\"')}\n      ${fldSel('vc-vt_opcao'");
  s = troca(s, "    <div class=\"rh-nota\" id=\"vc-minuta\"></div>\n", "    <div class=\"rh-nota\" id=\"vc-minuta\"></div>\n    <div id=\"vc-hod-wrap\" ${(v.modelo_trabalho || 'presencial') === 'hibrido' ? '' : 'hidden'}><label style=\"font-size:12.5px;color:var(--muted)\">Dias em home office (híbrido) — usados no cálculo do auxílio home office</label>\n      <div class=\"chip-row\">${[[1, 'Seg'], [2, 'Ter'], [3, 'Qua'], [4, 'Qui'], [5, 'Sex']].map(([n, t]) => `<label class=\"check-chip\"><input type=\"checkbox\" class=\"vc-hod\" value=\"${n}\" ${String(v.home_office_dias || '').split(',').includes(String(n)) ? 'checked' : ''}> ${t}</label>`).join('')}</div></div>\n");
  s = troca(s, "        texto.forEach(k => { const e2 = $('#vc-' + k); if (e2) body[k] = e2.value; });", "        texto.forEach(k => { const e2 = $('#vc-' + k); if (e2) body[k] = e2.value; });\n        body.home_office_dias = $('#vc-modelo_trabalho').value === 'hibrido' ? [...document.querySelectorAll('.vc-hod:checked')].map(x => x.value).join(',') : '';");
  s = troca(s, "    $('#vc-minuta').innerHTML = `Minuta que será usada na emissão:", "    $('#vc-hod-wrap').hidden = mod !== 'hibrido';\n    $('#vc-minuta').innerHTML = `Minuta que será usada na emissão:");
  s = troca(s, "        ${linha('Home office/dia', v.home_office_dia != null ? brl(Number(v.home_office_dia)) : '—')}", "        ${linha('Home office/dia', v.home_office_dia != null ? brl(Number(v.home_office_dia)) : '—')}\n        ${v.modelo_trabalho === 'hibrido' ? linha('Dias em home office', v.home_office_dias ? v.home_office_dias.split(',').map(n => ({ 1: 'seg', 2: 'ter', 3: 'qua', 4: 'qui', 5: 'sex' }[n])).join(', ') : '— não definidos') : ''}");
  return s;
});
console.log('ok');
