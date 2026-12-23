// Propósito: RH › Benefícios › Pagamento do mês: o botão "⬇ Excel" passa a perguntar o que exportar (relatório e/ou planilha de pedido do Flash).
//   Planilha do Flash = modelo "pedido-beneficios-flash": A CNPJ da empresa, B nome, C CPF, D alimentação e refeição (= vale-refeição do mês, com sobreaviso),
//   E vale-transporte do mês, F refeição (vazia). API: /api/rh/beneficios/mensal?cpf=1 devolve o CPF de cada linha (exige a permissão de dados sensíveis).
// Entradas: api/index.js, public/app.js. Saídas: os mesmos arquivos alterados (idempotente, preserva CRLF). Como executar: node scripts/2026-12-23_beneficios_flash_aplicar.js
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); if (crlf) s = s.replace(/\r\n/g, '\n'); const n = fn(s); if (n === s) return console.log('sem mudança em', f); fs.writeFileSync(f, crlf ? n.replace(/\n/g, '\r\n') : n); console.log('ok', f); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('não encontrado: ' + a.slice(0, 70)); return s.replace(a, () => b); };
edita('api/index.js', s => s.includes("req.query.cpf") ? s : troca(s, "  res.json(calc);\n}));\n\n// Escala de sobreaviso do mês", `  // CPF por linha só quando pedido (planilha do Flash) e só para quem tem a permissão de dados sensíveis: o CPF não trafega na tela comum.
  if (req.query.cpf === '1') {
    if (!rhVeSensivel(req.user)) return res.status(403).json({ error: 'O CPF dos colaboradores exige a permissão “RH · dados pessoais sensíveis”.' });
    const cp = calc.linhas.length ? await query('SELECT id, cpf FROM erp_colaboradores WHERE id = ANY($1::int[])', [calc.linhas.map(l => l.colaborador_id)]) : [];
    const mapa = new Map(cp.map(x => [x.id, x.cpf]));
    calc.linhas = calc.linhas.map(l => ({ ...l, cpf: mapa.get(l.colaborador_id) || null }));
  }
  res.json(calc);
}));

// Escala de sobreaviso do mês`));
edita('public/app.js', s => {
  if (s.includes('rhPagamentoMesFlash')) return s;
  s = troca(s, "  $('#rh-pm-excel').onclick = () => ultimo && rhPagamentoMesExcel(ultimo);", "  $('#rh-pm-excel').onclick = () => ultimo && rhPagamentoMesExportar(ultimo);");
  s = troca(s, "async function rhPagamentoMesExcel(r) {", `// "⬇ Excel": o relatório de sempre e/ou a planilha de pedido no padrão do Flash (a que a empresa fornece para solicitar os benefícios).
function rhPagamentoMesExportar(r) {
  openModal('Exportar Excel — ' + rhPmMesRotulo(r.mes), \`
    <label class="check-chip" style="display:flex;margin-bottom:10px"><input type="checkbox" id="ex-rel" checked> <span><b>Relatório do pagamento do mês</b><br><small style="color:var(--muted)">O Excel completo de sempre: valores, dias, memória de cálculo e avisos.</small></span></label>
    <label class="check-chip" style="display:flex"><input type="checkbox" id="ex-flash"> <span><b>Planilha de pedido do Flash</b><br><small style="color:var(--muted)">No modelo do Flash, já preenchida: CNPJ da empresa, nome e CPF de cada colaborador, valor do vale-refeição e do vale-transporte do mês.</small></span></label>\`,
    [{ label: 'Cancelar', onClick: closeModal },
     { label: 'Exportar', cls: 'primary', onClick: async () => {
        const rel = $('#ex-rel').checked, fl = $('#ex-flash').checked;
        if (!rel && !fl) return modalError('Marque ao menos uma opção.');
        closeModal();
        if (fl) await rhPagamentoMesFlash(r.mes);
        if (rel) rhPagamentoMesExcel(r);
     } }]);
}

// Monta a planilha do Flash (mesmas colunas e cabeçalhos do modelo "pedido-beneficios-flash"). Os valores seguem o formato de texto do modelo ("R$660.00").
// Só entra quem tem algo a receber em D ou E; quem não tem CPF cadastrado vai com a célula do CPF em branco e é devolvido em \`semCpf\`.
function rhFlashPlanilha(r, cnpj) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('BibBu7VFygE2-HedOMUVo');
  const val = n => 'R$' + (Number(n) || 0).toFixed(2);
  ws.columns = ['CNPJ', 'NOME COMPLETO', 'CPF', 'ALIMENTACAO E REFEICAO (R$)', 'VALE TRANSPORTE (R$)', 'REFEICAO (R$)'].map(h => ({ header: h, width: 35 }));
  const semCpf = [], ignorados = [];
  r.linhas.forEach(l => {
    if (!(Number(l.vr_total) > 0) && !(Number(l.vt_total) > 0)) return ignorados.push(l.nome);
    if (!rhSoDigitos(l.cpf)) semCpf.push(l.nome);
    ws.addRow([docCpfCnpj(cnpj), l.nome, l.cpf ? docCpfCnpj(l.cpf) : '', val(l.vr_total), val(l.vt_total), val(0)]);
  });
  return { wb, semCpf, ignorados, linhas: ws.rowCount - 1 };
}
async function rhPagamentoMesFlash(mes) {
  if (!window.ExcelJS) return toast('Biblioteca de Excel ainda carregando. Tente novamente em instantes.');
  try {
    const cnpj = COMPANY_INFO.cnpj;
    if (!rhSoDigitos(cnpj)) return toast('Cadastre o CNPJ da empresa em Configurações › Empresa antes de gerar a planilha do Flash.');
    const r = await api('/api/rh/beneficios/mensal?mes=' + mes + '&cpf=1');
    const { wb, semCpf, ignorados, linhas } = rhFlashPlanilha(r, cnpj);
    const buf = await wb.xlsx.writeBuffer();
    aporteBaixarPlanilha(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), \`pedido-beneficios-flash_\${mes}.xlsx\`);
    toast(\`Planilha do Flash gerada: \${linhas} colaborador(es).\` + (semCpf.length ? \` Sem CPF no cadastro: \${semCpf.join(', ')}.\` : '') + (ignorados.length ? \` Sem valor no mês (fora da planilha): \${ignorados.length}.\` : ''));
  } catch (e) { console.error(e); toast('Não foi possível gerar a planilha do Flash: ' + e.message); }
}

async function rhPagamentoMesExcel(r) {`);
  return s;
});
