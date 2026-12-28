// Prazo limite do licenciamento anual por UF, exercício e final da placa (último dia para licenciar sem infração).
// GERADO por scripts/2026-12-22_licenciamento_gerar_calendario.js — não edite à mão; atualize os JSON e gere de novo.
// Fontes oficiais (Detran/Fazenda de cada estado), conferidas entre 22 e 28/12/2026 (ver conferido_em). "confianca": alta = fonte oficial lida; media = fonte oficial parcial/resumo;
// baixa = dado incompleto ou não conferido (a tela avisa para conferir). Chaves de "prazos": final da placa ("5") ou, no PA, grupos de DOIS dígitos ("01,11,21,31").
// UFs/anos SEM entrada = calendário não localizado em fonte oficial: a tela pede o prazo ao aprovador. Cobertura: AC: 2026 | AL: 2026 | BA: 2026, 2027 | CE: 2026 | DF: 2026, 2027 | ES: 2026, 2027 | GO: 2026, 2027 | MG: 2026, 2027 | MS: 2026, 2027 | MT: 2026, 2027 | PA: 2026 | PB: 2026, 2027 | PI: 2026, 2027 | PR: 2026, 2027 | RJ: 2026 | RN: 2026, 2027 | RO: 2026, 2027 | RR: 2026, 2027 | RS: 2026, 2027 | SC: 2026, 2027 | SE: 2026, 2027 | SP: 2026, 2027 | TO: 2026, 2027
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
   "fonte": "https://www.sefaz.ba.gov.br/docs/inspetoria-eletronica/ipva/calendario_ipva_2026.pdf",
   "confianca": "alta",
   "observacao": "O prazo do licenciamento termina no vencimento da 5ª parcela do IPVA (tabela oficial completa).",
   "conferido_em": "2026-12-28"
  },
  "2027": {
   "prazos": {
    "0": "2027-11-09",
    "1": "2027-07-08",
    "2": "2027-07-09",
    "3": "2027-08-09",
    "4": "2027-08-10",
    "5": "2027-09-08",
    "6": "2027-09-09",
    "7": "2027-10-07",
    "8": "2027-10-08",
    "9": "2027-11-08"
   },
   "fonte": "https://www.sefaz.ba.gov.br/docs/inspetoria-eletronica/ipva/calendario_ipva_2027.pdf",
   "confianca": "alta",
   "observacao": "Vencimento da 5ª parcela do IPVA 2027 (regra em https://www.sefaz.ba.gov.br/noticias/tabela-do-ipva-para-2027-mantem-super-desconto-de-15-para-quem-antecipar-a-quitacao/).",
   "conferido_em": "2026-12-28"
  }
 },
 "CE": {
  "2026": {
   "prazos": {
    "0": "2026-12-10",
    "1": "2026-03-10",
    "2": "2026-04-10",
    "3": "2026-05-11",
    "4": "2026-06-10",
    "5": "2026-07-10",
    "6": "2026-08-10",
    "7": "2026-09-10",
    "8": "2026-10-12",
    "9": "2026-11-10"
   },
   "fonte": "https://www.ce.gov.br/2026/02/23/detran-ce-divulga-calendario-de-licenciamento-2026-para-veiculos-automotores/",
   "confianca": "alta",
   "observacao": "Tabela oficial do Detran-CE (imagem na notícia).",
   "conferido_em": "2026-12-28"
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
   "fonte": "https://detran.es.gov.br/media/Legislacao/Instrucoes-de-servico-2026/is-n-044.pdf",
   "confianca": "alta",
   "observacao": "Instrução de Serviço Detran-ES 44, de 27/11/2026. Fiscalização começa em 01/10/2027.",
   "conferido_em": "2026-12-28"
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
    "0": "2026-10-31",
    "1": "2026-08-31",
    "2": "2026-08-31",
    "3": "2026-08-31",
    "4": "2026-09-30",
    "5": "2026-09-30",
    "6": "2026-09-30",
    "7": "2026-10-31",
    "8": "2026-10-31",
    "9": "2026-10-31"
   },
   "fonte": "https://www.fazenda.mg.gov.br/noticias/2026/2026.10.08_exigencia_CRLV/index.html",
   "confianca": "media",
   "observacao": "Último dia antes da exigência do CRLV 2026 na fiscalização (Portaria Detran-MG 0993/2026: 01/09, 01/10 e 01/11). A taxa (TRLAV) venceu em 31/03/2026. Texto integral da portaria não lido.",
   "conferido_em": "2026-12-28"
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
   "observacao": "NÃO OFICIAL como prazo de licenciamento: repete o vencimento da taxa (TRLAV 2027, 31/03/2027, este oficial); o calendário de exigência do CRLV 2027 não foi publicado. Substituir quando publicado.",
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
   "fonte": "https://www.detran.pa.gov.br/conteudo/298/%2Fveiculo%2Fmais-informacoes%2Fcalendario-licenciamento-2026",
   "confianca": "alta",
   "observacao": "Tabela oficial do Detran-PA (imagem). O Pará agrupa pelos DOIS últimos dígitos da placa.",
   "conferido_em": "2026-12-28"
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
   "fonte": "https://www.pi.gov.br/governo-do-piaui-divulga-calendario-de-pagamento-do-ipva-2027-com-descontos-de-ate-10-confira/",
   "confianca": "media",
   "observacao": "Notícia oficial: taxa de licenciamento 2027 até 31/03 para todos os finais; norma não lida.",
   "conferido_em": "2026-12-28"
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
    "3": "2026-04-10",
    "4": "2026-04-10",
    "5": "2026-04-10",
    "6": "2026-05-11",
    "7": "2026-05-11",
    "8": "2026-05-11",
    "9": "2026-06-10"
   },
   "fonte": "https://www.detran.rn.gov.br/postagem/calendario-de-licenciamento/",
   "confianca": "alta",
   "observacao": "Tabela oficial do Detran-RN.",
   "conferido_em": "2026-12-28"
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
   "fonte": "https://www.detran.rn.gov.br/materia/detran-rn-divulga-calendario-de-pagamento-do-licenciamento-de-veiculos-para-2027/",
   "confianca": "media",
   "observacao": "Portaria 1.023/2026 (DOE 17/12/2026), lida via notícia oficial; DOE não lido.",
   "conferido_em": "2026-12-28"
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
    "0": "2027-07-31",
    "1": "2027-07-31",
    "2": "2027-07-31",
    "3": "2027-07-31",
    "4": "2027-07-31",
    "5": "2027-07-31",
    "6": "2027-07-31",
    "7": "2027-07-31",
    "8": "2027-07-31",
    "9": "2027-07-31"
   },
   "fonte": "https://publicacoeslegais.detran.rs.gov.br/portaria-detran-rs-n-612-2026",
   "confianca": "alta",
   "observacao": "Portaria DetranRS 612/2026 (DOE 23/12/2026): licenciamento 2026 vale até 31/07/2027.",
   "conferido_em": "2026-12-28"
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
   "fonte": "https://www.detran.rr.gov.br/wp-content/uploads/2025/12/SEI_22101.011645_2025.39.pdf",
   "confianca": "alta",
   "observacao": "Portaria Conjunta 3/SEFAZ/DEPAR/DITRI, 24/12/2025: prazo único.",
   "conferido_em": "2026-12-28"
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
   "fonte": "https://www.detran.se.gov.br/portal/?pg=veic_lic_calen",
   "confianca": "alta",
   "observacao": "Calendário oficial do Detran-SE (cota única sem desconto).",
   "conferido_em": "2026-12-28"
  },
  "2027": {
   "prazos": {
    "0": "2027-11-30",
    "1": "2027-04-30",
    "2": "2027-04-30",
    "3": "2027-05-31",
    "4": "2027-05-31",
    "5": "2027-06-30",
    "6": "2027-07-30",
    "7": "2027-08-31",
    "8": "2027-09-30",
    "9": "2027-10-29"
   },
   "fonte": "https://www.detran.se.gov.br/portal/?pg=veic_lic_calen&anoBase=2027",
   "confianca": "alta",
   "observacao": "Calendário oficial do Detran-SE para 2027.",
   "conferido_em": "2026-12-28"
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
   "fonte": "https://central.to.gov.br/download/488637",
   "confianca": "alta",
   "observacao": "Portaria 26/2026/GABPRES, republicada no DOE-TO 6.994 de 05/02/2026.",
   "conferido_em": "2026-12-28"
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
 },
 "AL": {
  "2026": {
   "prazos": {
    "0": "2026-12-31",
    "1": "2026-08-31",
    "2": "2026-08-31",
    "3": "2026-09-30",
    "4": "2026-09-30",
    "5": "2026-10-31",
    "6": "2026-10-31",
    "7": "2026-11-30",
    "8": "2026-11-30",
    "9": "2026-12-31"
   },
   "fonte": "https://www.detran.al.gov.br/conteudo/calendario-de-licenciamento/",
   "confianca": "media",
   "observacao": "Coluna \"Validade do CRLV\" da tabela oficial IPVA/Licenciamento 2026 (sem número de portaria); tratada como prazo sem infração por interpretação.",
   "conferido_em": "2026-12-28"
  }
 }
};
