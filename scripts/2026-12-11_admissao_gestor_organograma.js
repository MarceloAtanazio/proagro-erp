// Propósito: ao chegar em "Contas e Acessos" o colaborador entra no organograma abaixo do gestor. Antes o gestor da vaga nunca chegava ao processo nem ao vínculo (o card não tinha o campo),
//            e a pessoa aparecia solta no topo (caso Taylor, vínculo 32). Agora: (1) campo "A quem reporta" no card (preenchido pela vaga); (2) o gestor efetivo (processo, senão vaga) vai para o vínculo
//            ao sair de "Contrato" e é conferido ao entrar em "Contas e Acessos"; (3) trocar o gestor no card, com vínculo já aberto, atualiza o vínculo; (4) sair de "Contrato" exige gestor (pendência).
// Entradas: api/index.js, public/app.js. Saídas: os mesmos arquivos alterados. Execução: node scripts/2026-12-11_admissao_gestor_organograma.js (raiz do repo)
const fs = require('fs');
function edita(f, fn) { let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n'); s = fn(s); fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); }
const troca = (s, a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 70)); return s.replace(a, () => b); };

edita('api/index.js', s => {
  // helpers + gestor efetivo no carregamento da admissão
  s = troca(s, "async function rhCarregarAdmissao(id) {\n  const r = await query('SELECT * FROM erp_rh_admissoes WHERE id=$1', [Number(id)]);\n  if (!r.length) return null;\n  const adm = r[0];\n",
`// Gestor "efetivo" do processo: o escolhido no card; se ainda não foi, o da vaga vinculada (é de onde ele vinha — a vaga tem "A quem reporta", o card não tinha).
async function rhGestorEfetivo(adm) {
  if (adm.gestor_id) return adm.gestor_id;
  if (!adm.vaga_id) return null;
  const v = await query('SELECT gestor_id FROM erp_rh_vagas WHERE id=$1', [adm.vaga_id]);
  return v.length ? v[0].gestor_id : null;
}
// Põe a pessoa no organograma: grava o gestor efetivo no processo (se vazio) e no vínculo aberto (se o vínculo ainda não tem gestor).
async function rhPosicionarNoOrganograma(adm) {
  const g = await rhGestorEfetivo(adm);
  if (!g || await rhValidarGestor(adm.colaborador_id, g)) return null;
  if (!adm.gestor_id) await query('UPDATE erp_rh_admissoes SET gestor_id=$1 WHERE id=$2', [g, adm.id]);
  await query('UPDATE erp_rh_vinculos SET gestor_id=$1 WHERE colaborador_id=$2 AND desligamento IS NULL AND gestor_id IS NULL', [g, adm.colaborador_id]);
  return g;
}

async function rhCarregarAdmissao(id) {
  const r = await query('SELECT * FROM erp_rh_admissoes WHERE id=$1', [Number(id)]);
  if (!r.length) return null;
  const adm = r[0];
  adm.gestor_efetivo = await rhGestorEfetivo(adm);
`);
  // pendência na etapa Contrato
  s = troca(s, "      if (!adm.admissao_prevista) p.push('Falta a data de admissão — é ela que abre o vínculo.');\n      return p;",
    "      if (!adm.admissao_prevista) p.push('Falta a data de admissão — é ela que abre o vínculo.');\n      if (!adm.gestor_efetivo) p.push('Defina a quem o colaborador reporta (campo “A quem reporta”, em Dados do processo) — é o que o coloca no organograma.');\n      return p;");
  // vínculo nasce com o gestor efetivo
  s = troca(s, "        [adm.colaborador_id, String(adm.admissao_prevista).slice(0, 10), adm.cargo_pretendido,\n         adm.nivel_pretendido, adm.departamento, adm.centro_custo, adm.gestor_id,",
    "        [adm.colaborador_id, String(adm.admissao_prevista).slice(0, 10), adm.cargo_pretendido,\n         adm.nivel_pretendido, adm.departamento, adm.centro_custo, adm.gestor_efetivo || null,");
  // ao entrar em Contas e Acessos, confere/posiciona
  s = troca(s, "  await query('UPDATE erp_rh_admissoes SET etapa=$1, updated_at=now() WHERE id=$2', [destino, adm.id]);\n",
    "  await query('UPDATE erp_rh_admissoes SET etapa=$1, updated_at=now() WHERE id=$2', [destino, adm.id]);\n  // Chegou em Contas e Acessos: a pessoa já é colaboradora — garante que ela esteja no organograma, abaixo do gestor.\n  if (destino === 'contas_acessos') await rhPosicionarNoOrganograma(adm);\n");
  // PUT: trocar gestor com vínculo aberto
  s = troca(s, "  if (vagaLog) {\n    await query(\n      `INSERT INTO erp_rh_admissao_hist (admissao_id, de_etapa, para_etapa, movido_por, observacao)",
`  // Trocou o gestor no card com o vínculo já aberto: o organograma lê o vínculo, então ele acompanha.
  const iGestor = cols.indexOf('gestor_id');
  if (iGestor >= 0 && vals[iGestor] != null && !(await rhValidarGestor(dados.adm.colaborador_id, vals[iGestor]))) {
    await query('UPDATE erp_rh_vinculos SET gestor_id=$1 WHERE colaborador_id=$2 AND desligamento IS NULL', [vals[iGestor], dados.adm.colaborador_id]);
  }
  if (vagaLog) {
    await query(
      \`INSERT INTO erp_rh_admissao_hist (admissao_id, de_etapa, para_etapa, movido_por, observacao)`);
  return s;
});

edita('public/app.js', s => {
  s = troca(s, "async function rhAbrirCard(id) {\n  let d, vagas;\n  try {\n    [d, vagas] = await Promise.all([api('/api/rh/admissoes/' + id), api('/api/rh/vagas').catch(() => [])]);\n  } catch (e) { return toast(e.message); }\n  const a = d.admissao, ed = d.pode.editar;\n",
`async function rhAbrirCard(id) {
  let d, vagas, todos;
  try {
    [d, vagas, todos] = await Promise.all([api('/api/rh/admissoes/' + id), api('/api/rh/vagas').catch(() => []), api('/api/rh/colaboradores').catch(() => [])]);
  } catch (e) { return toast(e.message); }
  const a = d.admissao, ed = d.pode.editar;
  // "A quem reporta": gente ativa com vínculo aberto (menos o próprio candidato). Vazio no card = vale o gestor da vaga vinculada.
  const vagaDoCard = vagas.find(v => v.id === a.vaga_id);
  const gestorInicial = a.gestor_id || (vagaDoCard && vagaDoCard.gestor_id) || '';
  const opcoesGestorAdm = [{ v: '', t: '— ninguém definido ainda —' },
    ...todos.filter(p => p.ativo && !p.desligamento && p.id !== a.colaborador_id).map(p => ({ v: String(p.id), t: p.name + (p.cargo ? ' · ' + p.cargo : '') }))];
`);
  s = troca(s, "        ${fldSel('ad-vaga_id', 'Vaga', [{ v: '', t: '— nenhuma vinculada —' }, ...vagas.map(v => ({ v: String(v.id), t: rhVagaLabel(v) }))], a.vaga_id ? String(a.vaga_id) : '')}\n",
    "        ${fldSel('ad-vaga_id', 'Vaga', [{ v: '', t: '— nenhuma vinculada —' }, ...vagas.map(v => ({ v: String(v.id), t: rhVagaLabel(v) }))], a.vaga_id ? String(a.vaga_id) : '')}\n        ${fldSel('ad-gestor_id', 'A quem reporta (posição no organograma)', opcoesGestorAdm, gestorInicial ? String(gestorInicial) : '')}\n");
  s = troca(s, "    setar('ad-home_office_dia', vagaEscolhida.home_office_dia);\n", "    setar('ad-home_office_dia', vagaEscolhida.home_office_dia);\n    if (vagaEscolhida.gestor_id) setar('ad-gestor_id', String(vagaEscolhida.gestor_id));\n");
  s = troca(s, "   'home_office_dia'].forEach(k => { const e = $('#ad-' + k); if (e) body[k] = e.value; });", "   'home_office_dia', 'gestor_id'].forEach(k => { const e = $('#ad-' + k); if (e) body[k] = e.value; });");
  return s;
});
console.log('ok');
