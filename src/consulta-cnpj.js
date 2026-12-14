// Consulta de CNPJ em fontes públicas gratuitas (dados abertos da Receita Federal): BrasilAPI e, de reserva, ReceitaWS.
// Só o número do CNPJ sai do servidor; nenhum dado interno é enviado. Funções puras exceto consultarCnpj (rede).
const digitos = v => String(v || '').replace(/\D/g, '');
function cnpjValido(v) {
  const d = digitos(v); if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const dv = n => { let s = 0, p = n - 7; for (let i = 0; i < n; i++) { s += Number(d[i]) * p--; if (p < 2) p = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}
function cpfValido(v) {
  const d = digitos(v); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}
const cap = s => String(s || '').trim();
const juntaEnd = (log, num, comp, bairro, mun, uf, cep) => [[log, num].map(cap).filter(Boolean).join(', '), cap(comp), cap(bairro), [cap(mun), cap(uf)].filter(Boolean).join('/'), cep ? 'CEP ' + cap(cep) : ''].filter(Boolean).join(' — ');
function daBrasilApi(j, cnpj) {
  const sit = cap(j.descricao_situacao_cadastral);
  return { cnpj, razao_social: cap(j.razao_social), fantasia: cap(j.nome_fantasia), situacao: sit, ativa: /ativa/i.test(sit),
    telefone: cap(j.ddd_telefone_1), email: cap(j.email).toLowerCase(), endereco: juntaEnd(j.descricao_tipo_de_logradouro ? j.descricao_tipo_de_logradouro + ' ' + j.logradouro : j.logradouro, j.numero, j.complemento, j.bairro, j.municipio, j.uf, j.cep),
    atividade: cap(j.cnae_fiscal_descricao), abertura: cap(j.data_inicio_atividade), fonte: 'BrasilAPI (Receita Federal)' };
}
function daReceitaWs(j, cnpj) {
  const sit = cap(j.situacao);
  return { cnpj, razao_social: cap(j.nome), fantasia: cap(j.fantasia), situacao: sit, ativa: /ativa/i.test(sit), telefone: cap(j.telefone).split('/')[0].trim(), email: cap(j.email).toLowerCase(),
    endereco: juntaEnd(j.logradouro, j.numero, j.complemento, j.bairro, j.municipio, j.uf, j.cep), atividade: cap((j.atividade_principal && j.atividade_principal[0] && j.atividade_principal[0].text) || ''),
    abertura: cap(j.abertura), fonte: 'ReceitaWS (Receita Federal)' };
}
async function buscar(url, ms) { const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'erp-consulta-cnpj' }, signal: AbortSignal.timeout(ms) }); return { status: r.status, json: await r.json().catch(() => null) }; }
// Devolve { ok, dados } ou { ok:false, motivo: 'nao_encontrado' | 'indisponivel' }.
async function consultarCnpj(cnpj) {
  const d = digitos(cnpj);
  try {
    const a = await buscar('https://brasilapi.com.br/api/cnpj/v1/' + d, 9000);
    if (a.status === 200 && a.json && a.json.razao_social) return { ok: true, dados: daBrasilApi(a.json, d) };
    if (a.status === 404) return { ok: false, motivo: 'nao_encontrado' };
  } catch (e) { /* tenta a reserva */ }
  try {
    const b = await buscar('https://receitaws.com.br/v1/cnpj/' + d, 9000);
    if (b.json && b.json.status === 'OK') return { ok: true, dados: daReceitaWs(b.json, d) };
    if (b.json && /inv[aá]lido|n[aã]o encontrad/i.test(String(b.json.message || ''))) return { ok: false, motivo: 'nao_encontrado' };
  } catch (e) { /* sem resposta */ }
  return { ok: false, motivo: 'indisponivel' };
}
module.exports = { digitos, cnpjValido, cpfValido, consultarCnpj, daBrasilApi, daReceitaWs };
