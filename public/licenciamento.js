// Licenciamento veicular: regra de validade do CRLV por estado e final de placa + leitura do texto de um CRLV.
// Propósito: dizer até quando um CRLV protege o veículo. Regra: o CRLV do exercício E vale até o PRAZO LIMITE do licenciamento
//   de E+1 para o estado de registro e o final da placa (é o último dia para licenciar sem infração); se esse calendário ainda
//   não estiver cadastrado, só se pode afirmar até 31/12/E.
// Entradas: texto extraído do CRLV (pdf.js) ou campos digitados; calendário em public/licenciamento-calendario.js (window.LICENCIAMENTO_CALENDARIO).
// Saídas: window.licenciamento = { prazo, avalia, extraiCRLV, finalDaPlaca, UFS } (e module.exports para os testes).
// Como testar: node scripts/2026-12-22_testa_licenciamento.js
(function () {
  'use strict';
  const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
  const cal = () => (typeof window !== 'undefined' && window.LICENCIAMENTO_CALENDARIO) || (typeof module !== 'undefined' && module.exports && module.exports.__cal) || {};

  const placaLimpa = p => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  // Final da placa = último dígito (nas placas Mercosul o último caractere também é número).
  const finalDaPlaca = p => { const m = placaLimpa(p).match(/(\d)[^\d]*$/); return m ? m[1] : null; };

  // Prazo limite do licenciamento do exercício `ano` para (UF, placa). Devolve { data, fonte, confianca, observacao } ou null.
  // As chaves de "prazos" são o último dígito ("5") ou, em estados que agrupam pelos DOIS últimos dígitos (PA), uma lista
  // "01,11,21,31". Aceita também só o final ("5") no lugar da placa.
  function prazo(uf, ano, placaOuFinal) {
    const e = (cal()[String(uf || '').toUpperCase()] || {})[String(ano)];
    if (!e || !e.prazos) return null;
    const p = placaLimpa(placaOuFinal), digs = p.replace(/\D/g, '');
    const d1 = p.length <= 2 ? digs.slice(-1) : (finalDaPlaca(p) || ''), d2 = p.length <= 2 ? digs.padStart(2, '0') : (p.match(/(\d{2})$/) || [])[1] || '';
    let data = null;
    for (const [k, v] of Object.entries(e.prazos)) {
      const toks = k.split(',').map(x => x.trim());
      if (toks.some(t => (t.length === 1 && t === d1) || (t.length === 2 && t === d2))) { data = v; break; }
    }
    if (!data) return null;
    return { data, fonte: e.fonte || '', confianca: e.confianca || 'media', observacao: e.observacao || '', conferido_em: e.conferido_em || '' };
  }

  const dias = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);

  // Avalia um CRLV. `hoje` = 'AAAA-MM-DD'. Retorna { situacao, validade, validadeConfirmada, final, prazoProximo, avisos, resumo }.
  //   situacao: 'regular' | 'vencendo' (<= 30 dias) | 'vencido' | 'indeterminado' (falta calendário ou dado).
  function avalia({ uf, exercicio, placa, hoje, prazoManual }) {
    const avisos = [];
    const final = finalDaPlaca(placa);
    const ex = Number(exercicio) || null;
    const out = { final, uf: uf || null, exercicio: ex, validade: null, validadeConfirmada: false, prazoProximo: null, situacao: 'indeterminado', avisos, resumo: '' };
    if (!final) avisos.push('Placa inválida ou não informada: sem o final da placa não dá para achar o prazo.');
    if (!ex) avisos.push('Exercício (ano) do CRLV não identificado.');
    if (!uf) avisos.push('Estado de registro do veículo não identificado.');
    if (!final || !ex || !uf) { out.resumo = 'Faltam dados para validar.'; return out; }
    const p = prazoManual ? { data: prazoManual, fonte: 'informado manualmente', confianca: 'manual' } : prazo(uf, ex + 1, placa);
    out.prazoProximo = p;
    if (p) {
      out.validade = p.data; out.validadeConfirmada = p.confianca !== 'baixa' && p.confianca !== 'previsao';
      if (p.confianca === 'previsao') avisos.push(`PREVISÃO: o calendário oficial de ${uf} para ${ex + 1} ainda não foi publicado; esta data repete o padrão do ano anterior e NÃO é oficial. Confirme no Detran e, quando sair, informe o prazo oficial.`);
      if (p.confianca === 'baixa') avisos.push(`O prazo de ${uf} para ${ex + 1} está marcado como de baixa confiança (${p.fonte || 'sem fonte oficial'}): confira no site do Detran.`);
    } else {
      out.validade = ex + '-12-31';
      avisos.push(`O calendário de ${ex + 1} de ${uf} ainda não está cadastrado: só dá para garantir a validade até 31/12/${ex}. Informe o prazo oficial quando for publicado.`);
    }
    if (!p && hoje > out.validade) { out.situacao = 'indeterminado'; out.resumo = `CRLV de ${ex}; falta o calendário ${ex + 1} de ${uf} para saber o prazo do licenciamento.`; return out; }
    const falta = dias(hoje, out.validade);
    if (falta < 0) { out.situacao = 'vencido'; out.resumo = `Vencido há ${-falta} dia(s): o prazo do licenciamento ${ex + 1} (${uf}, final ${final}) era ${out.validade.split('-').reverse().join('/')}.`; }
    else if (falta <= 30) { out.situacao = 'vencendo'; out.resumo = `Vence em ${falta} dia(s), em ${out.validade.split('-').reverse().join('/')}.`; }
    else { out.situacao = 'regular'; out.resumo = `Regular até ${out.validade.split('-').reverse().join('/')}.`; }
    if (ex > Number(hoje.slice(0, 4))) avisos.push('Exercício do CRLV é maior que o ano atual: confira o documento.');
    return out;
  }

  // Leitura tolerante do texto de um CRLV-e. No PDF real (Senatran) os rótulos vêm todos juntos e os valores depois, em bloco
  // ("... ABC1D25 2026 2025 2026 ..." = placa, exercício, ano fabricação, ano modelo), então a leitura é por POSIÇÃO a partir da placa,
  // com os rótulos como segunda tentativa. Cada campo que não for achado volta vazio — quem aprova completa/corrige na tela.
  const UF_RE = 'AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO';
  const ESPECIE = 'PASSAGEIRO|CARGA|MISTO|MISTA|TRACAO|ESPECIAL|COLECAO|COMPETICAO|CORRIDA|MOTOCICLETA|MOTONETA|CICLOMOTOR|TRICICLO|QUADRICICLO|AUTOMOVEL|CAMIONETA|CAMINHONETE|UTILITARIO|CAMINHAO|ONIBUS|MICROONIBUS|REBOQUE|SEMI-REBOQUE|SEMIREBOQUE|TRATOR|SIDE-CAR|CHASSI';
  function extraiCRLV(texto) {
    const t = String(texto || '').replace(/\s+/g, ' ').trim();
    const r = { placa: '', renavam: '', exercicio: '', anoFab: '', anoMod: '', modelo: '', uf: '', municipio: '', nome: '', alienacao: false, emitidoEm: '', achados: [] };
    const pick = (re, i = 1) => { const m = t.match(re); return m ? m[i].trim() : ''; };
    const mp = t.match(/\b([A-Z]{3}-?\d[A-Z0-9]\d{2})\b/);
    if (mp) {
      r.placa = mp[1].replace('-', '');
      const antes = t.slice(Math.max(0, mp.index - 30), mp.index);
      r.renavam = (antes.match(/(\d{9,11})\s*$/) || [])[1] || '';
      const pos = t.slice(mp.index + mp[0].length).match(/^\s*(20\d{2})\s+((?:19|20)\d{2})\s+((?:19|20)\d{2})\b/);
      if (pos) { r.exercicio = pos[1]; r.anoFab = pos[2]; r.anoMod = pos[3]; }
    }
    if (!r.renavam) r.renavam = pick(/RENAVAM\D{0,40}(\d{9,11})/i) || pick(/\b(\d{11})\b/);
    if (!r.exercicio) r.exercicio = pick(/EXERC[ÍI]CIO\D{0,30}(20\d{2})/i);
    if (!r.anoFab) r.anoFab = pick(/ANO\s*(?:DE\s*)?FABRICA[ÇC][ÃA]O\D{0,30}((?:19|20)\d{2})/i);
    if (!r.anoMod) r.anoMod = pick(/ANO\s*(?:DO\s*)?MODELO\D{0,30}((?:19|20)\d{2})/i);
    // Marca/modelo/versão: vem logo depois do código de segurança (11 dígitos) + CAT, e antes da espécie/tipo.
    r.modelo = pick(new RegExp('\\d{11}\\s+(?:\\*{2,}|\\d{1,3})\\s+(.+?)\\s+(?:' + ESPECIE + ')\\b')) ||
      pick(new RegExp('MARCA\\s*/\\s*MODELO(?:\\s*/\\s*VERS[ÃA]O)?\\s*:?\\s*(.+?)\\s+(?:ESP[ÉE]CIE|TIPO|COMBUST[ÍI]VEL|COR|CATEGORIA|CAPACIDADE|PLACA|ANO|CHASSI|N[ÚU]MERO|' + ESPECIE + ')\\b', 'i'));
    // Município/UF de registro: "<MUNICÍPIO> <UF> <dd/mm/aaaa>" (campo LOCAL / DATA).
    const m = t.match(new RegExp("([A-ZÀ-Ú][A-ZÀ-Ú' .-]{2,40}?)\\s+(" + UF_RE + ')\\s+\\d{2}/\\d{2}/\\d{4}')) || t.match(new RegExp("LOCAL\\s*:?\\s*([A-ZÀ-Ú][A-ZÀ-Ú' .-]{1,40}?)\\s+(" + UF_RE + ')\\b'));
    if (m) { r.municipio = m[1].trim(); r.uf = m[2]; }
    // Proprietário: o nome que antecede o CPF/CNPJ (sem o valor da carroceria, que vem colado antes).
    const n = t.match(/([A-ZÀ-Ú][A-ZÀ-Ú .'-]{3,80}?)\s+(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})/);
    if (n) r.nome = n[1].replace(/^(?:N[ÃãA]O\s+APLIC[AÁ]VEL|ABERTA|FECHADA|SEM\s+CARROCERIA|INEXISTENTE)\s+/i, '').replace(/^(?:O\s+)?APLIC[AÁ]VEL\s+/i, '').trim();
    r.alienacao = /ALIENA[ÇC][ÃA]O\s+FIDUCI[ÁA]RIA/i.test(t);
    r.emitidoEm = pick(/emitido\s+por\s+\S+\s+\(\w+\)\s+em\s+(\d{2}\/\d{2}\/\d{4})/i);
    ['placa', 'renavam', 'exercicio', 'anoFab', 'anoMod', 'modelo', 'uf', 'nome'].forEach(k => { if (r[k]) r.achados.push(k); });
    return r;
  }

  const api = { UFS, prazo, avalia, extraiCRLV, finalDaPlaca, placaLimpa };
  if (typeof window !== 'undefined') window.licenciamento = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
