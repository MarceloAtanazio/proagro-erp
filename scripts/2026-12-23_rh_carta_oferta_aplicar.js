// Propósito: RH › Carta oferta parametrizada por vaga, emitida em PDF no card da etapa "Carta Oferta" (mesmo PDF/estilo do contrato).
//   API: PUT /api/rh/vagas/:id/carta-oferta (grava o jsonb carta_oferta). Front: parâmetros na vaga (botão "Carta oferta"), "Copiar de outra vaga",
//   e no card da etapa Carta Oferta: "Emitir carta oferta (PDF)" com tudo pré-preenchido e editável.
// Entradas: api/index.js, public/app.js, supabase/migrations/2026-12-23-rh-carta-oferta.sql (precisa estar aplicada antes de publicar).
// Saídas: os arquivos alterados (idempotente, preserva CRLF). Como executar: node scripts/2026-12-23_rh_carta_oferta_aplicar.js
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); if (crlf) s = s.replace(/\r\n/g, '\n'); const n = fn(s); if (n === s) return console.log('sem mudança em', f); fs.writeFileSync(f, crlf ? n.replace(/\n/g, '\r\n') : n); console.log('ok', f); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('não encontrado: ' + a.slice(0, 70)); return s.replace(a, () => b); };

edita('api/index.js', s => {
  if (s.includes('/carta-oferta')) return s;
  return troca(s, "app.delete('/api/rh/vagas/:id'", `// Carta oferta da vaga: textos e condições que alimentam a carta emitida no card do candidato (a emissão em si é feita no navegador, em PDF).
const RH_CARTA_CAMPOS = ['sobre_empresa', 'cargo_titulo', 'departamento', 'atribuicoes', 'tipo_vinculo', 'jornada', 'remuneracao_fixa',
  'remuneracao_variavel', 'periodo_experiencia', 'beneficios', 'validade_dias', 'assinante_nome', 'assinante_cargo', 'observacoes'];
app.put('/api/rh/vagas/:id/carta-oferta', requireAuth, requireEdit('rh'), h(async (req, res) => {
  const id = Number(req.params.id);
  if (!(await query('SELECT 1 FROM erp_rh_vagas WHERE id=$1', [id])).length) return res.status(404).json({ error: 'Vaga não encontrada.' });
  const src = (req.body && req.body.carta_oferta) || {}, out = {};
  for (const c of RH_CARTA_CAMPOS) {
    const v = String(src[c] == null ? '' : src[c]).replace(/\\r/g, '').trim().slice(0, 6000);
    if (v) out[c] = v;
  }
  await query('UPDATE erp_rh_vagas SET carta_oferta=$1 WHERE id=$2', [Object.keys(out).length ? JSON.stringify(out) : null, id]);
  res.json({ ok: true, carta_oferta: out });
}));

app.delete('/api/rh/vagas/:id'`);
});

edita('public/app.js', s => {
  if (s.includes('rhCartaOferta')) return s;
  // 1) botão na tela de detalhes da vaga
  s = troca(s, "     ...(ed ? [{ label: 'Editar', cls: 'primary', onClick: () => rhFormVaga(v) }] : [])],\n    { wide: true });\n}\n",
`     ...(ed ? [{ label: '✉ Carta oferta', onClick: () => rhCartaParametros(v) }, { label: 'Editar', cls: 'primary', onClick: () => rhFormVaga(v) }] : [])],
    { wide: true });
}

// ---------------- Carta oferta ----------------
// Campos da carta. Os textos longos (area) aceitam uma linha por item: viram marcadores no PDF.
const RH_CARTA_CAMPOS = [
  { c: 'sobre_empresa', r: 'Sobre a empresa', t: 'area', ph: 'Quem somos, o que fazemos, nossa cultura…' },
  { c: 'cargo_titulo', r: 'Cargo', t: 'text', ph: 'Ex.: Técnico(a) de Campo Jr.' },
  { c: 'departamento', r: 'Departamento', t: 'text' },
  { c: 'atribuicoes', r: 'Atribuições e responsabilidades (uma por linha)', t: 'area' },
  { c: 'tipo_vinculo', r: 'Tipo de vínculo', t: 'text', ph: 'Ex.: CLT — empregado regular' },
  { c: 'jornada', r: 'Jornada e local de trabalho', t: 'text' },
  { c: 'remuneracao_fixa', r: 'Remuneração fixa', t: 'text', ph: 'Ex.: R$ 3.000,00 mensais' },
  { c: 'remuneracao_variavel', r: 'Remuneração variável / adicionais', t: 'text', ph: 'Ex.: adicional de insalubridade de 30%' },
  { c: 'periodo_experiencia', r: 'Período de experiência', t: 'text', ph: 'Ex.: 90 dias (45 + 45)' },
  { c: 'beneficios', r: 'Benefícios (um por linha)', t: 'area' },
  { c: 'validade_dias', r: 'Validade da proposta (dias)', t: 'number' },
  { c: 'assinante_nome', r: 'Quem assina pela empresa', t: 'text' },
  { c: 'assinante_cargo', r: 'Cargo de quem assina', t: 'text' },
  { c: 'observacoes', r: 'Observações finais (opcional)', t: 'area' }
];
// Valores iniciais: o que a vaga guardou, completado com o que a própria vaga/candidato já sabem.
function rhCartaPadrao(v, a) {
  v = v || {}; a = a || {};
  const g = v.carta_oferta || {};
  const nivel = v.nivel || a.nivel_pretendido;
  const cargoBase = v.cargo || a.cargo_pretendido || '';
  const modelo = v.modelo_trabalho || a.modelo_trabalho;
  const sal = v.salario_previsto, vr = v.vr_dia;
  return {
    sobre_empresa: g.sobre_empresa || '',
    cargo_titulo: g.cargo_titulo || [cargoBase, nivel ? rhRotulo(RH_NIVEIS, nivel) : ''].filter(Boolean).join(' '),
    departamento: g.departamento || v.departamento || '',
    atribuicoes: g.atribuicoes || '',
    tipo_vinculo: g.tipo_vinculo || 'CLT — ' + (rhRotulo(RH_REGIME, v.regime || a.regime || 'regular') || '').toLowerCase(),
    jornada: g.jornada || (modelo ? rhRotulo(RH_MODELO_TRAB, modelo) : ''),
    remuneracao_fixa: g.remuneracao_fixa || (sal ? brl(Number(sal)) + ' mensais' : ''),
    remuneracao_variavel: g.remuneracao_variavel || '',
    periodo_experiencia: g.periodo_experiencia || '',
    beneficios: g.beneficios || (vr ? 'Vale-refeição: ' + brl(Number(vr)) + ' por dia trabalhado' : ''),
    validade_dias: g.validade_dias || '5',
    assinante_nome: g.assinante_nome || '', assinante_cargo: g.assinante_cargo || '',
    observacoes: g.observacoes || ''
  };
}
const rhCartaCamposHtml = (pre, d) => RH_CARTA_CAMPOS.map(f => f.t === 'area'
  ? fldArea(pre + f.c, f.r, d[f.c] || '', 'rows="' + (f.c === 'sobre_empresa' || f.c === 'atribuicoes' ? 4 : 3) + '"' + (f.ph ? ' placeholder="' + f.ph + '"' : ''))
  : fld(pre + f.c, f.r, f.t, d[f.c] || '', f.ph ? 'placeholder="' + f.ph + '"' : '')).join('');
const rhCartaLer = pre => Object.fromEntries(RH_CARTA_CAMPOS.map(f => [f.c, ($('#' + pre + f.c).value || '').trim()]));

// Parâmetros da vaga: preenche uma vez e vale para todo candidato dela. "Copiar de outra vaga" evita repetir o texto da empresa.
async function rhCartaParametros(v) {
  const outras = (await api('/api/rh/vagas').catch(() => [])).filter(x => x.id !== v.id && x.carta_oferta);
  openModal('Carta oferta — ' + rhTxt(v.cargo) + (v.nivel ? ' · ' + rhRotulo(RH_NIVEIS, v.nivel) : ''), \`
    <p style="font-size:13.5px;color:var(--ink-2)">O que for preenchido aqui entra em toda carta emitida para candidatos desta vaga. Na hora de emitir, cada campo ainda pode ser ajustado para o candidato.</p>
    \${outras.length ? \`<div class="form-row">\${fldSel('co-copiar', 'Copiar os textos de outra vaga', [{ v: '', t: '— escolha —' }, ...outras.map(o => ({ v: o.id, t: rhVagaLabel(o) }))], '')}</div>\` : ''}
    <div id="co-campos">\${rhCartaCamposHtml('co-', rhCartaPadrao(v))}</div>\`,
    [{ label: 'Cancelar', onClick: closeModal },
     { label: 'Salvar', cls: 'primary', onClick: async () => {
        try { await api('/api/rh/vagas/' + v.id + '/carta-oferta', { method: 'PUT', body: { carta_oferta: rhCartaLer('co-') } });
          closeModal(); toast('Carta oferta da vaga salva.'); renderRH(); }
        catch (e) { modalError(e.message); }
     } }], { wide: true });
  const cp = $('#co-copiar');
  if (cp) cp.onchange = () => { const o = outras.find(x => String(x.id) === cp.value); if (!o) return;
    const d = rhCartaPadrao({ ...v, carta_oferta: o.carta_oferta }); RH_CARTA_CAMPOS.forEach(f => { $('#co-' + f.c).value = d[f.c] || ''; });
    toast('Textos copiados — revise e salve.'); };
}

// Emissão no card do candidato: tudo vem da vaga, mas fica editável só para esta carta (não altera a vaga).
async function rhEmitirCartaOferta(adm) {
  let v = null;
  if (adm.vaga_id) { try { v = await api('/api/rh/vagas/' + adm.vaga_id); } catch (_) { /* segue só com os dados do candidato */ } }
  const d = rhCartaPadrao(v, adm);
  const vazia = !(v && v.carta_oferta);
  openModal('Emitir carta oferta — ' + adm.colaborador_nome, \`
    \${vazia ? '<div class="rh-nota aviso">Esta vaga ainda não tem a carta oferta parametrizada. Preencha abaixo para esta carta, ou parametrize a vaga em <strong>Vagas → Carta oferta</strong> para valer para todos os candidatos.</div>' : ''}
    <div class="form-row">
      \${fld('co-inicio', 'Início previsto', 'date', adm.admissao_prevista ? String(adm.admissao_prevista).slice(0, 10) : '')}
      \${fld('co-cidade', 'Cidade da carta', 'text', 'São Paulo')}
      \${fld('co-data', 'Data da carta', 'date', todayISO())}
    </div>
    <div id="co-campos">\${rhCartaCamposHtml('co-', d)}</div>\`,
    [{ label: 'Cancelar', onClick: () => rhAbrirCard(adm.id) },
     { label: 'Gerar PDF', cls: 'primary', onClick: () => {
        const dados = rhCartaLer('co-');
        if (!dados.cargo_titulo) return modalError('Informe o cargo.');
        rhCartaPDF({ ...dados, inicio: $('#co-inicio').value, cidade: $('#co-cidade').value, data: $('#co-data').value }, adm.colaborador_nome);
        toast('Carta oferta gerada. Suba o PDF no Flash para enviar ao candidato.');
     } }], { wide: true });
}

function rhCartaPDF(d, nome) {
  const dataExt = iso => iso ? new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const empresa = COMPANY_INFO.legal_name || COMPANY_LEGAL_NAME;
  const P = [], tit = t => P.push({ titulo: true, texto: t });
  const par = (txt, o = {}) => P.push({ texto: txt, runs: [{ texto: txt, negrito: !!o.negrito }], negrito: !!o.negrito, alinhamento: o.alinhamento });
  const camp = (rot, val) => { if (!val) return; const t = rot + ': ' + val; P.push({ texto: t, runs: [{ texto: rot + ': ', negrito: true }, { texto: val, negrito: false }] }); };
  const itens = txt => String(txt || '').split('\\n').map(x => x.trim()).filter(Boolean).forEach(x => par('•  ' + x.replace(/^[-•*]\\s*/, '')));
  const vazio = () => P.push({ texto: '' });

  tit('CARTA OFERTA'); P[0].alinhamento = 'center';
  par([d.cidade, dataExt(d.data)].filter(Boolean).join(', ') + '.');
  vazio();
  par('Prezado(a) ' + nome + ',', { negrito: true });
  par('É com grande satisfação que a ' + empresa + ' formaliza o convite para que você integre o nosso time na posição de ' + d.cargo_titulo + (d.departamento ? ', no departamento de ' + d.departamento : '') + ', nas condições descritas a seguir.');
  if (d.sobre_empresa) { tit('1. SOBRE A EMPRESA'); d.sobre_empresa.split('\\n').filter(x => x.trim()).forEach(x => par(x.trim())); }
  tit('2. A POSIÇÃO');
  camp('Cargo', d.cargo_titulo); camp('Departamento', d.departamento); camp('Tipo de vínculo', d.tipo_vinculo);
  camp('Jornada e local de trabalho', d.jornada); camp('Início previsto', dataExt(d.inicio)); camp('Período de experiência', d.periodo_experiencia);
  if (d.atribuicoes) { tit('3. ATRIBUIÇÕES E RESPONSABILIDADES'); itens(d.atribuicoes); }
  if (d.remuneracao_fixa || d.remuneracao_variavel) { tit('4. REMUNERAÇÃO'); camp('Remuneração fixa', d.remuneracao_fixa); camp('Remuneração variável / adicionais', d.remuneracao_variavel); }
  if (d.beneficios) { tit('5. BENEFÍCIOS'); itens(d.beneficios); }
  if (d.observacoes) { tit('6. OBSERVAÇÕES'); d.observacoes.split('\\n').filter(x => x.trim()).forEach(x => par(x.trim())); }
  vazio();
  const dias = Number(d.validade_dias);
  par('Esta proposta é válida por ' + (dias > 0 ? dias + ' (' + dias + ') dias' : 'prazo a combinar') + ' a contar da data desta carta e está condicionada à apresentação da documentação admissional e à aprovação no exame médico admissional. Caso esteja de acordo, pedimos que assine e devolva uma cópia.');
  par('Será um prazer ter você conosco.');
  vazio(); vazio();
  par('_______________________________'); par(d.assinante_nome || empresa, { negrito: true });
  if (d.assinante_cargo) par(d.assinante_cargo);
  vazio(); vazio();
  par('De acordo em ____ / ____ / ________'); vazio();
  par('_______________________________'); par(nome, { negrito: true });

  const anterior = RH_PDF.cabecalhoDireita; RH_PDF.cabecalhoDireita = 'CARTA OFERTA — PROAGRO BRASIL';
  try { rhContratoPDF(P, 'Carta-Oferta-' + String(nome).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, '').trim().replace(/\\s+/g, '-') + '.pdf'); }
  finally { RH_PDF.cabecalhoDireita = anterior; }
}
`);
  // 2) seção no card da etapa Carta Oferta
  s = troca(s, "    ${a.etapa === 'contrato' ? `<div class=\"rh-sec\"><h4>Contrato</h4>", "    ${a.etapa === 'carta_oferta' ? `<div class=\"rh-sec\"><h4>Carta oferta</h4>\n      <p class=\"rh-min-nome\">Gera o PDF com os dados da vaga (sobre a empresa, cargo, atribuições, remuneração, benefícios…) para subir no Flash e enviar ao candidato.</p>\n      <div class=\"rh-acoes-linha\">\n        <button class=\"btn primary\" id=\"rh-carta\" ${ed ? '' : 'disabled'}>Emitir carta oferta (PDF)</button>\n        ${a.vaga_id && ed ? '<button class=\"btn\" id=\"rh-carta-param\">Parâmetros da vaga</button>' : ''}\n      </div></div>` : ''}\n\n    ${a.etapa === 'contrato' ? `<div class=\"rh-sec\"><h4>Contrato</h4>");
  s = troca(s, "  const be = $('#rh-emitir');", `  const bcarta = $('#rh-carta'); if (bcarta) bcarta.onclick = () => rhEmitirCartaOferta(a);
  const bcp = $('#rh-carta-param'); if (bcp) bcp.onclick = async () => { try { rhCartaParametros(await api('/api/rh/vagas/' + a.vaga_id)); } catch (e) { toast(e.message); } };
  const be = $('#rh-emitir');`);
  return s;
});
