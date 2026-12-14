// Propósito: liga a consulta de CNPJ (BrasilAPI, reserva ReceitaWS) ao cadastro de fornecedor: endpoint GET /api/suppliers/consulta-documento/:doc
//            em api/index.js e preenchimento automático no formulário "Novo fornecedor" em public/app.js. Biblioteca: src/consulta-cnpj.js.
// Entradas: api/index.js, public/app.js. Saídas: os dois arquivos alterados (idempotente). Como executar: node scripts/2026-12-14_fornecedor_consulta_cnpj_aplicar.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 80)); return s.replace(a, () => b); };

edita('api/index.js', s => {
  if (s.includes('consulta-documento')) return s;
  s = troca(s, "app.post('/api/suppliers', requireAuth, requireEdit('fornecedores'), h(async (req, res) => {",
`// Consulta o documento digitado no cadastro: valida os dígitos, avisa se já existe fornecedor com ele e, sendo CNPJ, busca os dados
// abertos da Receita (BrasilAPI, reserva ReceitaWS). CPF só tem os dígitos conferidos: não há consulta gratuita de pessoa física.
// Só o número do CNPJ sai para o serviço externo.
app.get('/api/suppliers/consulta-documento/:doc', requireAuth, requireEdit('fornecedores'), h(async (req, res) => {
  const d = consultaCnpj.digitos(req.params.doc);
  const tipo = d.length === 14 ? 'cnpj' : d.length === 11 ? 'cpf' : null;
  if (!tipo) return res.status(400).json({ error: 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).' });
  const valido = tipo === 'cnpj' ? consultaCnpj.cnpjValido(d) : consultaCnpj.cpfValido(d);
  const existente = (await query("SELECT id, name FROM erp_suppliers WHERE regexp_replace(COALESCE(cnpj,''), '\\\\D', '', 'g') = $1 LIMIT 1", [d]))[0] || null;
  const out = { tipo, valido, existente };
  if (tipo === 'cnpj' && valido && !existente) {
    const r = await consultaCnpj.consultarCnpj(d);
    if (r.ok) out.dados = r.dados; else out.motivo = r.motivo;
  }
  res.json(out);
}));

app.post('/api/suppliers', requireAuth, requireEdit('fornecedores'), h(async (req, res) => {`);
  s = troca(s, "const sanitize = v =>", "const consultaCnpj = require('../src/consulta-cnpj');\nconst sanitize = v =>");
  return s;
});

edita('public/app.js', s => {
  if (s.includes('s-doc-aviso')) return s;
  s = troca(s, "  rhLigarCampo('s-cnpj', rhMascaraDocumento, null, '');\n  rhLigarCampo('s-phone', rhMascaraTelefone, null, '');\n}",
`  rhLigarCampo('s-cnpj', rhMascaraDocumento, null, '');
  rhLigarCampo('s-phone', rhMascaraTelefone, null, '');
  fornecedorConsultaDocumento(r, isEdit);
}

// Ao completar um CPF/CNPJ no cadastro: confere os dígitos, avisa de duplicidade e, sendo CNPJ, preenche com os dados abertos da Receita
// (razão social, telefone, e-mail, endereço nas observações). Nunca sobrescreve o que a pessoa já digitou.
function fornecedorConsultaDocumento(r, isEdit) {
  const campo = $('#s-cnpj'); if (!campo) return;
  const aviso = document.createElement('div'); aviso.id = 's-doc-aviso'; aviso.style.cssText = 'font-size:12.5px;margin-top:6px;line-height:1.4';
  campo.parentElement.appendChild(aviso);
  const msg = (txt, cor) => { aviso.style.color = cor || 'var(--muted)'; aviso.innerHTML = txt; };
  let ultimo = '', seq = 0;
  const vazio = id => { const el = $('#' + id); return el && !el.value.trim(); };
  const poe = (id, v) => { const el = $('#' + id); if (el && v && !el.value.trim()) { el.value = v; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('blur')); return true; } return false; };
  const consulta = async () => {
    const d = campo.value.replace(/\\D/g, '');
    if (d.length !== 11 && d.length !== 14) { ultimo = ''; msg(''); return; }
    if (d === ultimo || (isEdit && d === String(r.cnpj || '').replace(/\\D/g, ''))) return;
    ultimo = d; const meu = ++seq;
    msg(d.length === 14 ? 'Consultando a Receita Federal…' : 'Conferindo o CPF…');
    let x; try { x = await api('/api/suppliers/consulta-documento/' + d); } catch (e) { if (meu === seq) msg('Não foi possível consultar agora: ' + esc(e.message), 'var(--danger)'); return; }
    if (meu !== seq) return;
    const nome = x.tipo === 'cnpj' ? 'CNPJ' : 'CPF';
    if (!x.valido) return msg('⚠ ' + nome + ' inválido (dígitos verificadores não conferem). Revise o número.', 'var(--danger)');
    if (x.existente && !(isEdit && x.existente.id === r.id)) return msg('⚠ Já existe um fornecedor com este ' + nome + ': <b>' + esc(x.existente.name) + '</b>. Edite aquele em vez de criar outro.', 'var(--danger)');
    if (x.tipo === 'cpf') return msg('✓ CPF válido. (Não há consulta gratuita de pessoa física: preencha os demais dados manualmente.)', 'var(--verde-700)');
    if (!x.dados) return msg(x.motivo === 'nao_encontrado' ? '⚠ CNPJ não encontrado na Receita Federal.' : 'CNPJ válido, mas a consulta à Receita está indisponível no momento. Preencha manualmente.', x.motivo === 'nao_encontrado' ? 'var(--danger)' : 'var(--muted)');
    const q = x.dados, ps = [];
    if (poe('s-name', q.razao_social)) ps.push('razão social');
    if (poe('s-phone', q.telefone)) ps.push('telefone');
    if (poe('s-email', q.email)) ps.push('e-mail');
    if (poe('s-notes', [q.fantasia && 'Nome fantasia: ' + q.fantasia, q.endereco && 'Endereço: ' + q.endereco, q.atividade && 'Atividade: ' + q.atividade].filter(Boolean).join(' · '))) ps.push('observações (endereço e atividade)');
    const sit = q.ativa ? '<span style="color:var(--verde-700)">✓ Situação cadastral: ' + esc(q.situacao) + '</span>' : '<b style="color:var(--danger)">⚠ Situação cadastral: ' + esc(q.situacao || 'não informada') + ' — confira antes de pagar.</b>';
    msg(sit + ' · ' + esc(q.razao_social) + (ps.length ? '<br><small>Preenchido: ' + ps.join(', ') + '. Fonte: ' + esc(q.fonte) + '.</small>' : '<br><small>Fonte: ' + esc(q.fonte) + '. Campos já preenchidos foram mantidos.</small>'), q.ativa ? '' : 'var(--danger)');
  };
  campo.addEventListener('input', () => { if (campo.value.replace(/\\D/g, '').length >= 11) consulta(); else { ultimo = ''; msg(''); } });
  campo.addEventListener('blur', consulta);
  if (!isEdit) consulta();
}`);
  return s;
});
console.log('ok');
