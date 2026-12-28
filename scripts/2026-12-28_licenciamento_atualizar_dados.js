// Propósito: aplica aos JSON do licenciamento os dados oficiais lidos em 28/12/2026 (substitui/insere por UF e ano; remove a previsão correspondente).
// Entradas: scripts/2026-12-22_licenciamento_dados_{a,b,c}.json. Saídas: os mesmos arquivos atualizados.
// Como executar: node scripts/2026-12-28_licenciamento_atualizar_dados.js
const fs = require('fs');
const arq = x => `scripts/2026-12-22_licenciamento_dados_${x}.json`;
const d = Object.fromEntries(['a', 'b', 'c'].map(x => [x, JSON.parse(fs.readFileSync(arq(x), 'utf8'))]));
const F = '0123456789';
// monta {final: data} a partir de [['12','03-10'], ...]
const p = (ano, grupos) => { const o = {}; for (const [fs_, md] of grupos) for (const f of fs_) o[f] = `${ano}-${md}`; return Object.fromEntries([...F].filter(f => o[f]).map(f => [f, o[f]])); };

function grava(UF, ano, muda) {
  let onde = ['a', 'b'].find(x => d[x].some(e => e.UF === UF && e.ano === ano));
  d.c = d.c.filter(e => !(e.UF === UF && e.ano === ano));
  if (!onde) { onde = 'b'; d.b.push({ UF, ano }); }
  const e = d[onde].find(e => e.UF === UF && e.ano === ano);
  Object.assign(e, muda, { conferido_em: '2026-12-28' });
}

grava('AL', 2026, { prazos: p(2026, [['12', '08-31'], ['34', '09-30'], ['56', '10-31'], ['78', '11-30'], ['90', '12-31']]), fonte: 'https://www.detran.al.gov.br/conteudo/calendario-de-licenciamento/', confianca: 'media', observacao: 'Coluna "Validade do CRLV" da tabela oficial IPVA/Licenciamento 2026 (sem número de portaria); tratada como prazo sem infração por interpretação.' });
grava('BA', 2026, { fonte: 'https://www.sefaz.ba.gov.br/docs/inspetoria-eletronica/ipva/calendario_ipva_2026.pdf', confianca: 'alta', observacao: 'O prazo do licenciamento termina no vencimento da 5ª parcela do IPVA (tabela oficial completa).' });
grava('BA', 2027, { prazos: p(2027, [['1', '07-08'], ['2', '07-09'], ['3', '08-09'], ['4', '08-10'], ['5', '09-08'], ['6', '09-09'], ['7', '10-07'], ['8', '10-08'], ['9', '11-08'], ['0', '11-09']]), fonte: 'https://www.sefaz.ba.gov.br/docs/inspetoria-eletronica/ipva/calendario_ipva_2027.pdf', confianca: 'alta', observacao: 'Vencimento da 5ª parcela do IPVA 2027 (regra em https://www.sefaz.ba.gov.br/noticias/tabela-do-ipva-para-2027-mantem-super-desconto-de-15-para-quem-antecipar-a-quitacao/).' });
grava('CE', 2026, { prazos: p(2026, [['1', '03-10'], ['2', '04-10'], ['3', '05-11'], ['4', '06-10'], ['5', '07-10'], ['6', '08-10'], ['7', '09-10'], ['8', '10-12'], ['9', '11-10'], ['0', '12-10']]), fonte: 'https://www.ce.gov.br/2026/02/23/detran-ce-divulga-calendario-de-licenciamento-2026-para-veiculos-automotores/', confianca: 'alta', observacao: 'Tabela oficial do Detran-CE (imagem na notícia).' });
grava('MG', 2026, { prazos: p(2026, [['123', '08-31'], ['456', '09-30'], ['7890', '10-31']]), fonte: 'https://www.fazenda.mg.gov.br/noticias/2026/2026.10.08_exigencia_CRLV/index.html', confianca: 'media', observacao: 'Último dia antes da exigência do CRLV 2026 na fiscalização (Portaria Detran-MG 0993/2026: 01/09, 01/10 e 01/11). A taxa (TRLAV) venceu em 31/03/2026. Texto integral da portaria não lido.' });
grava('PA', 2026, { fonte: 'https://www.detran.pa.gov.br/conteudo/298/%2Fveiculo%2Fmais-informacoes%2Fcalendario-licenciamento-2026', confianca: 'alta', observacao: 'Tabela oficial do Detran-PA (imagem). O Pará agrupa pelos DOIS últimos dígitos da placa.' });
grava('PI', 2027, { prazos: p(2027, [[F, '03-31']]), fonte: 'https://www.pi.gov.br/governo-do-piaui-divulga-calendario-de-pagamento-do-ipva-2027-com-descontos-de-ate-10-confira/', confianca: 'media', observacao: 'Notícia oficial: taxa de licenciamento 2027 até 31/03 para todos os finais; norma não lida.' });
grava('RN', 2026, { prazos: p(2026, [['12', '03-10'], ['345', '04-10'], ['678', '05-11'], ['90', '06-10']]), fonte: 'https://www.detran.rn.gov.br/postagem/calendario-de-licenciamento/', confianca: 'alta', observacao: 'Tabela oficial do Detran-RN.' });
grava('RN', 2027, { prazos: p(2027, [['12', '03-10'], ['345', '04-12'], ['678', '05-10'], ['90', '06-10']]), fonte: 'https://www.detran.rn.gov.br/materia/detran-rn-divulga-calendario-de-pagamento-do-licenciamento-de-veiculos-para-2027/', confianca: 'media', observacao: 'Portaria 1.023/2026 (DOE 17/12/2026), lida via notícia oficial; DOE não lido.' });
grava('RR', 2026, { fonte: 'https://www.detran.rr.gov.br/wp-content/uploads/2025/12/SEI_22101.011645_2025.39.pdf', confianca: 'alta', observacao: 'Portaria Conjunta 3/SEFAZ/DEPAR/DITRI, 24/12/2025: prazo único.' });
grava('TO', 2026, { fonte: 'https://central.to.gov.br/download/488637', confianca: 'alta', observacao: 'Portaria 26/2026/GABPRES, republicada no DOE-TO 6.994 de 05/02/2026.' });
grava('SE', 2026, { prazos: p(2026, [['12', '04-30'], ['34', '05-29'], ['5', '06-30'], ['6', '07-31'], ['7', '08-31'], ['8', '09-30'], ['9', '10-30'], ['0', '11-30']]), fonte: 'https://www.detran.se.gov.br/portal/?pg=veic_lic_calen', confianca: 'alta', observacao: 'Calendário oficial do Detran-SE (cota única sem desconto).' });
grava('SE', 2027, { prazos: p(2027, [['12', '04-30'], ['34', '05-31'], ['5', '06-30'], ['6', '07-30'], ['7', '08-31'], ['8', '09-30'], ['9', '10-29'], ['0', '11-30']]), fonte: 'https://www.detran.se.gov.br/portal/?pg=veic_lic_calen&anoBase=2027', confianca: 'alta', observacao: 'Calendário oficial do Detran-SE para 2027.' });
grava('ES', 2027, { fonte: 'https://detran.es.gov.br/media/Legislacao/Instrucoes-de-servico-2026/is-n-044.pdf', confianca: 'alta', observacao: 'Instrução de Serviço Detran-ES 44, de 27/11/2026. Fiscalização começa em 01/10/2027.' });
grava('RS', 2027, { prazos: p(2027, [[F, '07-31']]), fonte: 'https://publicacoeslegais.detran.rs.gov.br/portaria-detran-rs-n-612-2026', confianca: 'alta', observacao: 'Portaria DetranRS 612/2026 (DOE 23/12/2026): licenciamento 2026 vale até 31/07/2027.' });

const mg = d.c.find(e => e.UF === 'MG' && e.ano === 2027);
if (mg) mg.observacao = 'NÃO OFICIAL como prazo de licenciamento: repete o vencimento da taxa (TRLAV 2027, 31/03/2027, este oficial); o calendário de exigência do CRLV 2027 não foi publicado. Substituir quando publicado.';

for (const x of ['a', 'b', 'c']) fs.writeFileSync(arq(x), x === 'c' ? JSON.stringify(d[x], null, 1) : '[\n' + d[x].map(e => JSON.stringify(e)).join(',\n') + '\n]\n');
