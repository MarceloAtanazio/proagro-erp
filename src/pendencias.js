// ============================================================
// Pendências: o que espera uma ação, do mais urgente ao que pode esperar.
//
// Só regras e textos, sem banco: quem consulta é GET /api/pendencias (api/index.js), que já entrega aqui apenas o que a pessoa pode ver.
//  - Um assunto é uma linha, com quantidade, valor, prazo e a tela que resolve. Resolvido na tela de origem, sai da lista sozinho.
//  - O prazo é o dia de AGIR, não o do acontecimento: a viagem que sai na segunda tem de ser liberada no último dia útil antes dela.
//  - Grupos: atraso (o prazo passou) · semana (vence em até 7 dias) · depois · acumulo (antigo: recolhido e fora do contador do menu).
// ============================================================
const { soma, dif, ehFeriado, resumoPeriodo } = require('./ferias-regras');

const JANELA_DIAS = 7;             // "semana" vai de hoje a hoje + 7
const AVISO_DOC_DIAS = 30;         // CNH, CRLV e seguro
const AVISO_EXPERIENCIA_DIAS = 30; // antes dos marcos de 45 e de 90 dias
const AVISO_CONTRATO_DIAS = 90;
const AVISO_VIAGEM_DIAS = 2;       // quem viaja é lembrado da comprovação dois dias antes de a viagem terminar
const ACUMULO_DIAS = 30;           // pagamentos sem comprovante olhados para trás
const LINHAS_ABERTAS = 3;          // itens mostrados dentro da linha; o resto fica na tela de origem

// No mesmo prazo, esta é a ordem de leitura: primeiro o que envolve dinheiro com data, depois o que só pede acompanhamento.
const ORDEM = ['via-comprovacao', 'fin-vencidos', 'fin-tesouraria', 'fin-aprovacao', 'via-aprovacao', 'via-documentos', 'via-km', 'rh-experiencia', 'rh-ferias', 'rh-admissao',
  'contratos', 'rh-dossie', 'sup-aprovacao', 'sup-comprar', 'sup-cotacao', 'sup-minimo', 'fin-comprovante', 'sup-termo'];

// ---------------- datas e textos ----------------
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const dow = iso => new Date(iso + 'T00:00:00Z').getUTCDay();
const nomeDia = iso => DIAS[dow(iso)];
const dm = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const maiuscula = t => t.charAt(0).toUpperCase() + t.slice(1);
const ehFimDeSemana = iso => dow(iso) % 6 === 0;
const ehUtil = iso => !ehFimDeSemana(iso) && !ehFeriado(iso);
function ultimoDiaUtilAntes(iso) { let d = soma(iso, -1); while (!ehUtil(d)) d = soma(d, -1); return d; }
function ultimoDiaDoMes(iso) { const [a, m] = iso.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); }

// "hoje", "amanhã", "na quinta", "em 24/01": o dia dentro de uma frase
function quando(iso, hoje) {
  const d = dif(hoje, iso);
  if (d === 0) return 'hoje';
  if (d === 1) return 'amanhã';
  if (d === -1) return 'ontem';
  if (d > 1 && d < 7) return (ehFimDeSemana(iso) ? 'no ' : 'na ') + nomeDia(iso);
  return 'em ' + dm(iso);
}
// Etiqueta do prazo: "1 dia de atraso", "Amanhã, 30/12", "Sexta, 08/01", "24/01", "Sem prazo"
function etiquetaPrazo(prazo, hoje) {
  if (!prazo) return { texto: 'Sem prazo', classe: 'off' };
  const d = dif(hoje, prazo);
  if (d < 0) return { texto: d === -1 ? '1 dia de atraso' : `${-d} dias de atraso`, classe: 'late', dia: prazo };
  const dia = d > 300 ? `${dm(prazo)}/${prazo.slice(0, 4)}` : dm(prazo);
  const nome = d === 0 ? 'Hoje, ' : d === 1 ? 'Amanhã, ' : d < 14 ? maiuscula(nomeDia(prazo)) + ', ' : '';
  return { texto: nome + dia, classe: d <= JANELA_DIAS ? 'warn' : '', dia: prazo };
}
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const enumera = v => (v.length < 2 ? v.join('') : v.slice(0, -1).join(', ') + ' e ' + v[v.length - 1]);
// Até três nomes por extenso; acima disso, os dois primeiros e quantos faltam
function nomes(lista) {
  const v = [...new Set(lista.filter(Boolean))];
  return v.length <= 3 ? enumera(v) : `${v[0]}, ${v[1]} e mais ${v.length - 2}`;
}
const somaValores = v => Math.round(v.reduce((s, x) => s + (Number(x) || 0), 0) * 100) / 100;

// ---------------- viagens ----------------
function destinoDe(v) {
  const d = Array.isArray(v.destinos) ? v.destinos.filter(x => x && x.municipio) : [];
  if (d.length) return `${d[0].municipio}${d[0].uf ? ', ' + d[0].uf : ''}${d.length > 1 ? ' e mais ' + (d.length - 1) : ''}`;
  return String(v.destino || '').trim();
}
function periodoDe(ini, fim) {
  if (!fim || ini === fim) return dm(ini);
  return ini.slice(0, 7) === fim.slice(0, 7) ? `${ini.slice(8, 10)} a ${dm(fim)}` : `${dm(ini)} a ${dm(fim)}`;
}
// O mesmo "Solicitado" da lista de Viáticos: o total gravado ou, nas viagens antigas, a soma da previsão por categoria.
function totalSolicitado(v) {
  if (Number(v.valor_solicitado) > 0) return Number(v.valor_solicitado);
  const p = v.previsao_por_categoria;
  return p && typeof p === 'object' ? somaValores(Object.values(p)) : 0;
}
const pessoaEDestino = v => [v.nome, destinoDe(v)].filter(Boolean).join(', ');
// A viagem precisa estar liberada no último dia útil antes da saída. Pedido feito depois desse dia tem o próprio dia do pedido como prazo.
function prazoDaAprovacao(v) {
  const util = ultimoDiaUtilAntes(v.data_inicio);
  return v.pedido_em && v.pedido_em > util ? v.pedido_em : util;
}

// ---------------- montagem ----------------
const grupoDoPrazo = (prazo, hoje) => (!prazo ? 'depois' : prazo < hoje ? 'atraso' : dif(hoje, prazo) <= JANELA_DIAS ? 'semana' : 'depois');
// Separa os itens de um assunto pelo grupo do prazo e devolve, para cada grupo com alguma coisa, os itens em ordem de prazo.
function porGrupo(itens, hoje) {
  const g = { atraso: [], semana: [], depois: [] };
  itens.slice().sort((a, b) => String(a.prazo || '9').localeCompare(String(b.prazo || '9'))).forEach(i => g[grupoDoPrazo(i.prazo, hoje)].push(i));
  return Object.entries(g).filter(([, v]) => v.length);
}

const DOCUMENTOS = {
  cnh: { um: 'CNH', varios: 'CNH', fem: true, seu: 'Sua CNH' },
  crlv: { um: 'CRLV', varios: 'CRLV', fem: false, seu: 'Seu CRLV' },
  seguro: { um: 'seguro de carro', varios: 'seguros de carro', fem: false, seu: 'O seguro do seu carro' }
};
const efeitoDoDocumento = (tipo, verbo) => (tipo === 'cnh' ? `${verbo}, a pessoa não pode dirigir a serviço.` : `${verbo}, o carro próprio fica bloqueado para viagem.`);

// Um item por documento vencido ou a vencer. Quem foi dispensado (não usa carro a serviço) não é cobrado.
function documentosAVencer(pessoas, hoje) {
  const limite = soma(hoje, AVISO_DOC_DIAS), out = [];
  pessoas.filter(p => !p.dispensado).forEach(p => {
    [['cnh', p.cnh_validade], ['crlv', p.crlv_validade], ['seguro', p.possui_seguro ? p.seguro_validade : null]]
      .forEach(([tipo, dia]) => { if (dia && dia <= limite) out.push({ tipo, nome: p.nome, prazo: dia }); });
  });
  return out;
}

// Frase das saídas: "Saem segunda e terça. Sexta é feriado, então quinta é o último dia útil para transferir."
function fraseDaSaida(viagens, prazo, hoje) {
  const dias = [...new Set(viagens.map(v => v.data_inicio))].sort(), primeira = dias[0], ultima = dias[dias.length - 1];
  const nome = d => { const n = dif(hoje, d); return n === 0 ? 'hoje' : n === 1 ? 'amanhã' : n > 1 && n < 7 ? nomeDia(d) : dm(d); };
  const saida = viagens.length === 1 ? `${primeira < hoje ? 'Começou' : 'Sai'} ${quando(primeira, hoje)}.`
    : dias.length === 1 ? `Saem ${quando(primeira, hoje)}.`
    : dias.length <= 3 && dif(hoje, ultima) <= 7 ? `Saem ${enumera(dias.map(nome))}.` : `Saem entre ${dm(primeira)} e ${dm(ultima)}.`;
  if (prazo !== ultimoDiaUtilAntes(primeira)) return `${saida} ${viagens.length === 1 ? 'Foi pedida' : 'A primeira foi pedida'} depois do último dia útil antes da saída.`;
  const feriados = [];
  for (let d = soma(prazo, 1); d < primeira; d = soma(d, 1)) if (!ehFimDeSemana(d) && ehFeriado(d)) feriados.push(nome(d));
  // com prazos diferentes na mesma linha, o limite vale só para as primeiras
  const k = viagens.filter(v => v.prazo === prazo).length, limite = nome(prazo), fim = `é o último dia útil para transferir${k === viagens.length ? '' : k === 1 ? ' a primeira' : ` ${k} delas`}.`;
  const regra = feriados.length ? `${maiuscula(enumera(feriados))} ${feriados.length > 1 ? 'são feriados' : 'é feriado'}, então ${limite} ${fim}`
    : `${maiuscula(limite)} ${fim}`;
  return `${saida} ${regra}`;
}

function linhasDeViaticos(d, hoje) {
  const out = [];
  const viagens = (id, grupo, itens, valorDe, linha) => out.push({
    id, grupo, area: 'viaticos', prazo: itens[0].prazo, valor: somaValores(itens.map(valorDe)),
    abrir: itens.length === 1 ? { tela: 'viagem', id: itens[0].id } : { tela: 'viagens', situacao: id === 'via-aprovacao' ? 'em_approvals' : 'aguardando_comprovacao' },
    botao: itens.length === 1 ? 'Abrir viagem' : 'Ver viagens',
    ...(itens.length > 1 ? { itens: itens.slice(0, LINHAS_ABERTAS).map(v => ({ id: v.id, nome: v.nome, local: destinoDe(v), periodo: periodoDe(v.data_inicio, v.data_fim), valor: valorDe(v) })),
      resto: Math.max(0, itens.length - LINHAS_ABERTAS) } : {}),
    ...linha
  });

  // Viagem que terminou e ainda não foi comprovada (uma por família de OTs)
  porGrupo(d.comprovar || [], hoje).forEach(([g, v]) => {
    const n = v.length, a = v[0];
    viagens('via-comprovacao', g, v, x => x.valor_liberado, g === 'atraso'
      ? { titulo: plural(n, 'viagem sem comprovação', 'viagens sem comprovação'),
          detalhe: n === 1 ? `${pessoaEDestino(a)}. O prazo terminou ${quando(a.prazo, hoje)}${a.liberada ? '; o bloqueio já foi liberado' : ''}.` : `A mais antiga é de ${a.nome}, com prazo até ${dm(a.prazo)}.` }
      : { titulo: plural(n, 'viagem para comprovar', 'viagens para comprovar'),
          detalhe: n === 1 ? `${pessoaEDestino(a)}. Terminou ${quando(a.data_fim, hoje)}.` : 'Já terminaram e ainda estão nos 3 dias úteis de prazo.' });
  });

  // Pedido de viagem que ainda não foi aprovado
  porGrupo((d.aprovar || []).map(v => ({ ...v, prazo: prazoDaAprovacao(v) })), hoje).forEach(([g, v]) => {
    v.sort((a, b) => a.prazo.localeCompare(b.prazo) || a.data_inicio.localeCompare(b.data_inicio) || String(a.nome).localeCompare(String(b.nome)));
    const n = v.length, a = v[0], quem = n === 1 ? pessoaEDestino(a) + '. ' : '';
    let detalhe;
    if (g === 'depois') detalhe = n === 1 ? `${quem}Começa ${quando(a.data_inicio, hoje)}.` : `A primeira sai ${quando(a.data_inicio, hoje)}.`;
    else if (g === 'semana') detalhe = quem + fraseDaSaida(v, a.prazo, hoje);
    else if (n > 1) detalhe = (v.every(x => x.data_inicio === a.data_inicio) ? (a.data_inicio < hoje ? 'Todas eram para sair' : 'Todas saem') : a.data_inicio < hoje ? 'A mais antiga era para sair' : 'A mais antiga sai') + ` ${quando(a.data_inicio, hoje)}.`;
    else if (a.data_fim < hoje) detalhe = `${quem}A viagem era de ${periodoDe(a.data_inicio, a.data_fim)}. Cancele ou atualize o pedido.`;
    else detalhe = `${quem}${a.data_inicio <= hoje ? 'Começou' : 'Sai'} ${quando(a.data_inicio, hoje)} e ainda não foi aprovada.`;
    viagens('via-aprovacao', g, v, totalSolicitado, { titulo: plural(n, g === 'depois' ? 'viagem em aprovação' : 'viagem ainda em aprovação', g === 'depois' ? 'viagens em aprovação' : 'viagens ainda em aprovação'), detalhe });
  });

  // Quilometragem enviada: aprovada neste mês, entra no pagamento do mês seguinte; virando o mês, escorrega mais trinta dias
  const km = d.km_aprovar;
  if (km && km.n) {
    const prazo = ultimoDiaDoMes(hoje), ate = dif(hoje, prazo) === 0 ? 'hoje' : dif(hoje, prazo) === 1 ? 'até amanhã' : dif(hoje, prazo) < 7 ? 'até ' + nomeDia(prazo) : 'até ' + dm(prazo);
    const pagos = km.n === 1 ? ['Aprovado', 'é pago'] : ['Aprovados', 'são pagos'];
    out.push({ id: 'via-km', grupo: grupoDoPrazo(prazo, hoje), area: 'viaticos', prazo, valor: somaValores([km.valor]),
      titulo: plural(km.n, 'reembolso de km para aprovar', 'reembolsos de km para aprovar'),
      detalhe: `${pagos[0]} ${ate}, ${pagos[1]} em ${dm(km.pago_em)}. Depois disso, só em ${dm(km.pago_se_atrasar)}.`,
      botao: 'Revisar', abrir: { tela: 'km' } });
  }

  // CNH, CRLV e seguro de quem dirige a serviço
  porGrupo(documentosAVencer(d.pessoas || [], hoje), hoje).forEach(([g, v]) => {
    const n = v.length, tipos = [...new Set(v.map(x => x.tipo))], doc = tipos.length === 1 ? DOCUMENTOS[tipos[0]] : null, venceu = g === 'atraso';
    const nome = doc ? (n === 1 ? doc.um : doc.varios) : 'documentos de motorista';
    const estado = !venceu ? 'vencendo' : (doc && doc.fem ? 'vencida' : 'vencido') + (n === 1 ? '' : 's');
    const verbo = tipos[0] === 'cnh' ? 'Vencida' : 'Vencido';
    const quem = v.map(x => `${x.nome} (${doc ? '' : DOCUMENTOS[x.tipo].um + ' '}${venceu ? 'em ' + dm(x.prazo) : quando(x.prazo, hoje).replace(/^(na|no|em) /, '')})`);
    out.push({ id: 'via-documentos', grupo: g, area: 'viaticos', prazo: v[0].prazo, titulo: `${n} ${nome} ${estado}`,
      detalhe: `${nomes(quem)}. ${doc ? efeitoDoDocumento(tipos[0], verbo) : 'Com documento vencido, a pessoa não viaja de carro próprio.'}`,
      botao: n === 1 ? 'Ver pessoa' : 'Ver pessoas', abrir: { tela: 'documentos' } });
  });
  return out;
}

// O que é da própria pessoa que viaja (quem só consulta Viáticos): os documentos dela, o km por enviar e a viagem por comprovar.
function linhasDeQuemViaja(d, hoje) {
  const out = [];
  documentosAVencer(d.pessoas || [], hoje).forEach(x => {
    const doc = DOCUMENTOS[x.tipo], venceu = x.prazo < hoje;
    out.push({ id: 'meu-' + x.tipo, grupo: grupoDoPrazo(x.prazo, hoje), area: 'viaticos', prazo: x.prazo, titulo: `${doc.seu} ${venceu ? 'venceu' : 'vence'} ${quando(x.prazo, hoje)}`,
      detalhe: `Envie o documento novo à administração. ${x.tipo === 'cnh' ? (venceu ? 'Até lá, você não pode dirigir a serviço.' : 'Com a CNH vencida, você não pode dirigir a serviço.')
        : venceu ? 'Até lá, seu carro fica bloqueado para viagem.' : 'Vencido, seu carro fica bloqueado para viagem.'}` });   // sem botão: quem atualiza o cadastro é a administração
  });
  (d.km_enviar || []).forEach(k => {
    const prazo = ultimoDiaDoMes(hoje), destino = destinoDe(k);
    out.push({ id: 'meu-km-' + k.id, grupo: grupoDoPrazo(prazo, hoje), area: 'viaticos', prazo, titulo: `${k.voltou ? 'Corrigir' : 'Enviar'} o km${destino ? ' de ' + destino : ''}`,
      detalhe: k.voltou ? 'O relatório voltou para ajuste. O motivo está dentro da viagem.' : 'O relatório está em rascunho. Enviado e aprovado neste mês, o reembolso é pago no dia 5 do próximo.',
      botao: 'Abrir relatório', abrir: { tela: 'viagem', id: k.id } });
  });
  // a que ainda não terminou só aparece perto do fim, como lembrete
  (d.comprovar || []).filter(v => dif(hoje, v.data_fim) <= AVISO_VIAGEM_DIAS).forEach(v => {
    const destino = destinoDe(v), atraso = v.prazo < hoje;
    out.push({ id: 'minha-viagem-' + v.id, grupo: grupoDoPrazo(v.prazo, hoje), area: 'viaticos', prazo: v.prazo, valor: somaValores([v.valor_liberado]), titulo: `Prestar contas ${destino ? 'de ' + destino : 'da viagem'}`,
      detalhe: v.data_fim >= hoje ? `A viagem termina ${quando(v.data_fim, hoje)}. São 3 dias úteis para comprovar no Flash.`
        : `${atraso ? 'O prazo de 3 dias úteis terminou.' : 'São 3 dias úteis para comprovar no Flash.'} Se já enviou tudo, é só aguardar a conferência.`,
      botao: 'Abrir viagem', abrir: { tela: 'viagem', id: v.id } });
  });
  return out;
}

function linhasDoFinanceiro(d, hoje) {
  const out = [], ate = soma(hoje, JANELA_DIAS), abertos = (d.abertos || []).filter(t => t.vence <= ate);
  const linha = (id, grupo, v, titulo, detalhe, abrir) => out.push({ id, grupo, area: 'financeiro', prazo: grupo === 'acumulo' ? null : v[0].vence, valor: somaValores(v.map(t => t.valor)), titulo, detalhe, botao: 'Ver títulos', abrir });
  const ordena = v => v.sort((a, b) => a.vence.localeCompare(b.vence));

  const vencidos = ordena(abertos.filter(t => t.vence < hoje));
  if (vencidos.length) linha('fin-vencidos', 'atraso', vencidos, plural(vencidos.length, 'conta vencida sem baixa', 'contas vencidas sem baixa'),
    `${vencidos.length === 1 ? 'Venceu' : 'A mais antiga venceu'} ${quando(vencidos[0].vence, hoje)}. Se já foi paga, falta registrar a baixa.`, { tela: 'titulos', situacao: 'vencido' });

  const aVencer = ordena(abertos.filter(t => t.vence >= hoje)), fora = aVencer.filter(t => !t.enviado), semAprovacao = aVencer.filter(t => t.enviado && !t.aprovado);
  if (fora.length) {
    const primeiro = fora[0].vence, k = fora.filter(t => t.vence === primeiro).length, sem = fora.filter(t => !t.aprovado).length, n = fora.length;
    linha('fin-tesouraria', 'semana', fora, plural(n, 'título por enviar à tesouraria', 'títulos por enviar à tesouraria'),
      `${n === 1 ? 'Vence' : k === n ? 'Todos vencem' : `${k} ${k === 1 ? 'vence' : 'vencem'}`} ${quando(primeiro, hoje)}. ${sem ? (n === 1 ? 'Está sem aprovação anexada.' : sem === n ? 'Nenhum tem aprovação anexada.' : `${sem} ${sem === 1 ? 'está' : 'estão'} sem aprovação anexada.`) : n === 1 ? 'A aprovação já está anexada.' : 'Todos já têm aprovação anexada.'}`,
      { tela: 'titulos', situacao: 'pendsel', de: hoje, ate });
  }
  if (semAprovacao.length) linha('fin-aprovacao', 'semana', semAprovacao, plural(semAprovacao.length, 'título na tesouraria sem aprovação anexada', 'títulos na tesouraria sem aprovação anexada'),
    `${semAprovacao.length === 1 ? 'Vence' : 'O primeiro vence'} ${quando(semAprovacao[0].vence, hoje)}.`, { tela: 'titulos', situacao: 'enviado', de: hoje, ate });

  const sc = d.sem_comprovante;
  if (sc && sc.n) out.push({ id: 'fin-comprovante', grupo: 'acumulo', area: 'financeiro', prazo: null, valor: somaValores([sc.valor]),
    titulo: plural(sc.n, 'pagamento sem comprovante anexado', 'pagamentos sem comprovante anexado'), detalhe: `Dos últimos ${ACUMULO_DIAS} dias.`,
    botao: 'Ver títulos', abrir: { tela: 'titulos', situacao: 'semcomp' } });
  return out;
}

function linhasDePessoas(d, hoje) {
  const out = [], poe = l => out.push({ area: 'pessoas', ...l });

  // Contrato de experiência: 45 dias, prorrogáveis até 90. O primeiro marco pede prorrogar ou não; o segundo, efetivar ou não.
  const exp = [], limite = soma(hoje, AVISO_EXPERIENCIA_DIAS);
  (d.vinculos || []).forEach(v => [['prorrogar', v.experiencia_fim], ['efetivar', v.prorrogacao_fim]].forEach(([decisao, dia]) => {
    if (dia && dia >= hoje && dia <= limite && !exp.some(x => x.id === v.id && x.prazo === dia)) exp.push({ id: v.id, nome: v.nome, prazo: dia, decisao });
  }));
  porGrupo(exp, hoje).forEach(([g, v]) => {
    const n = v.length, unica = new Set(v.map(x => x.decisao)).size === 1 ? v[0].decisao : null;
    const quem = nomes(v.map(x => (n === 1 ? x.nome : `${x.nome} (${dm(x.prazo)})`)));
    poe({ id: 'rh-experiencia', grupo: g, prazo: v[0].prazo, titulo: plural(n, 'período de experiência terminando', 'períodos de experiência terminando'),
      detalhe: `${quem}. Decidir antes da data se ${unica === 'prorrogar' ? 'o contrato é prorrogado' : unica === 'efetivar' ? (n === 1 ? 'a pessoa é efetivada' : 'cada pessoa é efetivada') : 'prorroga ou efetiva'}.`,
      botao: n === 1 ? 'Abrir ficha' : 'Ver quem', abrir: n === 1 ? { tela: 'ficha', id: v[0].id, aba: 'vinculo' } : { tela: 'pessoas', situacao: 'experiencia' } });
  });

  // Admissão em andamento, até ser concluída
  porGrupo((d.admissoes || []).map(a => ({ ...a, prazo: a.prevista || null })), hoje).forEach(([g, v]) => {
    const n = v.length, etapas = [...new Set(v.map(a => a.etapa))];
    const quem = etapas.length === 1 ? `${nomes(v.map(a => a.nome))}. Etapa atual: ${etapas[0]}.` : `${nomes(v.map(a => `${a.nome} (${a.etapa})`))}.`;
    poe({ id: 'rh-admissao', grupo: g, prazo: v[0].prazo, titulo: plural(n, 'admissão em andamento', 'admissões em andamento'),
      detalhe: quem + (g === 'atraso' ? ` A data prevista ${n === 1 ? 'já passou' : 'da primeira já passou'}.` : ''),
      botao: n === 1 ? 'Abrir admissão' : 'Ver admissões', abrir: n === 1 ? { tela: 'admissao', id: v[0].id } : { tela: 'quadro' } });
  });

  // Férias: noventa dias antes do limite para tirar; passado o limite, a lei manda pagar em dobro
  const ferias = (d.ferias || []).map(p => ({ nome: p.nome, r: resumoPeriodo(p, p.gozos || [], hoje) })).filter(x => ['vencido', 'a_vencer'].includes(x.r.status))
    .map(x => ({ nome: x.nome, prazo: x.r.limite_gozo, saldo: x.r.saldo }));
  porGrupo(ferias, hoje).forEach(([g, v]) => {
    const n = new Set(v.map(x => x.nome)).size;
    poe({ id: 'rh-ferias', grupo: g, prazo: v[0].prazo, titulo: g === 'atraso' ? plural(n, 'pessoa com férias vencidas', 'pessoas com férias vencidas') : plural(n, 'pessoa com férias perto do limite', 'pessoas com férias perto do limite'),
      detalhe: `${nomes(v.map(x => `${x.nome} (${plural(x.saldo, 'dia', 'dias')})`))}. ${g === 'atraso' ? 'Fora do prazo, a lei manda pagar em dobro.' : 'Depois do limite, a lei manda pagar em dobro.'}`,
      botao: 'Ver férias', abrir: { tela: 'ferias' } });
  });

  const dos = d.dossies || [];
  if (dos.length) poe({ id: 'rh-dossie', grupo: 'depois', prazo: null, titulo: plural(dos.length, 'dossiê incompleto', 'dossiês incompletos'),
    detalhe: dos.length === 1 ? `${dos[0].nome}. Falta: ${nomes(dos[0].faltam)}.` : `${nomes(dos.map(x => x.nome))}. Falta documento obrigatório na ficha.`,
    botao: dos.length === 1 ? 'Abrir ficha' : 'Ver quem', abrir: dos.length === 1 ? { tela: 'ficha', id: dos[0].id, aba: 'dossie' } : { tela: 'pessoas', documentos: 'pendente' } });
  return out;
}

const COMPRAS = {
  em_cotacao: { id: 'sup-cotacao', titulo: ['pedido de compra em cotação', 'pedidos de compra em cotação'] },
  em_aprovacao: { id: 'sup-aprovacao', titulo: ['pedido de compra esperando aprovação', 'pedidos de compra esperando aprovação'] },
  aprovada: { id: 'sup-comprar', titulo: ['pedido aprovado, falta comprar', 'pedidos aprovados, falta comprar'] }
};
function linhasDeSuprimentos(d, hoje) {
  const out = [], poe = l => out.push({ area: 'suprimentos', prazo: null, ...l });
  Object.entries(COMPRAS).forEach(([situacao, c]) => {
    const v = (d.compras || []).filter(r => r.situacao === situacao), n = v.length;
    if (!n) return;
    const semCotacao = v.filter(r => !r.orcamentos).length, alta = v.filter(r => r.urgencia === 'alta').length;
    const falta = situacao !== 'em_cotacao' ? '' : semCotacao === n ? ' Esperando as propostas dos fornecedores.' : semCotacao ? ` ${semCotacao} ainda sem proposta de fornecedor.` : ' Com propostas; falta escolher e enviar para aprovação.';
    poe({ id: c.id, grupo: 'depois', titulo: plural(n, ...c.titulo), detalhe: `${nomes(v.map(r => r.titulo))}.${alta ? (n === 1 ? ' Urgência alta.' : ` ${alta} com urgência alta.`) : ''}${falta}`,
      valor: situacao === 'em_cotacao' ? 0 : somaValores(v.map(r => r.valor)), botao: n === 1 ? 'Abrir pedido' : 'Ver pedidos', abrir: n === 1 ? { tela: 'pedido', id: v[0].id } : { tela: 'pedidos' } });
  });
  const baixo = d.abaixo_do_minimo || [];
  if (baixo.length) poe({ id: 'sup-minimo', grupo: 'depois', titulo: plural(baixo.length, 'item abaixo do estoque mínimo', 'itens abaixo do estoque mínimo'), detalhe: `${nomes(baixo)}.`, botao: 'Ver estoque', abrir: { tela: 'estoque' } });
  const t = d.sem_termo;
  if (t && t.n) poe({ id: 'sup-termo', grupo: 'acumulo', titulo: plural(t.n, 'item com a equipe sem termo assinado', 'itens com a equipe sem termo assinado'),
    detalhe: `Com ${plural(t.pessoas, 'pessoa', 'pessoas')}. ${t.n === 1 ? 'Foi enviado' : 'O mais antigo foi enviado'} há ${plural(dif(t.mais_antigo, hoje), 'dia', 'dias')}.`, botao: 'Ver envios', abrir: { tela: 'envios', situacao: 'termo' } });
  return out;
}

// Contrato ativo perto do fim. Passada a data, as parcelas deixam de ser geradas mesmo com renovação automática: continua pendente até renovar ou encerrar.
function linhasDeContratos(d, hoje) {
  const limite = soma(hoje, AVISO_CONTRATO_DIAS), out = [];
  porGrupo((d.contratos || []).filter(c => c.fim && c.fim <= limite).map(c => ({ ...c, prazo: c.fim })), hoje).forEach(([g, v]) => {
    const n = v.length, a = v[0], fim = g === 'atraso';
    out.push({ id: 'contratos', grupo: g, area: 'contratos', prazo: a.prazo, titulo: fim ? plural(n, 'contrato ativo com a data vencida', 'contratos ativos com a data vencida') : plural(n, 'contrato terminando', 'contratos terminando'),
      detalhe: `${nomes(v.map(c => (n === 1 ? c.titulo : `${c.titulo} (${dm(c.prazo)})`)))}. ${fim ? 'Renove a data ou encerre: sem isso, as parcelas param de ser geradas.'
        : n > 1 ? 'Decidir antes da data se renova.' : a.renova ? 'Renovação automática: confira as condições e atualize a data.' : 'Sem renovação automática.'}`,
      botao: n === 1 ? 'Abrir contrato' : 'Ver contratos', abrir: n === 1 ? { tela: 'contratos', busca: a.titulo } : { tela: 'contratos' } });
  });
  return out;
}

const MONTADORES = { viaticos: linhasDeViaticos, viajante: linhasDeQuemViaja, financeiro: linhasDoFinanceiro, pessoas: linhasDePessoas, suprimentos: linhasDeSuprimentos, contratos: linhasDeContratos };

// Recebe { hoje, <bloco>: dados } só com os blocos que a pessoa pode ver e devolve os grupos prontos para a tela, com as contagens do menu.
function montar(dados) {
  const { hoje } = dados, linhas = Object.keys(MONTADORES).flatMap(k => (dados[k] ? MONTADORES[k](dados[k], hoje) : []));
  linhas.sort((a, b) => String(a.prazo || '9').localeCompare(String(b.prazo || '9')) || ORDEM.indexOf(a.id) - ORDEM.indexOf(b.id));
  const ate = soma(hoje, JANELA_DIAS), titulos = { atraso: 'Atrasado', semana: `Até ${nomeDia(ate)}, ${dm(ate)}`, depois: 'Mais à frente', acumulo: 'Para regularizar' };
  const grupos = Object.keys(titulos).map(id => ({ id, titulo: titulos[id],
    linhas: linhas.filter(l => l.grupo === id).map(({ grupo, prazo, valor, ...l }) => ({ ...l, ...(valor ? { valor } : {}), prazo: etiquetaPrazo(prazo, hoje) })) })).filter(g => g.linhas.length);
  const conta = id => (grupos.find(g => g.id === id) || { linhas: [] }).linhas.length;
  return { hoje, atraso: conta('atraso'), semana: conta('semana'), grupos };
}

module.exports = { montar, etiquetaPrazo, quando, ultimoDiaUtilAntes, prazoDaAprovacao, documentosAVencer, destinoDe, periodoDe, JANELA_DIAS, AVISO_DOC_DIAS, AVISO_EXPERIENCIA_DIAS, AVISO_CONTRATO_DIAS, AVISO_VIAGEM_DIAS, ACUMULO_DIAS };
