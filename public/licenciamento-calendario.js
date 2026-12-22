// Prazo limite do licenciamento anual por UF, exercício e final da placa (último dia para licenciar sem infração).
// GERADO por scripts/2026-12-22_licenciamento_gerar_calendario.js — não edite à mão; atualize os JSON e gere de novo.
// Fontes oficiais (Detran/Fazenda de cada estado), conferidas em 22/12/2026. "confianca": alta = fonte oficial lida; media = fonte oficial parcial/resumo;
// baixa = dado incompleto ou não conferido (a tela avisa para conferir). Chaves de "prazos": final da placa ("5") ou, no PA, grupos de DOIS dígitos ("01,11,21,31").
// UFs/anos SEM entrada = calendário não localizado em fonte oficial: a tela pede o prazo ao aprovador. Cobertura: AC: 2026 | BA: 2026 | CE: 2026 | DF: 2026, 2027 | ES: 2026, 2027 | GO: 2026, 2027 | MG: 2026, 2027 | MS: 2026, 2027 | MT: 2026, 2027 | PA: 2026 | PB: 2026, 2027 | PI: 2026, 2027 | PR: 2026, 2027 | RJ: 2026 | RN: 2026, 2027 | RO: 2026, 2027 | RR: 2026, 2027 | RS: 2026, 2027 | SC: 2026, 2027 | SE: 2026, 2027 | SP: 2026, 2027 | TO: 2026, 2027
window.LICENCIAMENTO_CALENDARIO = {
 "AC": {
  "2026": {
   "prazos": {
    "0": "2026-10-30",
    "9": "2026-09-30"
   },
   "fonte": "https://agencia.ac.gov.br/detran-divulga-calendario-de-licenciamento-anual-de-veiculos-para-2026/",
   "confianca": "media",
   "observacao": "Portaria Detran/AC 1.196/2025. Só finais 9 e 0 (a Portaria 230/2026 ampliou em até 60 dias os finais 1-8; as novas datas estão em imagem e não foram lidas).",
   "conferido_em": "2026-12-22"
  }
 },
 "BA": {
  "2026": {
   "prazos": {
    "0": "2026-11-30",
    "1": "2026-07-30",
    "2": "2026-07-31",
    "3": "2026-08-28",
    "4": "2026-08-31",
    "5": "2026-09-29",
    "6": "2026-09-30",
    "7": "2026-10-29",
    "8": "2026-10-30",
    "9": "2026-11-27"
   },
   "fonte": "https://www.sefaz.ba.gov.br/noticias/ipva-2026-ultimo-mes-do-calendario-tem-vencimentos-para-placas-de-finais-9-e-0/",
   "confianca": "media",
   "observacao": "O prazo do licenciamento termina no vencimento da 5ª parcela do IPVA. Finais 1 e 2 vieram de resumo de notícia oficial.",
   "conferido_em": "2026-12-22"
  }
 },
 "CE": {
  "2026": {
   "prazos": {
    "2": "2026-04-10",
    "3": "2026-05-11"
   },
   "fonte": "https://www.ce.gov.br/2026/04/09/licenciamento-de-veiculos-com-placa-final-2-vence-nesta-sexta-feira-10/",
   "confianca": "media",
   "observacao": "Só os finais 2 e 3 foram confirmados em avisos oficiais; o calendário completo do Detran-CE está em imagem.",
   "conferido_em": "2026-12-22"
  }
 },
 "DF": {
  "2026": {
   "prazos": {
    "0": "2026-12-31",
    "1": "2026-09-30",
    "2": "2026-09-30",
    "3": "2026-10-31",
    "4": "2026-10-31",
    "5": "2026-10-31",
    "6": "2026-11-30",
    "7": "2026-11-30",
    "8": "2026-11-30",
    "9": "2026-12-31"
   },
   "fonte": "https://www.detran.df.gov.br/w/crlv-e-2026-ja-e-obrigatorio-para-veiculos-com-placas-terminadas-de-1-a-5",
   "confianca": "alta",
   "observacao": "Instrução Detran-DF 291/2026. A exigência do CRLV-e 2026 começa no dia 1º do mês seguinte.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-12-31",
    "1": "2027-09-30",
    "2": "2027-09-30",
    "3": "2027-10-31",
    "4": "2027-10-31",
    "5": "2027-10-31",
    "6": "2027-11-30",
    "7": "2027-11-30",
    "8": "2027-11-30",
    "9": "2027-12-31"
   },
   "fonte": "Previsão pelo padrão de 2026 (https://www.detran.df.gov.br/w/crlv-e-2026-ja-e-obrigatorio-para-veiculos-com-placas-terminadas-de-1-a-5)",
   "confianca": "previsao",
   "observacao": "NÃO OFICIAL: calendário 2027 ainda não publicado em 22/12/2026; repete o padrão de 2026 (último dia/dia útil do mês ou mesma data). Substituir quando publicado.",
   "conferido_em": "2026-12-22"
  }
 },
 "ES": {
  "2026": {
   "prazos": {
    "0": "2026-09-15",
    "1": "2026-09-09",
    "2": "2026-09-09",
    "3": "2026-09-10",
    "4": "2026-09-10",
    "5": "2026-09-11",
    "6": "2026-09-11",
    "7": "2026-09-14",
    "8": "2026-09-14",
    "9": "2026-09-15"
   },
   "fonte": "https://detran.es.gov.br/Media/detran/Calendarios%20de%20pagamento/2026/Calend%C3%A1rio%20de%20Licenciamento%202026.pdf",
   "confianca": "alta",
   "observacao": "Instrução de Serviço Detran-ES 43/2025. Fiscalização começa em 01/10/2026.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-09-14",
    "1": "2027-09-06",
    "2": "2027-09-06",
    "3": "2027-09-09",
    "4": "2027-09-09",
    "5": "2027-09-10",
    "6": "2027-09-10",
    "7": "2027-09-13",
    "8": "2027-09-13",
    "9": "2027-09-14"
   },
   "fonte": "https://detran.es.gov.br/confira-o-calendario-de-vencimento-do-licenciamento-de-2027",
   "confianca": "media",
   "observacao": "Instrução de Serviço 44. Datas lidas de resumo da página oficial; PDF não lido. Fiscalização começa em 01/10/2027.",
   "conferido_em": "2026-12-22"
  }
 },
 "GO": {
  "2026": {
   "prazos": {
    "0": "2026-10-15",
    "1": "2026-09-15",
    "2": "2026-09-15",
    "3": "2026-10-15",
    "4": "2026-10-15",
    "5": "2026-10-15",
    "6": "2026-10-15",
    "7": "2026-10-15",
    "8": "2026-10-15",
    "9": "2026-10-15"
   },
   "fonte": "https://agencia.go.gov.br",
   "confianca": "media",
   "observacao": "Segue o IPVA sem desconto. Veio de notícias oficiais; a tabela do Detran-GO não foi lida.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-10-15",
    "1": "2027-09-15",
    "2": "2027-09-15",
    "3": "2027-10-15",
    "4": "2027-10-15",
    "5": "2027-10-15",
    "6": "2027-10-15",
    "7": "2027-10-15",
    "8": "2027-10-15",
    "9": "2027-10-15"
   },
   "fonte": "https://agencia.go.gov.br/calendario-pagamento-ipva-2027-goias/",
   "confianca": "alta",
   "observacao": "Página oficial: prazo da taxa de licenciamento 2027 = IPVA sem desconto.",
   "conferido_em": "2026-12-22"
  }
 },
 "MT": {
  "2026": {
   "prazos": {
    "0": "2026-10-31",
    "1": "2026-03-31",
    "2": "2026-03-31",
    "3": "2026-03-31",
    "4": "2026-04-30",
    "5": "2026-05-31",
    "6": "2026-06-30",
    "7": "2026-07-31",
    "8": "2026-08-31",
    "9": "2026-09-30"
   },
   "fonte": "https://www.detran.mt.gov.br/en/w/detran-mt-divulga-calend%C3%A1rio-de-pagamento-do-licenciamento-2026",
   "confianca": "alta",
   "observacao": "Portaria 751/2025-GP-DETRAN-MT. O dia do final 8 (31/08) foi inferido (último dia do mês).",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-05-31",
    "1": "2027-03-31",
    "2": "2027-03-31",
    "3": "2027-03-31",
    "4": "2027-03-31",
    "5": "2027-04-30",
    "6": "2027-04-30",
    "7": "2027-04-30",
    "8": "2027-05-31",
    "9": "2027-05-31"
   },
   "fonte": "https://www.detran.mt.gov.br/w/detran-mt-divulga-calend%C3%A1rio-de-pagamento-do-licenciamento-2027",
   "confianca": "alta",
   "observacao": "DOE de 10/12/2026; coincide com o calendário do IPVA.",
   "conferido_em": "2026-12-22"
  }
 },
 "MS": {
  "2026": {
   "prazos": {
    "0": "2026-10-30",
    "1": "2026-07-29",
    "2": "2026-07-29",
    "3": "2026-07-29",
    "4": "2026-07-31",
    "5": "2026-07-31",
    "6": "2026-07-31",
    "7": "2026-08-31",
    "8": "2026-08-31",
    "9": "2026-09-30"
   },
   "fonte": "https://www.detran.ms.gov.br/calendario-de-licenciamento-2026-e-divulgado-pelo-detran-ms/",
   "confianca": "media",
   "observacao": "Portaria 199/2025 alterada pelas 209, 212 e 215/2026 (prorrogações). A 215 pode ter levado os finais 7-8 a 18/09/2026; não confirmado.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-10-29",
    "1": "2027-06-30",
    "2": "2027-06-30",
    "3": "2027-07-30",
    "4": "2027-07-30",
    "5": "2027-08-31",
    "6": "2027-08-31",
    "7": "2027-09-30",
    "8": "2027-09-30",
    "9": "2027-10-29"
   },
   "fonte": "https://www.detran.ms.gov.br/informativo/calendario-de-licenciamento/",
   "confianca": "alta",
   "observacao": "Portaria Detran-MS 221, de 21/12/2026.",
   "conferido_em": "2026-12-22"
  }
 },
 "MG": {
  "2026": {
   "prazos": {
    "0": "2026-03-31",
    "1": "2026-03-31",
    "2": "2026-03-31",
    "3": "2026-03-31",
    "4": "2026-03-31",
    "5": "2026-03-31",
    "6": "2026-03-31",
    "7": "2026-03-31",
    "8": "2026-03-31",
    "9": "2026-03-31"
   },
   "fonte": "https://www.fazenda.mg.gov.br/noticias/2026/2026.03.30_TRLAV/",
   "confianca": "media",
   "observacao": "Prazo único de pagamento da taxa. A Portaria Detran-MG 0993/2026 exige o CRLV 2026 na fiscalização só a partir de 01/09 (finais 1-3), 01/10 (4-6) e 01/11 (7-0).",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-03-31",
    "1": "2027-03-31",
    "2": "2027-03-31",
    "3": "2027-03-31",
    "4": "2027-03-31",
    "5": "2027-03-31",
    "6": "2027-03-31",
    "7": "2027-03-31",
    "8": "2027-03-31",
    "9": "2027-03-31"
   },
   "fonte": "Previsão pelo padrão de 2026 (https://www.fazenda.mg.gov.br/noticias/2026/2026.03.30_TRLAV/)",
   "confianca": "previsao",
   "observacao": "NÃO OFICIAL: calendário 2027 ainda não publicado em 22/12/2026; repete o padrão de 2026 (último dia/dia útil do mês ou mesma data). Substituir quando publicado.",
   "conferido_em": "2026-12-22"
  }
 },
 "PA": {
  "2026": {
   "prazos": {
    "01,11,21,31": "2026-03-06",
    "41,51,61": "2026-03-13",
    "71,81,91": "2026-03-20",
    "02,12,22,32": "2026-03-27",
    "42,52,62": "2026-04-10",
    "72,82,92": "2026-04-17",
    "03,13,23,33": "2026-04-24",
    "43,53,63": "2026-05-08",
    "73,83,93": "2026-05-15",
    "04,14,24,34": "2026-05-22",
    "44,54,64": "2026-05-29",
    "74,84,94": "2026-06-12",
    "05,15,25,35": "2026-06-19",
    "45,55,65": "2026-06-26",
    "75,85,95": "2026-07-03",
    "06,16,26,36": "2026-07-10",
    "46,56,66": "2026-07-17",
    "76,86,96": "2026-08-07",
    "07,17,27,37": "2026-08-14",
    "47,57,67": "2026-08-21",
    "77,87,97": "2026-08-28",
    "08,18,28,38": "2026-09-04",
    "48,58,68": "2026-09-11",
    "78,88,98": "2026-09-18",
    "09,19,29,39": "2026-09-25",
    "49,59,69": "2026-10-02",
    "79,89,99": "2026-10-16",
    "00,10,20,30": "2026-10-23",
    "40,50,60": "2026-11-06",
    "70,80,90": "2026-11-13"
   },
   "fonte": "https://autopapo.com.br/noticia/detran-pa-calendario-licenciamento-2026-crlv/ (fonte secundária; site do Detran-PA fora do ar)",
   "confianca": "baixa",
   "observacao": "O Pará agrupa pelos DOIS últimos dígitos da placa. Tabela não conferida no site oficial; extremos conferidos em outras fontes.",
   "conferido_em": "2026-12-22"
  }
 },
 "PB": {
  "2026": {
   "prazos": {
    "0": "2026-12-30",
    "1": "2026-03-31",
    "2": "2026-04-30",
    "3": "2026-05-29",
    "4": "2026-06-30",
    "5": "2026-07-31",
    "6": "2026-08-31",
    "7": "2026-09-30",
    "8": "2026-10-30",
    "9": "2026-11-30"
   },
   "fonte": "https://detran.pb.gov.br/noticias/detran-pb-divulga-calendario-do-licenciamento-de-veiculos-para-2026/",
   "confianca": "alta",
   "observacao": "Portaria 590/2025/DS. Segue a 3ª parcela do IPVA.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-12-30",
    "1": "2027-03-31",
    "2": "2027-04-30",
    "3": "2027-05-31",
    "4": "2027-06-30",
    "5": "2027-07-30",
    "6": "2027-08-31",
    "7": "2027-09-30",
    "8": "2027-10-29",
    "9": "2027-11-30"
   },
   "fonte": "https://detran.pb.gov.br/noticias/detran-pb-divulga-calend%C3%A1rio-do-licenciamento-de-ve%C3%ADculos-para-2027/",
   "confianca": "alta",
   "observacao": "Portaria 926/2026/DS. Segue a 3ª parcela do IPVA.",
   "conferido_em": "2026-12-22"
  }
 },
 "PR": {
  "2026": {
   "prazos": {
    "0": "2026-11-27",
    "1": "2026-08-14",
    "2": "2026-08-28",
    "3": "2026-09-09",
    "4": "2026-09-18",
    "5": "2026-09-28",
    "6": "2026-10-09",
    "7": "2026-10-20",
    "8": "2026-10-30",
    "9": "2026-11-13"
   },
   "fonte": "https://www.parana.pr.gov.br/aen/Noticia/Prazo-para-pagamento-do-Licenciamento-exercicio-de-2026-comeca-nesta-sexta-feira",
   "confianca": "alta",
   "observacao": "Guia só sai com IPVA e multas quitados.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-11-26",
    "1": "2027-08-13",
    "2": "2027-08-27",
    "3": "2027-09-09",
    "4": "2027-09-17",
    "5": "2027-09-28",
    "6": "2027-10-08",
    "7": "2027-10-20",
    "8": "2027-10-29",
    "9": "2027-11-12"
   },
   "fonte": "https://www.detran.pr.gov.br/Noticia/Detran-PR-divulga-calendario-de-licenciamento-de-veiculos-de-2027",
   "confianca": "alta",
   "observacao": "Divulgado pelo Detran-PR em 07/12/2026.",
   "conferido_em": "2026-12-22"
  }
 },
 "PI": {
  "2026": {
   "prazos": {
    "0": "2026-03-31",
    "1": "2026-03-31",
    "2": "2026-03-31",
    "3": "2026-03-31",
    "4": "2026-03-31",
    "5": "2026-03-31",
    "6": "2026-03-31",
    "7": "2026-03-31",
    "8": "2026-03-31",
    "9": "2026-03-31"
   },
   "fonte": "https://www.pi.gov.br/prazo-final-para-pagamento-do-ipva-e-licenciamento-2026-encerra-nesta-terca-31-no-piaui/",
   "confianca": "alta",
   "observacao": "Prazo único.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-03-31",
    "1": "2027-03-31",
    "2": "2027-03-31",
    "3": "2027-03-31",
    "4": "2027-03-31",
    "5": "2027-03-31",
    "6": "2027-03-31",
    "7": "2027-03-31",
    "8": "2027-03-31",
    "9": "2027-03-31"
   },
   "fonte": "Previsão pelo padrão de 2026 (https://www.pi.gov.br/prazo-final-para-pagamento-do-ipva-e-licenciamento-2026-encerra-nesta-terca-31-no-piaui/)",
   "confianca": "previsao",
   "observacao": "NÃO OFICIAL: calendário 2027 ainda não publicado em 22/12/2026; repete o padrão de 2026 (último dia/dia útil do mês ou mesma data). Substituir quando publicado.",
   "conferido_em": "2026-12-22"
  }
 },
 "RJ": {
  "2026": {
   "prazos": {
    "0": "2026-07-31",
    "1": "2026-07-31",
    "2": "2026-07-31",
    "3": "2026-08-31",
    "4": "2026-08-31",
    "5": "2026-08-31",
    "6": "2026-09-30",
    "7": "2026-09-30",
    "8": "2026-09-30",
    "9": "2026-09-30"
   },
   "fonte": "https://www.detran.rj.gov.br/veiculo/calendarios/licenciamento.html",
   "confianca": "alta",
   "observacao": "Datas prorrogadas (a Portaria 6982/2025 previa 31/05, 30/06 e 31/07).",
   "conferido_em": "2026-12-22"
  }
 },
 "RN": {
  "2026": {
   "prazos": {
    "0": "2026-06-10",
    "1": "2026-03-10",
    "2": "2026-03-10",
    "9": "2026-06-10"
   },
   "fonte": "https://www.detran.rn.gov.br/materia/mais-de-335-mil-veiculos-do-rn-devem-quitar-licenciamento-ate-terca-feira-10/",
   "confianca": "baixa",
   "observacao": "Só os finais 1-2 e 9-0 foram confirmados.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-06-10",
    "1": "2027-03-10",
    "2": "2027-03-10",
    "3": "2027-04-12",
    "4": "2027-04-12",
    "5": "2027-04-12",
    "6": "2027-05-10",
    "7": "2027-05-10",
    "8": "2027-05-10",
    "9": "2027-06-10"
   },
   "fonte": "Portaria 1.023/2026-GADIR (DOE 17/12/2026), vista via portal de notícias",
   "confianca": "media",
   "observacao": "A taxa vence nessas datas; o CRLV 2026 segue válido até set-dez/2027 segundo o Detran-RN.",
   "conferido_em": "2026-12-22"
  }
 },
 "RS": {
  "2026": {
   "prazos": {
    "0": "2026-07-31",
    "1": "2026-07-31",
    "2": "2026-07-31",
    "3": "2026-07-31",
    "4": "2026-07-31",
    "5": "2026-07-31",
    "6": "2026-07-31",
    "7": "2026-07-31",
    "8": "2026-07-31",
    "9": "2026-07-31"
   },
   "fonte": "https://publicacoeslegais.detran.rs.gov.br/portaria-detran-rs-n-555-2025",
   "confianca": "alta",
   "observacao": "Portaria 555/2025: data única; débitos quitados 5 dias úteis antes.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-07-30",
    "1": "2027-07-30",
    "2": "2027-07-30",
    "3": "2027-07-30",
    "4": "2027-07-30",
    "5": "2027-07-30",
    "6": "2027-07-30",
    "7": "2027-07-30",
    "8": "2027-07-30",
    "9": "2027-07-30"
   },
   "fonte": "https://www.detran.rs.gov.br/veiculos/servicos/986",
   "confianca": "media",
   "observacao": "Página de serviços do Detran-RS; portaria de 2027 não localizada.",
   "conferido_em": "2026-12-22"
  }
 },
 "RO": {
  "2026": {
   "prazos": {
    "0": "2026-10-30",
    "1": "2026-03-31",
    "2": "2026-03-31",
    "3": "2026-03-31",
    "4": "2026-04-30",
    "5": "2026-05-29",
    "6": "2026-06-30",
    "7": "2026-07-31",
    "8": "2026-08-31",
    "9": "2026-09-30"
   },
   "fonte": "https://rondonia.ro.gov.br/calendario-de-licenciamento-anual-de-veiculos-para-2026-e-divulgado-pelo-detran-ro/",
   "confianca": "alta",
   "observacao": "Confere com ipva.sefin.ro.gov.br.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-10-29",
    "1": "2027-03-31",
    "2": "2027-03-31",
    "3": "2027-03-31",
    "4": "2027-04-30",
    "5": "2027-05-31",
    "6": "2027-06-30",
    "7": "2027-07-31",
    "8": "2027-08-31",
    "9": "2027-09-30"
   },
   "fonte": "Previsão pelo padrão de 2026 (https://rondonia.ro.gov.br/calendario-de-licenciamento-anual-de-veiculos-para-2026-e-divulgado-pelo-detran-ro/)",
   "confianca": "previsao",
   "observacao": "NÃO OFICIAL: calendário 2027 ainda não publicado em 22/12/2026; repete o padrão de 2026 (último dia/dia útil do mês ou mesma data). Substituir quando publicado.",
   "conferido_em": "2026-12-22"
  }
 },
 "RR": {
  "2026": {
   "prazos": {
    "0": "2026-03-31",
    "1": "2026-03-31",
    "2": "2026-03-31",
    "3": "2026-03-31",
    "4": "2026-03-31",
    "5": "2026-03-31",
    "6": "2026-03-31",
    "7": "2026-03-31",
    "8": "2026-03-31",
    "9": "2026-03-31"
   },
   "fonte": "Portaria Conjunta 3/SEFAZ/DEPAR/DITRI, 24/12/2025 (lida via notícia)",
   "confianca": "media",
   "observacao": "Prazo único; em 2025 houve prorrogação para não isentos de IPVA, não verificada em 2026.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-03-31",
    "1": "2027-03-31",
    "2": "2027-03-31",
    "3": "2027-03-31",
    "4": "2027-03-31",
    "5": "2027-03-31",
    "6": "2027-03-31",
    "7": "2027-03-31",
    "8": "2027-03-31",
    "9": "2027-03-31"
   },
   "fonte": "Previsão pelo padrão de 2026 (Portaria Conjunta 3/SEFAZ/DEPAR/DITRI, 24/12/2025 (lida via notícia))",
   "confianca": "previsao",
   "observacao": "NÃO OFICIAL: calendário 2027 ainda não publicado em 22/12/2026; repete o padrão de 2026 (último dia/dia útil do mês ou mesma data). Substituir quando publicado.",
   "conferido_em": "2026-12-22"
  }
 },
 "SC": {
  "2026": {
   "prazos": {
    "0": "2026-12-30",
    "1": "2026-03-31",
    "2": "2026-04-30",
    "3": "2026-05-31",
    "4": "2026-06-30",
    "5": "2026-07-31",
    "6": "2026-08-31",
    "7": "2026-09-30",
    "8": "2026-10-31",
    "9": "2026-11-30"
   },
   "fonte": "https://www.sef.sc.gov.br/noticias/secretaria-de-estado-da-fazenda-divulga-calendario-do-ipva-para-2026",
   "confianca": "alta",
   "observacao": "Coluna 'Licenciamento' do calendário da SEF-SC.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-12-30",
    "1": "2027-03-31",
    "2": "2027-04-30",
    "3": "2027-05-31",
    "4": "2027-06-30",
    "5": "2027-07-31",
    "6": "2027-08-31",
    "7": "2027-09-30",
    "8": "2027-10-31",
    "9": "2027-11-30"
   },
   "fonte": "Previsão pelo padrão de 2026 (https://www.sef.sc.gov.br/noticias/secretaria-de-estado-da-fazenda-divulga-calendario-do-ipva-para-2026)",
   "confianca": "previsao",
   "observacao": "NÃO OFICIAL: calendário 2027 ainda não publicado em 22/12/2026; repete o padrão de 2026 (último dia/dia útil do mês ou mesma data). Substituir quando publicado.",
   "conferido_em": "2026-12-22"
  }
 },
 "SP": {
  "2026": {
   "prazos": {
    "0": "2026-12-31",
    "1": "2026-07-31",
    "2": "2026-07-31",
    "3": "2026-08-31",
    "4": "2026-08-31",
    "5": "2026-09-30",
    "6": "2026-09-30",
    "7": "2026-10-31",
    "8": "2026-10-31",
    "9": "2026-11-30"
   },
   "fonte": "https://www.agenciasp.sp.gov.br/licenciamento-veja-prazos-evite-multas/",
   "confianca": "alta",
   "observacao": "Automóveis. Caminhões têm calendário próprio (1-2 set, 3-5 out, 6-8 nov, 9-0 dez).",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-12-31",
    "1": "2027-07-31",
    "2": "2027-07-31",
    "3": "2027-08-31",
    "4": "2027-08-31",
    "5": "2027-09-30",
    "6": "2027-09-30",
    "7": "2027-10-31",
    "8": "2027-10-31",
    "9": "2027-11-30"
   },
   "fonte": "Previsão pelo padrão de 2026 (último dia do mês do final da placa), fonte do padrão: https://www.agenciasp.sp.gov.br/licenciamento-veja-prazos-evite-multas/",
   "confianca": "previsao",
   "observacao": "NÃO OFICIAL: calendário 2027 de SP não publicado em 22/12/2026. Substituir quando o Detran-SP/Governo publicar.",
   "conferido_em": "2026-12-22"
  }
 },
 "SE": {
  "2026": {
   "prazos": {
    "0": "2026-11-30",
    "1": "2026-04-30",
    "2": "2026-04-30",
    "3": "2026-05-29",
    "4": "2026-05-29",
    "5": "2026-06-30",
    "6": "2026-07-31",
    "7": "2026-08-31",
    "8": "2026-09-30",
    "9": "2026-10-30"
   },
   "fonte": "https://sergipe.se.gov.br/noticias/desenvolvimento/secretaria_de_estado_da_fazenda_divulga_calendario_do_ipva_para_2026",
   "confianca": "media",
   "observacao": "Último dia útil do mês do final da placa. Finais 5, 6 e 9 não confirmados em página oficial aberta.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-11-30",
    "1": "2027-04-30",
    "2": "2027-04-30",
    "3": "2027-05-31",
    "4": "2027-05-31",
    "5": "2027-06-30",
    "6": "2027-07-31",
    "7": "2027-08-31",
    "8": "2027-09-30",
    "9": "2027-10-29"
   },
   "fonte": "Previsão pelo padrão de 2026 (https://sergipe.se.gov.br/noticias/desenvolvimento/secretaria_de_estado_da_fazenda_divulga_calendario_do_ipva_para_2026)",
   "confianca": "previsao",
   "observacao": "NÃO OFICIAL: calendário 2027 ainda não publicado em 22/12/2026; repete o padrão de 2026 (último dia/dia útil do mês ou mesma data). Substituir quando publicado.",
   "conferido_em": "2026-12-22"
  }
 },
 "TO": {
  "2026": {
   "prazos": {
    "0": "2026-10-30",
    "1": "2026-09-30",
    "2": "2026-09-30",
    "3": "2026-10-30",
    "4": "2026-10-30",
    "5": "2026-10-30",
    "6": "2026-10-30",
    "7": "2026-10-30",
    "8": "2026-10-30",
    "9": "2026-10-30"
   },
   "fonte": "http://www.to.gov.br/detran/taxa-de-licenciamento-anual/6viww23056eo",
   "confianca": "media",
   "observacao": "Não verificado se houve prorrogação em 2026.",
   "conferido_em": "2026-12-22"
  },
  "2027": {
   "prazos": {
    "0": "2027-10-29",
    "1": "2027-09-30",
    "2": "2027-09-30",
    "3": "2027-10-29",
    "4": "2027-10-29",
    "5": "2027-10-29",
    "6": "2027-10-29",
    "7": "2027-10-29",
    "8": "2027-10-29",
    "9": "2027-10-29"
   },
   "fonte": "Previsão pelo padrão de 2026 (http://www.to.gov.br/detran/taxa-de-licenciamento-anual/6viww23056eo)",
   "confianca": "previsao",
   "observacao": "NÃO OFICIAL: calendário 2027 ainda não publicado em 22/12/2026; repete o padrão de 2026 (último dia/dia útil do mês ou mesma data). Substituir quando publicado.",
   "conferido_em": "2026-12-22"
  }
 }
};
