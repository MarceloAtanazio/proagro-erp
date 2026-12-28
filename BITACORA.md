
## 2026-12-02 — Relatórios Gerenciais: Business Plan e meta de 8%
- Solicitante: Marcelo Argolo (ter a análise da meta do BP em todas as páginas).
- Ação: nos Relatórios Gerenciais (visual Novo), logo abaixo dos KPIs, entram dois cartões lidos de /api/budgets/:ano/bp: "Vendas previstas no Business Plan" (botão leva ao Orçamento Anual do ano) e "Custos e despesas sobre o BP" (total de custos e despesas do relatório, no mesmo período/regime dos KPIs, ÷ BP; medidor com marca da meta, folga até o teto, orçado em % do BP e projeção do ano quando o ano está em curso). Novo ponto de atenção quando fica acima da meta (ou até 10% acima).
- Arquivos: public/tema-relatorios.js, public/tema-relatorios.css, scripts/2026-12-02_relatorio_bp.js, scripts/2026-12-02_mock_relatorio_bp.js (mock de teste). Sem mudança de banco/API.
- Teste local com API simulada (BP dentro e acima da meta). Observação: o % usa todos os custos/despesas do DRE (inclui tributos, investimentos e financeiro negativo), pode divergir levemente do total de despesas do Orçamento Anual.
- Pendente: informar o BP de 2026/2027.

## 2026-12-03 — Viáticos: reembolso de km nos relatórios e filtro Equipe de campo
- Solicitante: Marcelo Argolo (custo total por OT na análise; análise só do campo).
- Ações: a lista /api/viaticos/solicitacoes passa a devolver colaborador_departamento, km_reembolso (km aprovado), km_rodado (veículo próprio) e km_a_aprovar. Exportações: Resumo (Excel e PDF) ganham Reembolso de km e Custo total (comprovado + km), mais Cargo, Equipe de campo e Km rodado no Excel; Fechamento (Excel: aba Resumo, Por colaborador e Solicitações; PDF: faixa de totais) também. Novo filtro "Equipe de campo (gerente, coord. e técnicos)" na lista de Viáticos (departamento Campo no RH ou cargo com "campo"), que vale para os relatórios exportados e é lembrado na sessão.
- Arquivos: api/index.js, public/app.js, scripts/2026-12-03_viaticos_km_export_equipe_campo.js. Sem mudança de banco. Consulta validada no Supabase com OTs reais; telas/planilhas não abertas em navegador nesta sessão.
- Pendente: PDF do Fechamento não traz as tabelas por colaborador com km (só os totais); conferir a planilha exportada.

## 2026-12-04 — Contas a Pagar: Fechamento do período (Excel e PDF)
- Solicitante: Marcelo Argolo (relatório mensal do que efetivamente foi gasto, no estilo do fechamento de Viáticos, conforme os filtros da tela).
- Ações: novo item "Fechamento do período" no Exportar de Contas a Pagar, com escolha Excel ou PDF, sobre os títulos filtrados. Conteúdo: efetivamente pago × em aberto × vencido (valor, qtde e %), pago por mês de pagamento (quando o filtro cobre mais de um mês), gastos por categoria, fornecedor, centro de custo e forma de pagamento (total, pago, em aberto, %) e lista de títulos. Excel com 6 abas (Resumo, Por categoria, Por fornecedor, Por centro de custo, Por forma de pagamento, Títulos com autofiltro); PDF num documento só. Cabeçalho traz os filtros aplicados.
- Arquivos: public/app.js; scripts/2026-12-04_pagar_fechamento_aplicar.js e scripts/2026-12-04_pagar_fechamento_bloco.txt. Sem mudança de banco/API.
- Teste local: cálculo com 40 títulos simulados, geração do Excel e do PDF sem erro, modal com a nova opção. Não conferido o visual dos arquivos com dados reais.
- Pendente: conferir o arquivo gerado com o mês real; "gasto" considera status Pago (valor do título), não a conciliação bancária.

## 2026-12-07 — Consulta ao uso de armazenamento do Supabase (não concluída)
- Solicitante: Marcelo Argolo (quer saber como está o armazenamento do banco).
- Situação: o conector do Supabase não está mais disponível nesta sessão e não há credencial de banco local, então o consumo atual não pôde ser lido. Último valor conhecido: 384/500 MB (anexos guardados no próprio banco).
- Arquivo: scripts/2026-12-07_supabase_uso_armazenamento.sql (consulta somente leitura para rodar no SQL Editor do Supabase).
- Pendente: Marcelo rodar a consulta (ou reconectar o conector) e decidir: comprimir anexos no upload, migrar para o Storage ou subir de plano.

## 2026-12-07 — RH > Minutas: acrescentar campo sem reenviar o contrato
- Solicitante: Marcelo Argolo (evitar reenviar a minuta e refazer o mapeamento ao precisar de um campo novo).
- Ações: no Mapa da minuta, novo botão "+ Acrescentar campo". A pessoa digita o trecho do contrato (ex.: CURITIBA/PR), o sistema lista onde ele aparece (com contexto) e, escolhida a ocorrência e o campo (ou texto fixo), realça o trecho no próprio .docx guardado e encaixa o campo no mapa pela ordem do documento; os campos já mapeados não mudam. Motor em src/docx-merge.js (buscarTrecho/marcarTrecho: fatia os runs das pontas, realce na ordem correta do schema do Word); endpoints POST /api/rh/minutas/:id/campo/buscar e /campo.
- Proteções: recusa se o mapa estiver desatualizado, se o trecho já for campo, atravessar tabulação/quebra ou encostar em outro realce (que fundiria dois campos).
- Arquivos: src/docx-merge.js, api/index.js, public/app.js, scripts/2026-12-07_minuta_campo_novo_aplicar.js, scripts/2026-12-07_teste_marcar_trecho.js (teste do motor, passou). Sem mudança de banco.
- Não testado com .docx real nem na tela (sem acesso ao banco/RH nesta sessão). Atenção: a alteração vale na minuta ativa existente (não cria nova versão); contratos já emitidos não mudam.
- Pendente: testar numa minuta real (sugestão: uma aposentada/cópia primeiro); possível "remover campo" (tirar o realce) se quiser o inverso.

## 2026-12-07 — Diagnóstico: estado civil sai "casado(a)" na pré-visualização do contrato
- Solicitante: Marcelo Argolo (contrato em emissão: a tela mostra "solteiro", o PDF mostra "casado(a)").
- Verificação (somente leitura, pela API de produção): na minuta ativa nº 6 (Técnico de Campo, jornada externa, 18 realces) o campo "estado civil" (nº 13) foi acrescentado sobre o texto "estado civil" do Parágrafo terceiro (cláusula de dados pessoais), e não sobre o "casado(a)" do preâmbulo. O preâmbulo tem "brasileiro (a), casado(a)," como texto comum, sem realce, por isso sai como está. Não é defeito do preenchimento nem do botão novo: o campo foi aplicado onde foi indicado.
- Correção indicada (feita pelo Marcelo na tela): no Mapa, trocar o campo nº 13 para "deixar como está"; acrescentar campo para "casado(a)" → Estado civil e "brasileiro (a)" → Nacionalidade. Nenhum arquivo de código alterado.
- Pendente: melhoria possível — o "Acrescentar campo" mostrar mais contexto/avisar quando há várias ocorrências em partes diferentes do contrato; e "remover campo".

## 2026-12-07 — Contas a Pagar: comprovante de pagamento compartilhado entre títulos
- Solicitante: Marcelo Argolo (um comprovante de transferência que paga várias contas; mesmo molde da aprovação compartilhada).
- Ações: no modal de anexos de Contas a Pagar, ao escolher "Comprovante de pagamento" aparece a lista de títulos filtrados na tela ainda sem comprovante, com caixas de seleção (Marcar todos/Limpar); ao anexar, os marcados ficam ligados ao mesmo arquivo (guardado uma vez só). Novo botão "Usar um comprovante já anexado…" para ligar títulos a um comprovante existente. Desvincular tira só aquele título; excluir o arquivo remove de todos (com aviso). A API reaproveita a tabela erp_payable_aprovacoes (o tipo vem do kind do anexo): vincular aceita aprovação e comprovante, /api/payables devolve comprovante_count, lista "existentes" aceita ?kind=. O pacote da tesouraria continua só com boletos e aprovações.
- Arquivos: api/index.js, public/app.js, scripts/2026-12-07_pagar_comprovante_compartilhado.js. Sem migração.
- Teste local com API simulada: alternância das caixas por tipo, candidatos corretos, contagem de selecionados. Não testado com gravação real em produção.
- Pendente: conferir com um comprovante real; a coluna "Aprov." da tabela segue só da aprovação (não há coluna de comprovante).

## 2026-12-08 — Análise: PDF de prestação de contas do Flash como substituto do Excel (OT 203)
- Solicitante: Marcelo Argolo (o Excel do Flash perdeu a coluna "Prestação de Contas"; validar se o PDF da prestação serve de substituto e se dá para comprimir na importação).
- Análise (somente leitura; nenhum arquivo do projeto alterado): PDF de 15 páginas, 1,6 MB, com texto pesquisável. Pág. 1: cabeçalho (período, colaborador, CPF, cargo), totais por status (Abertas/Finalizadas/Reprovadas/Canceladas) e resumo por categoria; depois, uma página por despesa (ID EXP-xxxx, data, estabelecimento, valor, categoria, etiqueta, projeto, centro de custos, STATUS, comentário) seguida, quando existe, de página(s) do comprovante (imagem, ou NFS-e em PDF). Conferência feita: as 9 despesas somam R$ 1.302,46 = total de Finalizadas, e as categorias batem com o resumo. Só 5 das 9 despesas têm comprovante anexado no PDF. O campo "Aprovado por" veio vazio no texto extraído.
- Conclusão: serve como substituto e traz mais que o Excel (status por despesa, ID único, comentário, comprovantes); riscos: layout pode mudar (Flash em mudança), anexos ligados à despesa só pela ordem das páginas, "Aprovado por" sem nome. Ver resposta ao solicitante para recomendação e próximos passos.
- Pendente: decisão do Marcelo para construir a importação por PDF (precisa de migração para guardar o ID EXP e o status Flash por despesa).

## 2026-12-08 — Viáticos: "Importar prestação (PDF do Flash)"
- Solicitante: Marcelo Argolo (aprovou tratar "Finalizada" como aprovada e criar o botão de importar o PDF).
- Ações: novo botão ao lado do Excel na comprovação. O PDF é lido no navegador (pdf.js do jsDelivr): cabeçalho, uma despesa por página (ID EXP-xxxx, data, estabelecimento, valor, categoria, status, comentário) e páginas de comprovante. Confere a soma por status com o resumo da 1ª página e avisa se não bate; tela de conferência com categoria editável (Flash→sistema; "Outros"→Outro; categoria desconhecida pede escolha). Grava cada despesa com o ID e o status do Flash (Finalizada = aprovada); Reprovadas vão para o desconto da próxima OT (fluxo já existente, idempotente por arquivo+ID); Abertas e Canceladas ficam de fora. Despesa já lançada (mesma data e valor, sem ID) é vinculada ao Flash em vez de duplicada. Comprovantes: páginas da despesa renderizadas em JPEG (~1400 px, qualidade 0,6) e reunidas em 1 PDF por despesa (kind 'comprovante', limite 3 MB). Excel mantido como alternativa.
- Decisões: ID EXP único por índice parcial (reimportar o mesmo PDF não duplica); a página da própria despesa vai junto no PDF do comprovante, pois alguns comprovantes vêm embutidos nela; API compatível com banco sem a migração (só o fluxo do PDF avisa).
- Arquivos: public/via-flash-pdf.js (novo), public/app.js, public/index.html, api/index.js, supabase/migrations/2026-12-08-viaticos-despesa-flash-pdf.sql; scripts/2026-12-08_flash_pdf_aplicar.js, 2026-12-08_flash_pdf_compat_migracao.js, 2026-12-08_verifica_flash_pdf.js, 2026-12-08_verifica_flash_pdf_pdfjs.js, 2026-12-08_harness_flash_pdf.js.
- Testes: leitor validado com o PDF da OT 203 (9 despesas, R$ 1.302,46, nome/CPF/período) via pdftotext e via pdf.js real; fluxo completo no navegador com API simulada (8 lançadas + 1 vinculada, 9 comprovantes, ~1 MB no total vs. 1,6 MB do PDF). Não testado com gravação real em produção nem com PDF de status Reprovada/Aberta/Cancelada (sem amostra).
- Problemas: o texto do pdf.js vem agrupado diferente do pdftotext (nome e estabelecimento em linhas separadas): parser ajustado para os dois formatos.
- Pendente: aplicar a migração no Supabase (conector indisponível; rodar o SQL no SQL Editor) antes de usar o botão; testar com PDF real em produção e com amostra que tenha Reprovada; decisão sobre armazenamento de anexos no Supabase segue aberta.

## 2026-12-08 — Importação do PDF do Flash: trava por colaborador e OT
- Solicitante: Marcelo Argolo (só permitir subir o PDF do colaborador e da OT da comprovação).
- Ação: ao escolher o PDF, o nome lido dentro do PDF deve bater com o colaborador (todas as palavras de um nome contidas no outro) e o nº da OT no nome do arquivo deve ser igual ao da solicitação; senão a tela bloqueia e explica. Arquivo sem OT no nome também é bloqueado (o PDF não traz a OT no conteúdo).
- Arquivo: public/via-flash-pdf.js. Teste: apenas sintaxe; lógica simples, sem teste no navegador.
- Pendente: aplicar a migração do Supabase (ver entrada anterior).

## 2026-12-08 — Importação do PDF do Flash: visual da tela de conferência
- Solicitante: Marcelo Argolo (a tela quebrava textos e o status ficava sobreposto à categoria; pediu mais largura).
- Ação: o modal passa a ocupar até 1500 px (96% da tela) só nesta tela; colunas de largura fixa (ID, data, valor, categoria, status, páginas, importar) sem quebra de linha, e só o estabelecimento quebra se for longo; seletor de categoria com o estilo padrão do sistema.
- Arquivos: public/via-flash-pdf.js, public/styles.css (bloco no final), scripts/2026-12-08_harness_flash_pdf.js (página de teste ajustada).
- Teste: página de teste com o CSS real, janela de 1500 px, PDF da OT 203: 9 linhas sem sobreposição; a trava de nome/OT aceitou o arquivo correto. Em telas pequenas (celular) não foi verificado.
- Pendente: migração do Supabase (entrada anterior).

## 2026-12-08 — Migração do PDF do Flash aplicada no Supabase + leitura do armazenamento
- Solicitante: Marcelo Argolo ("rode você o SQL"; Chrome logado por ele no Supabase). Execução local/navegador porque o conector do Supabase e credenciais de banco não estão disponíveis neste ambiente.
- Ação: no SQL Editor do projeto proagro-erp (produção) executado supabase/migrations/2026-12-08-viaticos-despesa-flash-pdf.sql (ALTER TABLE ... ADD COLUMN IF NOT EXISTS flash_exp_id/flash_status e índice único parcial). Resultado: "Success"; conferência posterior: 2 colunas existem.
- Leitura (somente consulta): painel mostra Database size 453/500 MB (plano Free); pg_database_size 417 MB; erp_attachments = 1098 anexos, 382 MB (tabela 394 MB, ~94% do banco). Aviso do painel: organização excedeu a cota no ciclo anterior; projetos podem ser restritos a partir de 23/12/2026 se seguir acima da cota.
- Pendente: decisão do Marcelo sobre anexos (comprimir no upload / migrar para Storage / subir para Pro) — urgente pelo prazo de 23/12; testar o botão do PDF em produção.

## 2026-12-08 — PDF do Flash: guardar só o PDF importado (sem comprovante por despesa)
- Solicitante: Marcelo Argolo (não anexar gasto a gasto; deixar só o PDF importado para consulta, economizando espaço).
- Ação: a importação não cria mais anexos por despesa. Ao confirmar, o PDF inteiro é comprimido no navegador (páginas em JPEG; tenta 1400 px/q0,6, depois 1100/0,5 e 900/0,4 até caber em 3 MB; se não der, guarda o original se couber) e gravado UMA vez na solicitação, em novo tipo de anexo 'viatico_prestacao' (mesma trava de escopo da evidência de cotação). Reimportar o mesmo arquivo não guarda de novo (mesmo nome). Botão "📄 PDF do Flash importado" na comprovação abre o anexo, inclusive com a OT finalizada. Coluna da tela de conferência passou a mostrar a página da despesa no PDF.
- Arquivos: public/via-flash-pdf.js, public/app.js, api/index.js, scripts/2026-12-08_flash_pdf_anexo_unico.js, scripts/2026-12-08_harness_flash_pdf.js.
- Teste: página de teste com API simulada: 8 lançadas + 1 vinculada + 1 único anexo de ~1 MB (PDF original 1,6 MB). Não testado dentro do ERP real nem a visualização pelo botão.
- Observação: o PDF comprimido vira imagem (perde o texto selecionável) e o ganho de espaço vs. comprovante por despesa é pequeno em MB; o ganho está em ser 1 arquivo por OT e na visão completa.
- Pendente: decisão sobre anexos no Supabase (453/500 MB; prazo 23/12).

## 2026-12-08 — Supabase: detalhamento dos anexos para otimização
- Solicitante: Marcelo Argolo (detalhes do que são os arquivos, onde estão e opções de otimização). Execução pelo navegador (Chrome logado por ele), consultas somente leitura; nada alterado no banco.
- Achados: banco 453 MB no painel (417 MB pelo Postgres); erp_attachments 394,9 MB (1098 arquivos, 382 MB), erp_viaticos_solicitacoes 4,5 MB, erp_audit_log 1,5 MB. Por tipo: RH docs 305 (170 MB), comprovantes de viáticos 207 (88 MB), fotos de odômetro 94 (41 MB), contas a pagar ~437 (57 MB), admissão 18 (11 MB), seguros 13 (10 MB), demais <8 MB. Formatos: PDF 759 (234 MB), JPEG 320 (139 MB), PNG 23 (10 MB). Faixas: 63 arquivos >1,5 MB somam 130 MB; 35 PDFs >1,5 MB = 72 MB; 45 imagens >1 MB = 78 MB. Duplicados (mesmo conteúdo): 54 cópias extras = 22 MB. Crescimento: out/2026 158 MB, nov/2026 173 MB.
- Arquivo: scripts/2026-12-08_supabase_detalhe_anexos.sql.
- Pendente: decisão do Marcelo (Pro / Storage / compressão); prazo do aviso do painel: 23/12/2026.

## 2026-12-08 — Supabase: backup e exclusão dos anexos de despesas de viáticos
- Solicitante: Marcelo Argolo (excluir os "Comprovantes de viáticos (por despesa)", com backup por Nome + OT em ZIP, mantendo todas as informações e removendo só os arquivos anexados).
- Ações: (1) mapa dos anexos via API do ERP (30 solicitações com anexo); (2) ZIP gerado no navegador: C:\Users\Marcelo A. Argolo\Downloads\Backup_comprovantes_viaticos_2026-12-08.zip (87,1 MB), pastas Colaborador/OT, índice CSV com SHA-256; 201 arquivos = 188 comprovantes + 3 "outros" com despesa + 10 comprovantes de despesas já excluídas (pasta _sem_despesa_vinculada, 13,3 MB); (3) conferência no disco: 201/201 SHA-256 e tamanhos conferem; (4) DELETE por ID dos 201 anexos (entity_type='viatico'): 201 apagados, 87,0 MB, soma de IDs igual à do backup; (5) VACUUM FULL erp_attachments.
- Resultado: banco 417 → 324 MB (painel mostrava 453 MB antes; reconferir no painel); erp_attachments 395 → 301 MB; 897 anexos restantes; 0 anexos de despesas; despesas preservadas (1239, R$ 165.367,60) e 147 solicitações. Fotos de odômetro, RH, contas a pagar e o PDF do Flash importado (viatico_prestacao) não foram tocados.
- Observação: a contagem do dia (207 anexos/87,7 MB) era um pouco maior que a do backup (201): 6 anexos haviam sido removidos entre as leituras; a exclusão foi por ID, então nada fora do backup foi apagado.
- Arquivos: scripts/2026-12-08_backup_comprovantes_viaticos.js, scripts/2026-12-08_excluir_anexos_despesas_viaticos.sql, scripts/2026-12-08_verifica_zip_backup_comprovantes.ps1. Execução via navegador porque não há conector/credenciais do banco no ambiente.
- Pendente: Marcelo guardar o ZIP em local seguro (pasta C:\zv, cópia extraída por mim, pode ser apagada); decidir o restante (RH 170 MB, odômetro 41 MB etc.: Storage/Pro/compressão); prazo do aviso do Supabase: 23/12/2026.

## 2026-12-08 — Análise geral de armazenamento (somente leitura)
- Solicitante: Marcelo Argolo. Objetivo: diagnóstico de como está o armazenamento após a exclusão dos comprovantes de viáticos.
- Ações: consulta de leitura no SQL Editor do Supabase (nada alterado). Resultado: banco 324 MB de 500 MB; erp_attachments 301,1 MB (93%); erp_viaticos_solicitacoes 4,5 MB; outros schemas 1,7 MB. Anexos por origem: rh_doc 305 arq/170,2 MB; viatico_km 94/41,3; payable 437/57,3 (comprovante 25,2, aprovacao 15,2, boleto 13,2, nota 2,0, outro 1,7); rh_admissao_doc 18/10,6; colab_seguro 13/10,2; colab_cnh 13/3,4; colab_veiculo 16/1,2; contrato 1/0,5. Crescimento mensal: jul 5,0; ago 13,0; set 19,0; out 152,3; nov 92,7; dez (parcial) 12,7 MB.
- Observação: faixa do Supabase continua avisando excesso de cota no ciclo anterior, com restrição a partir de 23/12/2026; Storage (1 GB no plano Free) ainda 0% usado.
- Arquivo: scripts/2026-12-08_analise_armazenamento.sql. Execução via navegador (sem credenciais do banco no ambiente).
- Pendente: decisão do Marcelo (Pro, compressão no upload, migrar anexos para Storage, deduplicar).

## 2026-12-08 — Compressão de fotos no envio de anexos
- Solicitante: Marcelo Argolo. Objetivo: reduzir o crescimento do banco comprimindo no upload.
- Ações: novo public/anexo-compressao.js (fotos JPEG/PNG/WebP ≥150 KB: máx. 1600 px, JPEG q0,72; só usa se ficar ≥10% menor; falha → envia original; PDFs intactos); api() em public/app.js chama o compressor em todo POST /api/attachments/:tipo/:id (cobre RH, odômetro, contas a pagar, CNH/seguro, comprovantes); public/index.html carrega o script antes do app.js.
- Teste (navegador, página isolada): foto sintética 4000×3000 de 1,9 MB → 0,2 MB, nome .jpg; PDF não alterado; PNG de ruído puro mantido (não compensa). Não testado ainda com upload real no ERP.
- Decisão: não comprime PDFs (RH é o maior grupo, 170 MB; falta saber quanto é PDF vs foto); anexos antigos não foram recomprimidos.
- Arquivos: public/anexo-compressao.js, public/app.js, public/index.html, scripts/2026-12-08_servidor_teste_compressao.js.
- Pendente: medir PDF vs imagem no banco; decidir recompressão dos antigos e compressão de PDF.

## 2026-12-08 — Compressão de PDF no envio de anexos
- Solicitante: Marcelo Argolo. Objetivo: estender a compressão aos PDFs novos.
- Ações: public/anexo-compressao.js passou a tratar application/pdf (≥300 KB, ≤40 páginas, sem assinatura digital /ByteRange): rasteriza cada página (pdf.js, 1600 px, JPEG 0,65), remonta com jsPDF e só substitui se ficar ≤55% do original; erro ou ganho pequeno → original intacto. PDF de texto/vetor não passa na regra e segue como está.
- Teste (navegador, página isolada): PDF escaneado sintético de 3 páginas 3,5 MB → 0,59 MB em ~1 s; PDF de texto pequeno intacto. Não testado ainda com upload real no ERP.
- Decisão/risco: o PDF comprimido perde o texto selecionável (vira imagem); por isso o limiar de 55% e a exclusão de PDFs assinados. Anexos antigos não são recomprimidos.
- Arquivos: public/anexo-compressao.js, scripts/2026-12-08_servidor_teste_compressao.js (agora carrega jsPDF).

## 2026-12-08 — Orçamento Anual: detalhamento de Viáticos em sub-categorias
- Solicitante: Marcelo Argolo. Objetivo: dentro de Viáticos (centro Operação a Campo) orçar alimentação, hospedagem, combustível etc. (sub-categoria da sub-categoria), só para Viáticos.
- Decisão: o total mensal da linha continua em erp_budgets (= soma das sub-categorias), então KPIs, Orçado x Realizado e exportações não mudam; o detalhe fica na nova tabela erp_budget_subs. Linha detalhada fica somente leitura (→12 e % somem); botão "Detalhar" abre grade sub-categoria × 12 meses (sugestões = categorias do módulo Viáticos + nome livre). Habilitado por lista (ORC_DETALHA / ORC_DETALHAVEIS = ['Viáticos']), fácil de estender. Apagar linha/categoria leva o detalhe junto.
- Arquivos: api/index.js (GET/POST /api/budgets/:year/subs; tolerante à tabela ausente), public/app.js, public/styles.css, public/tema-orcamento.css, supabase/migrations/2026-12-08-orcamento-subcategorias.sql; scripts/2026-12-08_orcamento_subcategorias_api.js, _front.js, _mock_orcamento_subcategorias.js.
- Teste: mock local (sem banco): detalhou Viáticos em 3 sub-categorias, soma 6.000/mês → 72.000 no ano, linhas-filhas aparecem, recolher/expandir as leva junto, célula da linha fica somente leitura. Não testado ainda com o banco real.
- Pendente: aplicar a migração em produção; (opcional) comparar cada sub-categoria com o realizado de viáticos por categoria.

## 2026-12-08 — Migração aplicada: erp_budget_subs
- Solicitante: Marcelo Argolo (autorizou expressamente rodar a migração). Ação: executada no SQL Editor do Supabase de produção (via Chrome, sem credenciais do banco no ambiente) a criação da tabela vazia erp_budget_subs (supabase/migrations/2026-12-08-orcamento-subcategorias.sql). Na janela de aviso do Supabase escolhi "Run and enable RLS", como nas migrações recentes (rh-movimentacoes, viaticos-reprovadas-flash).
- Conferência: SELECT retornou 0 linhas e relrowsecurity = true. Detalhamento de Viáticos no Orçamento liberado.
- Pendente: teste com gravação real pelo Marcelo; comparativo por sub-categoria com o realizado (opcional).

## 2026-12-08 — Modal "Detalhar" do Orçamento mais largo
- Solicitante: Marcelo Argolo (captura mostrava JAN–MAI cortados e rolagem lateral). Ação: modal passa a até 1560 px (97% da tela), tabela com layout fixo (nome 210 px, 12 meses iguais, total 128, ações 118), campos ocupando a célula inteira.
- Teste (mock local, janela 1900 px): sem rolagem lateral (scrollWidth = clientWidth), os 12 meses, total e botões →12/× visíveis.
- Arquivos: public/styles.css, public/tema-orcamento.css, scripts/2026-12-08_orcamento_subcategorias_largura.js.

## 2026-12-08 — Orçado x Realizado: Viáticos por sub-categoria
- Solicitante: Marcelo Argolo (esclareceu que não é pendência: a apuração do realizado x orçado de Viáticos, com o dado vindo dos gastos do módulo Viáticos, deve ser permanente na página Orçado x Realizado).
- Ações: API /api/reports/actuals/:year passa a devolver viaticos.por_categoria (erp_viaticos_despesas por mês e categoria, mesmo universo do realizado de Viáticos). Na tabela de Despesas, a linha Viáticos ganha sub-linhas "↳": cada sub-categoria do detalhamento do Orçamento (orçado) x gasto real da categoria correspondente (nome casado com as categorias do módulo, sem acento/caixa); categorias gastas e não orçadas aparecem como "Sem orçamento"; "Orçado sem detalhamento" e "Reembolsos pagos (Contas a Pagar)" fecham a soma com a linha Viáticos. Respeita YTD/ano completo. tema-orcado.js ignora as sub-linhas ao casar linhas (tr:not(.ovr-sub)).
- Teste (mock local): orçado 180.000 e realizado 183.000 em Viáticos, sub-linhas somam exatamente isso; visual Novo ok.
- Fora do escopo desta entrega: exportações Excel/PDF do Orçado x Realizado ainda não trazem as sub-linhas. Sub-categoria digitada com nome fora das categorias do módulo (ex.: "Diárias") aparece com realizado 0 e o gasto cai em "Sem orçamento".
- Arquivos: api/index.js, public/app.js, public/tema-orcado.js, public/styles.css, public/tema-orcado.css, scripts/2026-12-08_ovr_viaticos_subcategorias.js, scripts/2026-12-08_mock_orcamento_subcategorias.js.

## 2026-12-08 — Orçado x Realizado: vão entre tabelas e recolher sub-linhas de Viáticos
- Solicitante: Marcelo Argolo. Pedidos: (1) corrigir o espaço estranho entre Receitas e Despesas (visual Novo); (2) botão de recolher nas sub-categorias de Viáticos; (3) esclareceu que a apuração por sub-categoria é só para 2027 em diante, mas pode continuar aparecendo como está, para acompanhamento (sem mudança de código).
- Causa do vão: regra do tema Novo das listas (tema-listas.css: .content > .table-wrap { padding: 0 2px 90px }) deixava 90 px vazios sob cada tabela; sobrescrita só na página Orçado x Realizado (.nd-ovr-page > .table-wrap { padding-bottom: 0 }). Medido no mock: vão de ~120 px para 30 px.
- Recolher: botão ▾/▸ na linha Viáticos (data-ovr-tg), estado lembrado em sessionStorage (ovr-via-aberto; padrão expandido); sub-linhas ganham a classe ovr-sub-oculta.
- Arquivos: public/app.js, public/styles.css, public/tema-orcado.css, scripts/2026-12-08_ovr_viaticos_recolher.js.
- Teste (mock local, visual Novo, janela 1800 px): 5 sub-linhas visíveis, recolhe para 0 e volta para 5.

## 2026-12-08 — Orçamento Anual: leitura do detalhamento de Viáticos
- Solicitante: Marcelo Argolo (a tela detalhada estava boa, mas pediu melhor visualização/compreensão).
- Ações: (1) seta ▾/▸ na linha detalhada para recolher/expandir todas as sub-linhas (estado em sessionStorage orc-sub-aberto); (2) chip "N itens" no lugar do texto truncado "detalhado em N item(ns)"; (3) botão passa a "Editar detalhe"; (4) nova linha "Composição": barra empilhada colorida com a participação de cada sub-categoria e legenda com %; (5) sub-linhas ordenadas da maior para a menor, ponto de cor, barra e % da linha na coluna "% do total", fundo levemente destacado com guia verde à esquerda e zeros esmaecidos.
- Teste (mock, visual Novo, 1900 px, 7 sub-categorias): 8 sub-linhas (composição + 7), recolhe para 0 e reabre.
- Arquivos: public/app.js, public/styles.css, public/tema-orcamento.css, scripts/2026-12-08_orcamento_subcategorias_visual.js.
- Fora do escopo: exportações do Orçamento (Excel/PDF) não foram alteradas.

## 2026-12-08 — Orçamento Anual: aba "Visão executiva"
- Solicitante: Marcelo Argolo (queria a página inteira mais executiva e analítica, não só a tabela; o pedido anterior de "melhorar a visualização" era geral, não só de Viáticos).
- Ação: nova aba "Visão executiva" (primeira e padrão; Despesas/Receitas/Resultado continuam como estavam para edição) com: manchete em texto (gasto, receita, sobra/déficit, margem, categoria dominante, variação vs realizado do ano anterior); gráfico mês a mês (receitas x despesas, pico em vermelho, resultado do mês e linha de resultado acumulado); "Para onde vai o orçamento" por centro de custo; "Maiores categorias" com % e variação vs ano anterior e marca dos 80% (Pareto); "Quem mais mudou" (realizado ano anterior → orçado, barra divergente); "Pontos de atenção" automáticos (BP acima da meta ou não informado, meses negativos, saltos mensais >25%, categorias com +30% vs ano anterior, gasto anterior não orçado, concentração >50%, linhas vazias); composição de Viáticos por sub-categoria. Recalculado a cada digitação, sem novas chamadas de API.
- Arquivos: public/app.js, public/styles.css, public/tema-orcamento.css, scripts/2026-12-08_orcamento_visao_executiva.js.
- Teste (mock local, visual Novo, 1700 px): 6 blocos renderizados, números conferem com as abas; erro de console visto é de RH (rhChecarAniversarios) por limitação do mock, fora desta mudança.
- Pendente: validar com os dados reais de 2027; exportações não incluem a nova visão; avaliar levar o mesmo estilo executivo para Orçado x Realizado.

## 2026-12-08 — Orçamento Anual: Visão executiva retirada e tabela mais explicativa
- Solicitante: Marcelo Argolo. (1) Não precisa da Visão executiva agora (pedirá depois, mais estruturada): removida de public/app.js e CSS (estado restaurado ao do commit anterior a cfcc994; o script scripts/2026-12-08_orcamento_visao_executiva.js fica guardado para reuso). (2) Pediu melhorar a tabela de Despesas e Receitas, com "muito número sem explicação".
- Ações na grade: leitura em texto sob cada linha ("Fixo · R$ 10.000/mês", "4× de R$ 5.000 · Mar, Jun, Set, Dez", "Pontual · só em Mai", "Média ... · pico em Mai", "oscila de ... a ..."), recalculada ao digitar; nova coluna "Perfil" (mini-gráfico dos 12 meses) em linhas, grupos, sub-linhas e total; mapa de calor nas células (mais forte = maior valor da linha); marcador ▲▼ nas células que mudam ≥5% vs mês anterior (vermelho = piora em despesa, verde = melhora; invertido em receita) com explicação no tooltip; cabeçalho do grupo mostra o mês de pico; coluna do nome mais larga (262 px).
- Arquivos: public/app.js, public/styles.css, public/tema-orcamento.css, scripts/2026-12-08_orcamento_tabela_legivel.js.
- Teste (mock, visual Novo, 1900 px): notas, sparklines (20), calor e marcadores aparecem; ao digitar 9.000 em Mai de Tecnologia a leitura mudou para "Média R$ 2.417/mês · pico em Mai" e a célula ganhou o marcador "Começa em Mai". Não testado com dados reais de 2027.

## 2026-12-08 — Orçamento Anual: coluna Perfil removida e ajustes finos
- Solicitante: Marcelo Argolo. Objetivo: tirar o mini-gráfico "Perfil" (não agradou) e otimizar a tabela sem mudar muito o que já existe.
- Ações: removida a coluna Perfil (cabeçalho, linhas, grupos, sub-linhas de Viáticos e total); células de mês com largura mínima de 86 px (números como 1.008.000 estavam cortados); texto do cabeçalho de grupo ("N linha(s) · pico Mês") passa a quebrar linha em vez de truncar. Mantidos: leitura em texto, calor, ▲▼.
- Arquivos: public/app.js, public/styles.css, public/tema-orcamento.css, scripts/2026-12-08_orcamento_remove_perfil.js.
- Pendente: validação visual no ERP real (só conferido o código/sintaxe, não a tela).

## 2026-12-09 — Importação PDF do Flash: EXP-1499 (OT 211) não reconhecida
- Solicitante: Marcelo Argolo. Problema: PDF da OT 211 (importado por outra pessoa; não disponível localmente) tem a despesa EXP-1499 e o sistema não a reconhecia.
- Diagnóstico: sem o PDF, por leitura do código. A leitura exigia "EXP-… data estabelecimento R$ valor" numa única linha terminando no valor; qualquer texto depois do valor (ex.: status) ou ID/data/valor em linhas separadas fazia a página ser ignorada e tratada em silêncio como comprovante da despesa anterior. Causa exata NÃO confirmada com o arquivo real.
- Ações: removida a exigência de fim de linha; plano B que busca ID, data e valor separadamente na página; aviso explícito "Página N parece ser de uma despesa, mas não consegui ler" quando mesmo assim falhar.
- Arquivos: public/via-flash-pdf.js; scripts/2026-12-09_flash_pdf_id_tolerante.js, scripts/2026-12-09_teste_flash_id_variantes.js.
- Testes: PDF da OT 203 continua OK (9 despesas, soma confere); 2 variantes sintéticas OK.
- Pendente: reimportar o PDF da OT 211 após o deploy; se ainda falhar, obter o PDF para ajustar.

## 2026-12-09 — Importação PDF do Flash: duas despesas na mesma página (causa real do EXP-1499)
- Solicitante: Marcelo Argolo. Com o PDF real da OT 211 (Luiz Suzuki): a pág. 4 traz EXP-1506 e EXP-1499 juntas; o leitor lia só uma despesa por página. Resumo do PDF R$ 975,31 x lido 961,71 (diferença = 13,60 do EXP-1499).
- Ação: cada página é dividida em blocos iniciados por "ID da despesa"; cada bloco vira uma despesa. As duas ficam com a mesma página como comprovante.
- Arquivos: public/via-flash-pdf.js; scripts/2026-12-09_flash_pdf_duas_por_pagina.js.
- Teste: OT 211 = 20 despesas, R$ 975,31, validação OK; OT 203 segue OK; variantes sintéticas OK.
- Pendente: reimportar a OT 211 após o deploy; o comprovante anexado às duas despesas da pág. 4 será a mesma página (contém os dois recibos).

## 2026-12-10 — Orçado x Realizado: vendas realizadas digitadas à mão
- Solicitante: Marcelo Argolo. Problema: o quadro "Despesas realizadas sobre o BP" usava as vendas PREVISTAS do BP; sem integração com vendas, o resultado real ficava errado.
- Ações: botão "Informar vendas realizadas / Atualizar vendas" no cartão (modal com acumulado do ano e data da posição). Com o valor informado: o percentual passa a usar as vendas realizadas (sem projeção, pois ambos são acumulados), o teto da meta (8%) vira % das vendas realizadas, e o cartão mostra o Resultado (vendas − despesas) e a margem, mais o % atingido do BP. Salvar vazio volta a usar a previsão do BP. Antes de informar, tudo segue como antes.
- Arquivos: api/index.js (GET bp devolve vendas_realizadas/_ate com fallback se faltar a migração; novo PUT /api/budgets/:year/bp/vendas-realizadas; rótulo de auditoria), public/tema-orcado.js, supabase/migrations/2026-12-10-vendas-realizadas.sql (2 colunas NULL em erp_budget_bp), scripts/2026-12-10_vendas_realizadas_bp.js, scripts/2026-12-10_mock_vendas_patch.js.
- Teste: mock local (visual Novo): informar 28.000.000 → 8,74% das vendas, resultado 25.554.100, teto 2.240.000.
- Pendente: aplicar a migração no Supabase (sem ela, salvar dá erro 409 explicando); Relatórios Gerenciais (DRE) ainda usa o BP previsto; visual Clássico de Orçado x Realizado não tem esse cartão.

## 2026-12-10 — Orçado x Realizado: cartão de vendas redesenhado
- Solicitante: Marcelo Argolo ("melhore essa visualização"). O cartão tinha um número solto e muito espaço vazio.
- Ações: cartão em 3 colunas — Previsto no BP, Realizado (destaque, com a data da posição e % do BP) e Resultado (vendas − despesas, verde/vermelho, com margem) — barra de atingimento do BP e linha com o teto de despesas. Sem vendas informadas, mostra "Informe o valor" e "—" no resultado.
- Arquivos: public/tema-orcado.js, public/tema-orcamento.css, scripts/2026-12-10_vendas_cartao_aplicar.js (+ _bloco.txt e .css).
- Teste: mock local a 1700 px, com e sem vendas informadas; ajustado o tamanho da fonte porque R$ 28.000.000,00 encostava na coluna.
- Pendente: migração das colunas de vendas realizadas ainda precisa ser aplicada no Supabase (aguarda autorização).

## 2026-12-10 — Migração das vendas realizadas aplicada em produção
- Solicitante: Marcelo Argolo (autorizou a execução). Motivo: ao salvar vendas realizadas aparecia "O banco ainda não tem as colunas…".
- Ação: executada no SQL Editor do Supabase (projeto proagro-erp, via Chrome, pois a ferramenta do Supabase não estava disponível na sessão) o conteúdo de supabase/migrations/2026-12-10-vendas-realizadas.sql (2 ALTER TABLE ADD COLUMN IF NOT EXISTS em erp_budget_bp).
- Verificação: information_schema mostra vendas_realizadas (numeric) e vendas_realizadas_ate (date); as 2 linhas existentes permanecem.
- Observação: o painel do Supabase continua avisando que a organização excedeu a cota e que os projetos podem ser restritos a partir de 23/12/2026.
- Pendente: Marcelo testar o salvamento na tela; Relatórios Gerenciais ainda usa o BP previsto.

## 2026-12-10 — Cartão de vendas: "Resultado" trocado por "Atingimento do BP"
- Solicitante: Marcelo Argolo. A coluna "Resultado (vendas − despesas)" foi retirada (a empresa não calcula margem assim e o dado confundia); no lugar, destaque para o % do BP atingido pelas vendas realizadas (ex.: 94,59%).
- Arquivos: public/tema-orcado.js, public/tema-orcamento.css, scripts/2026-12-10_vendas_atingimento_bp.js. Texto do modal ajustado (não cita mais resultado).
- Teste: mock local a 1700 px (34.960.000 de 36.960.000 = 94,59%).

## 2026-12-10 — Validação da planilha gestao_propostas.xlsx para importar vendas realizadas
- Solicitante: Marcelo Argolo. Objetivo: validar se dá para obter o "realizado" de vendas importando a planilha (regra: Safra 2026/2026 ou 2026/2027 + Situação Aprovada).
- Ações (somente leitura, nada gravado): inspeção com SheetJS. 1.647 linhas, aba "Propostas", 61 colunas. Regra proposta = 970 propostas, Prêmio total R$ 34.960.975,71 (pago R$ 27.895.744,85). Todas as 970 têm data de caratula em 2026 (mesma resposta pela regra "emitida em 2026"). ID Proposta é único; ApóliceProagro repete em 19 casos mas são clientes/prêmios diferentes (numeração reaproveitada entre séries), então não se deduplica por apólice.
- Pontos em aberto: 3 "Endossada" (1 de 505.462,58 emitida em 18/02/2026, safra vazia) e 1 "Suscrito" (94.846,10, abr/2026, safra 2026/2027) ficam fora da regra; definir se entram. Confirmar se o valor é "Prêmio total" ou "pago".
- Arquivos: scripts/2026-12-10_inspeciona_gestao_propostas.js, _analisa_gestao_propostas.js, _analisa_gestao_propostas_detalhes.js.
- Próximo passo: aguardar decisões do Marcelo e implementar a importação no botão "Atualizar vendas".

## 2026-12-10 — Importar planilha gestao_propostas.xlsx em "Atualizar vendas" (com detalhe mês a mês)
- Solicitante: Marcelo Argolo. Decisões: usar Prêmio total (emitido); Aprovada + Suscrito entram; Endossada fora por enquanto (aguarda decisão; basta incluir em SITUACOES_VALEM em public/vendas-planilha.js); Canceladas fora; guardar detalhe mensal.
- Ações: leitor puro vendasPlanilhaLer (safra A/A ou A/A+1, situação Aprovada/Suscrito, dedupe por ID Proposta, mês pela data de emissão fechaCaratula); modal "Vendas realizadas" com campo de arquivo, conferência (total, apólices, tabela por mês, o que ficou de fora, avisos) e preenchimento automático de valor e data; salvar guarda valor, data, detalhe mensal (jsonb), nº de apólices e fonte; botão "Vendas por mês" no cartão (tabela com apólices, prêmio, % do ano, acumulado e barras). Salvar à mão apaga o detalhe. API com recuo se faltarem colunas.
- Arquivos: public/vendas-planilha.js (novo), public/tema-orcado.js, public/tema-orcamento.css, public/index.html, api/index.js, supabase/migrations/2026-12-10-vendas-realizadas-detalhe.sql (3 colunas NULL em erp_budget_bp), scripts/2026-12-10_vendas_planilha_aplicar.js (+ _api_get.txt, _api_put.txt, _front.txt, .css), scripts/2026-12-10_verifica_vendas_planilha.js, scripts/2026-12-10_mock_vendas_patch2.js.
- Testes: Node com a planilha real = 971 propostas, R$ 35.055.821,81 (soma dos meses confere); planilha errada dá erro claro; no navegador (mock local) importar → conferência → salvar → "Vendas por mês" OK.
- Pendente: aplicar a migração do detalhe no Supabase (aguarda autorização; sem ela o valor total salva, mas importar com detalhe retorna erro 409 explicativo); decidir sobre as 3 Endossadas.

## 2026-12-10 — Migração do detalhe das vendas realizadas aplicada em produção
- Solicitante: Marcelo Argolo (autorizou). Executado no SQL Editor do Supabase (projeto proagro-erp, via Chrome; ferramenta do Supabase indisponível na sessão) o conteúdo de supabase/migrations/2026-12-10-vendas-realizadas-detalhe.sql (3 ADD COLUMN IF NOT EXISTS em erp_budget_bp).
- Verificação: information_schema lista vendas_realizadas_meses (jsonb), vendas_realizadas_qtd (integer) e vendas_realizadas_fonte (text); as 2 linhas existentes permanecem.
- Pendente: Marcelo importar a planilha na tela real e conferir; decisão sobre as Endossadas.

## 2026-12-10 — Cartão de vendas: rótulos e valores maiores
- Solicitante: Marcelo Argolo (as colunas Previsto/Realizado ficavam com espaço sobrando). Os textos agora acompanham a largura do cartão (container query, unidades cqi) em vez de tamanho fixo: valores a ~22px em 1900 px (antes ~19), rótulos e legendas maiores, Atingimento até 42px.
- Arquivos: public/tema-orcamento.css, scripts/2026-12-10_vendas_rotulos_maiores.css.
- Teste: mock local a 1900 e 1500 px, sem estouro das colunas.

## 2026-12-10 — Cartão de vendas: colunas equilibradas
- Solicitante: Marcelo Argolo (ainda sobrava espaço vazio abaixo dos rótulos de Previsto e Realizado, ao lado do KPI de Atingimento, mais alto).
- Ações: segunda linha de apoio em cada coluna — Previsto: "Falta realizar R$ …" (ou "BP superado em" se passar de 100%); Realizado: "Ticket médio R$ … / apólice" (usa o nº de apólices importado); legenda do Atingimento encurtada ("do BP já realizado"); conteúdo das 3 colunas centralizado na vertical; número do Atingimento um pouco menor (até 38 px).
- Arquivos: public/tema-orcado.js, public/tema-orcamento.css, scripts/2026-12-10_vendas_cartao_organico.js (+ .css).
- Teste: mock local a 1700 px, uma linha em cada legenda e colunas com alturas parecidas.

## 2026-12-10 — Cartão "Despesas realizadas sobre as vendas" reorganizado
- Solicitante: Marcelo Argolo (muito espaço vago no cartão ao lado do de vendas).
- Ações: mesmo padrão do cartão de vendas, em 3 colunas — "% sobre as vendas" (cor pelo estado: verde/âmbar/vermelho, com a meta), "Despesas realizadas" (valor e período) e "Ainda cabem na meta" ou "Acima do teto" (valor e teto da meta) — mais a barra e um rodapé com "Orçado do ano: x% do BP" (e base/projeção quando aplicável). Sem vendas informadas mantém a mensagem anterior.
- Arquivos: public/tema-orcado.js, public/tema-orcamento.css, scripts/2026-12-10_despesas_cartao_aplicar.js (+ _bloco.txt e .css).
- Teste: mock local a 1700 px, estados "dentro da meta" e "acima da meta".

## 2026-12-10 — Cartão de despesas: destaque do % e fim do vão embaixo
- Solicitante: Marcelo Argolo. (1) "% sobre as vendas" agora é um bloco de destaque com fundo claro na cor do estado (vermelho/âmbar/verde), na última coluna, igual ao "Atingimento do BP". (2) Os dois cartões viram colunas flex: o conteúdo central ocupa a altura e a barra e o rodapé ficam no fundo, alinhados entre os cartões.
- Arquivos: public/tema-orcado.js (coluna do % movida e classe orc-dsp), public/tema-orcamento.css, scripts/2026-12-10_despesas_cartao_destaque.js (+ .css).
- Teste: mock local a 1700 px, estado "acima da meta" (vermelho). Estados verde/âmbar usam a mesma variável de cor do cartão (--ac), não vistos nesta rodada.

## 2026-12-10 — Cartão de despesas: "% sobre as vendas" como primeiro KPI
- Solicitante: Marcelo Argolo. O bloco de destaque do % volta à primeira coluna (Despesas realizadas e Ainda cabem/Acima do teto vêm depois); ajustes de margem/borda para não duplicar o divisor.
- Arquivos: public/tema-orcado.js, public/tema-orcamento.css, scripts/2026-12-10_despesas_pct_primeiro.js (+ .css).
- Teste: mock local a 1700 px, estado verde (dentro da meta); o vermelho já havia sido visto na rodada anterior.

## 2026-12-10 — Cartões de vendas e despesas alinhados
- Solicitante: Marcelo Argolo (caixas e faixa inferior desalinhadas entre os dois cartões).
- Ações: topo com altura fixa (40 px), área central esticada, destaques (Atingimento e % sobre as vendas) com mesma altura/posição, barras e rodapés com mesma altura (40 px) nos dois cartões.
- Arquivos: public/tema-orcamento.css, scripts/2026-12-10_cartoes_alinhados.css.
- Teste: mock local a 1700 px; medido por JS: cartões, topos, destaques, barras e rodapés com topo/base idênticos (diferença 0 px). Não testado em outras larguras.

## 2026-12-10 — Decisão: Endossadas ficam fora das vendas realizadas
- Solicitante: Marcelo Argolo. Após conferir, confirmou que as propostas "Endossada" (3, R$ 599.773,91, incl. apólice 539) NÃO entram no realizado. Regra vigente mantida (Aprovada + Suscrito; Prêmio total). Nenhuma alteração de código.

## 2026-12-10 — Relatórios Gerenciais: cartões do BP com vendas realizadas
- Solicitante: Marcelo Argolo. Os cartões do BP em Relatórios Gerenciais agora seguem o desenho de Orçado x Realizado: Vendas (Previsto no BP / Realizado até a data, apólices e ticket médio / Atingimento do BP, barra e teto) e Custos e despesas (% sobre as vendas em destaque / valor / folga ou excesso sobre o teto, barra e rodapé). O % usa as vendas realizadas quando informadas (senão o BP, com projeção como antes); os "Pontos de atenção" herdam a nova base. Botões "Atualizar vendas" (abre Orçado x Realizado) e "Editar BP".
- Arquivos: public/tema-relatorios.js, scripts/2026-12-10_relatorios_bp_vendas_realizadas.js (+ _bloco.txt).
- Teste: mock local a 1700 px; cartões alinhados (0 px de diferença). Não há ainda modal de vendas dentro de Relatórios (o botão leva a Orçado x Realizado) nem "Vendas por mês".

## 2026-12-10 — Orçamento Anual: botão "+ Adicionar categoria" fixo na rolagem
- Solicitante: Marcelo Argolo. O botão saiu do cabeçalho do painel e foi para um contêiner sticky de altura zero (top 84 px, abaixo da barra superior), que o mantém visível enquanto o painel está na tela; o cabeçalho ganhou padding à direita para o texto não ficar sob o botão.
- Arquivos: public/app.js, public/tema-orcamento.css, scripts/2026-12-10_orcamento_botao_cat_fixo.js (+ .css).
- Teste: mock local a 1700 px; após rolar 700 px o botão passou de 763 px para 112 px do topo. Visto só no visual Novo; no Clássico o botão passa a ter o mesmo comportamento (CSS do tema Novo não se aplica, então fica no lugar normal do painel).

## 2026-12-10 — Botão "+ Adicionar categoria" fixo: corrige achatamento
- Solicitante: Marcelo Argolo (botão ficou achatado ao rolar). Causa: contêiner sticky de altura zero encolhia o botão (flex). Correção: align-items flex-start, flex none, altura mínima 34 px e padding normal.
- Arquivos: public/tema-orcamento.css, scripts/2026-12-10_orcamento_botao_cat_tamanho.css.
- Teste: mock local; botão fixo com 167x36 px ao rolar.

## 2026-12-11 — Viáticos: "Solicitar viagem" lento (32 s) por causa da ANP
- Solicitante: Marcelo Argolo. Diagnóstico em produção (Chrome logado): meu-colaborador 0,3 s, tud 0,3 s, /api/viaticos/config 32 s. Causa: a busca do preço do combustível na ANP falha desde 19/11 (erro gravado), a falha não renova "atualizado_em" e todo GET /config refaz até 12 tentativas de 15 s.
- Correção (api/index.js): após falha automática só retenta depois de 6 h (usa updated_at); a rota espera no máx. 4 s e responde com o último preço conhecido. Botão manual "Atualizar agora" inalterado.
- Arquivos: api/index.js, scripts/2026-12-11_viaticos_config_anp_rapido.js.
- Pendente: o preço do combustível está desde 10/10 (semana 2026-10-10); a ANP não responde ou mudou o formato do arquivo — investigar à parte. Verificar o tempo em produção após o deploy.

## 2026-12-11 — ANP: nova fonte do preço do combustível
- Solicitante: Marcelo Argolo ("investigar a ANP e trocar a fonte se necessário"). Causa da falha desde 19/11: a ANP mudou o nome dos arquivos semanais (agora resumo_semanal_lpc_2026_11_29-2026_12_05.xlsx, mistura "_" e "-"); o sistema adivinhava o nome antigo (404). O formato interno (aba BRASIL, GASOLINA COMUM, coluna de preço médio) não mudou.
- Correção (api/index.js): buscarPrecoANP agora lê a página "últimas semanas pesquisadas" da ANP, pega o link mais recente (por data final) e lê o preço; plano B: tenta os dois padrões de nome em 3 semanas, com timeout de 8 s. Teste em Node: R$ 6,47/l (semana até 05/12/2026) em 0,7 s.
- Arquivos: api/index.js; scripts/2026-12-11_anp_fonte_listagem.js (+ _bloco.txt), 2026-12-11_anp_teste_busca.js, 2026-12-11_anp_inspeciona_paginas.js.
- Pendente: após o deploy, acionar "Atualizar agora" (Viáticos → Configurações) para gravar o preço novo sem esperar o intervalo de retentativa.

## 2026-12-11 — Admissão: colaborador entra no organograma abaixo do gestor (Contas e Acessos)
- Solicitante: Marcelo Argolo ("assim que chegar em Contas e Acessos, alocar no organograma abaixo da sua gestão"). Diagnóstico em produção: o Taylor (processo 19, vínculo 32) já estava no organograma, mas sem gestor (solto no topo): o card de admissão não tinha o campo "A quem reporta" (só a vaga tem) e o vínculo nascia com adm.gestor_id vazio.
- Mudanças: (1) card ganhou "A quem reporta (posição no organograma)", preenchido pela vaga; (2) gestor efetivo = processo, senão vaga; vai para o vínculo ao sair de "Contrato" e é conferido ao entrar em "Contas e Acessos" (só preenche vínculo sem gestor); (3) trocar o gestor no card com vínculo aberto atualiza o vínculo; (4) sair de "Contrato" exige gestor (pendência, forçável com motivo). Validação de ciclo mantida (rhValidarGestor).
- Arquivos: api/index.js, public/app.js; scripts/2026-12-11_admissao_gestor_organograma.js e 2026-12-11_admissao_gestor_lista.js.
- Dado em produção a ajustar após o deploy: Taylor → gestora da vaga 5 (Leticia Cristina Deniz Fonseca, id 7), pelo próprio card/rota PUT.

## 2026-12-11 — RH > Férias: controle completo (comprovante do Flash, painel, prazos, cobertura e custo)
- Solicitante: Marcelo Argolo. Pedido: "controle completo e absoluto" das férias a partir do comprovante individual do Flash (PDF "Comprovante de programação de férias"). Escopo escolhido: tudo, incluindo custo; reemissão do comprovante: sempre perguntar a ele.
- O que entrou: (1) leitor do comprovante no navegador (public/ferias-comprovante.js; testado com o PDF real do Fabricio nos dois layouts de texto); (2) regras puras em src/ferias-regras.js (saldo/status, programação x realizada, abono em dias, 13º adiantado, pagamento até 2 dias antes — art. 145, aviso de 30 dias — art. 135, pedido de abono — art. 143, início vedado antes de feriado/domingo — art. 134 §3º, parcelas, fora do prazo = dobro, choque de cobertura por equipe, custo estimado); (3) API nova em api/index.js: painel, histórico por pessoa, programar, pagamento, cancelar (não apaga), conferir e aplicar comprovantes (casa pelo CPF; PDF vai para o dossiê como doc_tipo ferias_comprovante); (4) tela: KPIs, calendário de 12 meses, agenda, todos os colaboradores, importação em lote com tela de conferência e decisão manter/substituir quando há reemissão.
- Decisões: custo e valor pago só para quem vê remuneração (campo ausente da resposta); o Flash só informa "abono: Sim/Não", então os dias de abono são sugeridos (o que sobra do período, até 1/3) e editáveis na conferência; reemissão nunca é decidida sozinha (mostra antes/depois); cancelar mantém o histórico (substituída fica ligada à nova); o arquivo de regras ficou em src/ (arquivos em api/ viram funções serverless).
- Migração: supabase/migrations/2026-12-11-rh-ferias-programacao.sql (11 colunas novas em erp_rh_ferias_gozos, aditiva; NÃO executada em produção — aguarda "Sim, pode rodar" do Marcelo). Antes dela, a leitura funciona e programar/importar falha.
- Arquivos: api/index.js, public/app.js, public/styles.css, public/index.html, public/ferias-comprovante.js, src/ferias-regras.js, supabase/migrations/2026-12-11-rh-ferias-programacao.sql; scripts/2026-12-11_ferias_api_aplicar.js (+_bloco.txt), 2026-12-11_ferias_front_aplicar.js (+_bloco.txt, .css), 2026-12-11_testa_ferias_regras.js, 2026-12-11_verifica_ferias_comprovante.js, 2026-12-11_mock_ferias.js.
- Testes: regras e leitor em Node (OK); tela no mock local (KPIs, calendário, agenda, importação com "substituir", modal da pessoa). Não testado em produção (depende da migração).
- Pendentes: autorizar/rodar a migração; importar os comprovantes reais; custo usa salário + periculosidade do vínculo (sem INSS/IR/médias); feriados só nacionais (sem municipais).

## 2026-12-11 — Viáticos: análise "Solicitado × gasto" no Painel e nos Fechamentos (PDF/Excel)
- Solicitante: Marcelo (admin).
- Objetivo: ver quanto foi solicitado e quanto foi gasto em cada categoria, por OT, pessoa, período ou o que for, no Painel do período e nas extrações em Excel e PDF.
- Ações: "solicitado" vem de previsao_por_categoria de cada OT (já gravado, sem migração); "gasto" vem das despesas comprovadas. Nova análise com 4 visões (categoria, colaborador, OT, mês de início da OT) e diferença = solicitado − gasto. Painel: card com seletor de visão e detalhe ao clicar na linha. PDF: 4 quadros após "Gastos por categoria". Excel: 4 abas de resumo + aba "Solic x Gasto Detalhe" (OT × categoria, com autofiltro, pronta para tabela dinâmica).
- Arquivos: public/app.js, public/tema-viaticos.js, public/tema-viaticos.css; scripts/2026-12-11_viaticos_solicitado_gasto_aplicar.js, scripts/2026-12-11_testa_solicitado_gasto.js.
- Decisões: a OT de origem agrupa a família (complementares), porque a comprovação é única e as despesas ficam na origem; OTs canceladas fora do solicitado; reembolso de km fora (não é despesa comprovada); OT sem detalhamento por categoria entra como "Sem detalhamento"; despesa sem previsão aparece com solicitado zero.
- Testes: lógica em Node (OK). Verificação em produção após o deploy.
- Pendentes: conferir em produção com os dados reais; o KPI "Solicitado" do topo ainda soma OTs canceladas (não alterado).

## 2026-12-14 — Fornecedores: consulta automática de CNPJ no cadastro
- Solicitante: Marcelo (admin). Objetivo: ao digitar CNPJ/CPF no novo fornecedor, buscar e preencher os dados em fonte gratuita.
- Ações: src/consulta-cnpj.js (validação de CNPJ/CPF; BrasilAPI com reserva ReceitaWS); endpoint GET /api/suppliers/consulta-documento/:doc (valida, detecta duplicidade, consulta); formulário preenche razão social, telefone, e-mail e endereço/atividade nas observações só nos campos vazios, avisa situação cadastral não ativa, CNPJ inválido/duplicado. CPF: só validação de dígitos (não existe consulta gratuita).
- Arquivos: src/consulta-cnpj.js, api/index.js, public/app.js; scripts/2026-12-14_fornecedor_consulta_cnpj_aplicar.js.
- Decisões: consulta feita pelo servidor; só o CNPJ sai para o serviço externo; nunca sobrescreve o digitado; junta comercial descartada (sem API aberta unificada).
- Testes: validadores e consulta real de um CNPJ público em Node (OK). Verificação em produção após deploy.
- Pendentes: conferir na tela de produção.

## 2026-12-14 — Fornecedores: forma de pagamento padrão e dados bancários, ligados ao lote do Santander
- Solicitante: Marcelo (admin). Objetivo: definir no fornecedor a forma de pagamento (nem tudo é PIX) e cadastrar dados bancários, levando isso ao arquivo de pagamento em lote.
- Ações: fornecedor ganha "forma de pagamento padrão" (PIX / Transferência / Boleto) e banco, agência, conta, tipo de conta (e ISPB para banco fora da lista); o título herda a forma do fornecedor ao escolhê-lo e avisa se faltam dados bancários; o lote Santander passa a gerar um terceiro arquivo (planilhaPixDadosBancarios) com os títulos por transferência.
- Arquivos: supabase/migrations/2026-12-14-fornecedor-dados-bancarios.sql; src/bancos.js; src/lote-santander.js; api/index.js; public/app.js; scripts/2026-12-14_fornecedor_dados_bancarios_front_aplicar.js, 2026-12-14_fornecedor_dados_bancarios_api_registro.txt, 2026-12-14_testa_lote_transferencia.js; scripts/2026-11-23_verifica_lote_santander.js (expectativa atualizada: transferência deixou de ser ignorada).
- Decisões: arquivo separado para não arriscar o lote de PIX por chave já em uso; rótulos "Dados bancários" e "Conta corrente/poupança/pagamento" seguem o estilo textual dos modelos do banco, mas NÃO estão confirmados (precisam de uma importação de teste); ISPB resolvido por tabela de 23 bancos, com campo manual para os demais.
- Estado: código commitado localmente, NÃO publicado: o salvar de fornecedor passaria a usar colunas novas e quebraria sem a migração. Ordem: migração (aditiva) e depois push.
- Pendentes: autorização do Marcelo para rodar a migração; depois push, teste em produção e importação de uma linha de teste no Santander.

### 2026-12-14 (continuação) — migração dos dados bancários executada
- Autorizada pelo Marcelo ("Sim, pode rodar"). Executada no SQL Editor do Supabase (projeto de produção) por Chrome, porque o MCP do Supabase não estava disponível nesta sessão: ALTER TABLE erp_suppliers ... ADD COLUMN IF NOT EXISTS (7 colunas). Conferido por consulta ao information_schema: 7 colunas presentes. Em seguida, push do código.

## 2026-12-14 — Migração de Férias executada em produção
- Autorizada pelo Marcelo ("Sim, pode rodar"). Arquivo: supabase/migrations/2026-12-11-rh-ferias-programacao.sql (sem o bloco de verificação DO, que não foi digitado no editor). Executada no SQL Editor do Supabase (produção) via Chrome, pois o MCP do Supabase estava indisponível: ALTER TABLE erp_rh_ferias_gozos (11 colunas, IF NOT EXISTS) + CREATE INDEX erp_rh_ferias_gozos_inicio_ix. Conferido: 11 colunas presentes.
- Pendentes: Marcelo importar os comprovantes reais do Flash; verificar em produção o fluxo de importação (leitura do PDF pelo navegador, anexo no dossiê).

## 2026-12-14 — Benefícios: "Pagamento do mês" (VR e home office por dia útil, conforme o modelo de trabalho)
- Solicitante: Marcelo (admin). Objetivo: extrair de forma rápida e segura quanto pagar de benefício no próximo mês, com dias úteis calculados e respeitando o modelo (home office ou híbrido).
- Decisões do Marcelo (perguntadas): híbrido = dias fixos da semana marcados no vínculo; VR em todos os dias úteis, qualquer modelo; só feriados nacionais; entrega = tela + Excel + PDF.
- Ações: src/beneficios-mensal.js (cálculo puro); GET /api/rh/beneficios/mensal?mes=AAAA-MM (só quem vê remuneração); card "Pagamento do mês" na aba Benefícios (mês padrão = próximo, KPIs, tabela, avisos, Excel e PDF); campo "Dias em home office" (seg a sex) no vínculo de quem é híbrido; admissão, desligamento e férias no mês viram avisos (não alteram o valor).
- Validação: novembro/2026 dá 19 dias úteis (feriados 02/11 e 20/11), batendo com os R$ 190 a R$ 10/dia pagos de auxílio home office em nov/2026.
- Arquivos: supabase/migrations/2026-12-14-rh-home-office-dias.sql (NÃO executada); src/beneficios-mensal.js; api/index.js; public/app.js; scripts/2026-12-14_beneficios_mensal_aplicar.js, 2026-12-14_testa_beneficios_mensal.js.
- Estado: commitado localmente, NÃO publicado: salvar um vínculo passaria a gravar a coluna nova e quebraria sem a migração. Ordem: migração (aditiva) e depois push.
- Pendentes: autorização da migração; push; teste em produção; Marcelo marcar os dias de home office de quem é híbrido.

### 2026-12-14 (continuação) — migração dos dias de home office executada
- Autorizada pelo Marcelo ("Sim, pode rodar"). Executada no SQL Editor do Supabase (produção) via Chrome (MCP do Supabase indisponível): ALTER TABLE erp_rh_vinculos ADD COLUMN IF NOT EXISTS home_office_dias text; resposta "Success". Em seguida, push do código.

### 2026-12-14 (ajuste) — regras do Pagamento do mês definidas pelo Marcelo
- Externo = home office (auxílio em todos os dias úteis); regime de confiança não recebe o auxílio nos modelos home office e externo (sem aviso quando não há valor cadastrado; aviso se houver); híbrido segue pelos dias fixos marcados no vínculo (a preencher pelo Marcelo). Motivo: em janeiro/2027 o home office saiu subestimado (R$ 200) porque 12 externos ficavam de fora.
- Arquivos: src/beneficios-mensal.js, public/app.js, scripts/2026-12-14_testa_beneficios_mensal.js, scripts/2026-12-14_beneficios_mensal_regras_v2.js.
- Pendente: o regime de confiança no modelo híbrido foi deixado sem exclusão (não informado); confirmar com o Marcelo.

## 2026-12-14 — Benefícios: valores sempre da aba Benefícios e pré-preenchimento do vínculo
- Solicitante: Marcelo. Objetivo: puxar sempre o valor cadastrado do benefício na aba Benefícios e pré-preencher no vínculo, conforme o modelo de trabalho.
- Ações: src/beneficios-mensal.js (valoresDoCatalogo, aplicarCatalogo); /api/rh/beneficios/mensal usa o catálogo (VR = benefício ativo de alimentação por dia; home office = benefício ativo por dia com "home office" no nome) e informa o que o vínculo tinha; GET /api/rh/beneficios/valores-dia; formulário do vínculo preenche VR e home office ao trocar modelo/regime (e na admissão nova): presencial e (home office/externo em regime de confiança) ficam sem auxílio home office.
- Decisão: sem migração e sem alterar vínculos existentes (o cálculo ignora o valor digitado no vínculo; o do vínculo aparece só na memória de cálculo). Catálogo hoje: Flash Benefícios R$ 33/dia e Auxílio Home-Office R$ 10/dia; 17 vínculos têm VR de R$ 31 no cadastro, agora divergentes (o cálculo usa R$ 33).
- Arquivos: src/beneficios-mensal.js, api/index.js, public/app.js, scripts/2026-12-14_beneficios_catalogo_aplicar.js, 2026-12-14_beneficios_catalogo_correcao_nota.js, 2026-12-14_testa_beneficios_mensal.js.
- Erro: nota do card com interpolação em template literal inválida, corrigida antes de publicar.
- Pendente: Marcelo decidir se os vínculos com R$ 31 devem ser atualizados para R$ 33 (ou se o 31 é intencional); atualizar em massa só com autorização.

### 2026-12-14 (ajuste) — avisos de home office olham o vínculo, não o catálogo
- Em produção, com o valor do catálogo para todos, os avisos subiram de 3 para 10 pessoas (falso alarme). Agora "tem valor de home office mas o modelo/regime não recebe" compara só com o digitado no vínculo. Script: scripts/2026-12-14_beneficios_catalogo_avisos.js.

### 2026-12-14 (dados) — VR dos vínculos de R$ 31 para R$ 33
- Autorizado pelo Marcelo ("Sim, pode atualizar para 33"; o R$ 31 era anterior ao ajuste). Via PUT /api/rh/vinculos/:id (só vr_dia), 17 vínculos (ids 6, 8, 20, 10, 5, 4, 12, 13, 14, 18, 3, 26, 15, 1, 16, 19, 21), todos "ok". Conferência: 0 vínculos com R$ 31 e 0 divergentes do catálogo; total de jan/2027 inalterado (R$ 18.640, pois o cálculo já usava o catálogo). Script/registro: scripts/2026-12-14_vr_31_para_33.js.

## 2026-12-14 — Pagamento do mês: aviso com a conta dos dias úteis e os feriados
- Solicitante: Marcelo (achava 21 dias úteis em dezembro/2026 e queria ver quais feriados contam). Conferência: dez/2026 = 31 dias − 8 sábados/domingos = 23 dias de semana − 1 feriado (Natal, sexta 25/12, já descontado do VR e do home office) = 22. Os 21 dele provavelmente descontam 24/12 ou 31/12, que não são feriado nacional.
- Ações: aviso acima dos indicadores com a conta e a lista de feriados nacionais (com nome e dia da semana, e os que caem em fim de semana); feriados com nome também no PDF/Excel. Arquivos: src/beneficios-mensal.js, public/app.js, public/styles.css, scripts/2026-12-14_beneficios_aviso_dias_uteis.js, scripts/2026-12-14_testa_beneficios_mensal.js.
- Pendente: Marcelo confirmar se 24/12 e/ou 31/12 devem ser descontados (ponto facultativo/recesso).

## 2026-12-14 — Pagamento do mês: vale-transporte
- Solicitante: Marcelo. Objetivo: incluir o vale-transporte de quem o recebe. Decisões (perguntadas): valor por dia em cada vínculo; pago só nos dias presenciais (presencial = todos os dias úteis; híbrido = dias úteis fora do home office; home office e externo = nenhum); mostrar o desconto do colaborador (até 6% do salário base, limitado ao VT) e o líquido da empresa.
- Ações: coluna vt_dia no vínculo (campo "Vale-transporte/dia", habilitado só com "Deseja receber"; restrito a quem vê remuneração); cálculo em src/beneficios-mensal.js; colunas Dias VT e Vale-transporte na tela, PDF e Excel; indicador com desconto e líquido; avisos (quer VT sem valor, VT em modelo sem dia presencial, valor com opção diferente de "sim", sem salário).
- Arquivos: supabase/migrations/2026-12-14-rh-vt-dia.sql (NÃO executada); src/beneficios-mensal.js; api/index.js; public/app.js; scripts/2026-12-14_vale_transporte_aplicar.js, 2026-12-14_testa_beneficios_mensal.js.
- Estado: commitado localmente, NÃO publicado (salvar vínculo gravaria a coluna nova). Ordem: migração e depois push.
- Observação: o desconto de 6% usa o salário base cheio, sem proporcional de dias.
- Pendente: autorização da migração; push; teste em produção; Marcelo preencher o valor/dia do VT de cada colaborador.

### 2026-12-14 (continuação) — migração do vale-transporte executada
- Autorizada pelo Marcelo ("Sim, pode rodar"). Executada no SQL Editor do Supabase (produção) via Chrome: ALTER TABLE erp_rh_vinculos ADD COLUMN IF NOT EXISTS vt_dia numeric(10,2); resposta "Success". Em seguida, push do código.

## 2026-12-14 — Permissão "RH · benefícios" (para a Larissa ver e pagar benefícios sem ver salário)
- Solicitante: Marcelo. Causa: a Larissa tem RH (edita) e RH sensível (vê), mas não "RH · remuneração e benefícios", que travava valores de benefício e o Pagamento do mês. Decisão do Marcelo: liberar só benefícios.
- Ações: nova permissão fina rh_beneficios (guardada em JSON, sem migração; aparece na tela de usuários em "Dentro de Recursos Humanos"). Libera: valores do catálogo da aba Benefícios, GET /api/rh/beneficios/mensal e /valores-dia, e ver/editar vr_dia, home_office_dia e vt_dia no vínculo. NÃO libera salário nem periculosidade. Para quem só tem benefícios, o desconto de 6% do VT e o líquido da empresa não são enviados (o desconto ÷ 0,06 revelaria o salário), nem o aviso de salário ausente.
- Arquivos: api/index.js, public/app.js, scripts/2026-12-14_permissao_rh_beneficios_aplicar.js, scripts/2026-12-14_testa_beneficios_mensal.js.
- Pendente: Marcelo marcar "RH · benefícios: Vê" no usuário da Larissa (permissão é decisão dele; não alterei); teste real com o login dela.

### 2026-12-14 — confirmações do Marcelo
- Arquivo "Dados bancários" do lote Santander: aceito pelo banco, "veio perfeito" (os rótulos de tipo de conta, antes não confirmados, estão corretos). Importação do comprovante de férias (PDF do Fabricio) e da planilha de vendas: funcionaram. Leticia confirmada como gestora do Taylor. Anexos no Supabase: decisão de manter e esperar (risco de restrição a partir de 23/12/2026; reconsultar o tamanho do banco antes).

## 2026-12-14 — Escala de sobreaviso dos técnicos de campo
- Solicitante: Marcelo. Contexto: técnicos de campo passam à escala 5x2 e ficam de sobreaviso em fins de semana alternados; os dias de sobreaviso devem pagar VR e home office. Decisões (perguntadas): registro por calendário por pessoa com preenchimento em lote; paga VR e home office (sem vale-transporte).
- Ações: tabela erp_rh_sobreaviso (vínculo + data); GET/PUT /api/rh/sobreaviso (exige "RH · benefícios" e edição de RH; só aceita sábados, domingos e feriados nacionais; substitui o mês das pessoas enviadas); tela "Escala de sobreaviso" (matriz pessoa × dias não úteis, atalhos Sábados/Domingos/Limpar, padrão só campo/externos com opção de mostrar todos); cálculo soma 1 dia de VR e 1 de home office por dia marcado, com coluna "Sobreaviso" na tela, PDF e Excel e memória de cálculo; dia útil marcado gera aviso e não soma duas vezes.
- Arquivos: supabase/migrations/2026-12-14-rh-sobreaviso.sql (NÃO executada); src/beneficios-mensal.js; api/index.js; public/app.js; scripts/2026-12-14_sobreaviso_aplicar.js, 2026-12-14_sobreaviso_correcao_seletor.js, 2026-12-14_testa_beneficios_mensal.js.
- Estado: commitado localmente, NÃO publicado (o Pagamento do mês passaria a ler a tabela nova). Ordem: migração e depois push.
- Pendente: autorização da migração; push; teste em produção; Marcelo lançar a escala dos técnicos.

### 2026-12-14 (continuação) — migração do sobreaviso executada
- Autorizada pelo Marcelo ("Sim, pode rodar"). Executada no SQL Editor do Supabase (produção) via Chrome: CREATE TABLE IF NOT EXISTS erp_rh_sobreaviso + índice por data; resposta "Success". O Supabase perguntou sobre RLS; escolhido "Run without RLS" (o comando autorizado, igual às demais tabelas do ERP, cujo acesso é pelo servidor). Em seguida, push do código.
- Pendente (decisão do Marcelo, opcional): ativar RLS nas tabelas do ERP como endurecimento geral, não só nesta.

### 2026-12-14 (ajuste) — modal da Escala de sobreaviso mais largo
- Pedido do Marcelo: expandir a tela da escala para os lados, sem quebrar informação (botões de lote cortados, nome em várias linhas). Modal passa a xwide (até 1500px / 96% da tela), nome e botões sem quebra, checkboxes compactos. Arquivos: public/app.js, public/styles.css, scripts/2026-12-14_sobreaviso_modal_largo.js. Verificação visual em produção pendente (sessão do Chrome do agente expirada; precisa do login do Marcelo).

### 2026-12-14 (ajuste) — texto da aba Benefícios na largura total
- Pedido do Marcelo: o texto de introdução da aba Benefícios quebrava cedo; passa a acompanhar a largura (flex:1, sem max-width de 1100px; botão "+ Novo benefício" à direita; em telas estreitas volta a quebrar). Arquivos: public/app.js, public/styles.css, scripts/2026-12-14_beneficios_texto_largura.js.

## 2026-12-15 — Suprimentos: saída como presente / brinde a funcionário
- Solicitante: Marcelo. Objetivo: registrar corretamente as saídas de estoque entregues como presente/brinde (boas-vindas e similares), separadas dos envios de uso/custódia.
- Decisão: em vez de nova origem de movimento (exigiria reescrever editar/excluir/lista), o envio ganha o campo "Tipo de saída" (envio para uso × presente/brinde) e a "Ocasião" (Boas-vindas, Aniversário, Reconhecimento / premiação, Datas comemorativas, Outro). Brinde: só material de consumo; baixa definitiva no estoque, status entregue, sem custódia, sem devolução e sem termo; fora do indicador "em custódia" e da trava de exclusão de item.
- Ações: colunas finalidade e motivo_brinde em erp_estoque_movimentos; POST /api/suprimentos/envios valida e grava; lista mostra selo "🎁 Brinde" com a ocasião, filtro "Brinde" e detalhe com a ocasião.
- Arquivos: supabase/migrations/2026-12-15-suprimentos-brinde.sql (NÃO executada); api/index.js; public/app.js; scripts/2026-12-15_suprimentos_brinde_aplicar.js.
- Estado: commitado localmente, NÃO publicado (o resumo passaria a ler a coluna nova). Ordem: migração e depois push.
- Pendente: autorização da migração; push; teste em produção.

### 2026-12-15 (continuação) — migração do brinde executada
- Autorizada pelo Marcelo ("Sim, pode rodar"). Executada no SQL Editor do Supabase (produção) via Chrome: ALTER TABLE erp_estoque_movimentos ADD COLUMN IF NOT EXISTS finalidade text, ADD COLUMN IF NOT EXISTS motivo_brinde text; resposta "Success". Em seguida, push do código.

## 2026-12-15 — Contas a Pagar: lançamento recorrente (Repetir todo mês)
- **Solicitante:** Marcelo (admin).
- **Objetivo:** lançar de uma vez o contas a pagar de 2027 para contas fixas (salários, aluguel, contabilidade), dentro do "Novo título".
- **Ações:** checkbox "Repetir todo mês" no formulário Novo título a pagar (só na criação): quantidade de 2 a 36 lançamentos, ajuste para fim de semana/feriado (manter / dia útil anterior / próximo dia útil) e mês na descrição ("Aluguel – jan/2027"). Prévia com período e total. O servidor cria a série inteira; dia 31 vira último dia do mês curto; linha digitável do boleto só no 1º título. Auditoria registra a série em uma linha. Sem migração (usa as mesmas colunas).
- **Arquivos:** src/recorrencia-titulos.js (novo, lógica pura); api/index.js (POST /api/payables); public/app.js (formPagar); public/styles.css (.p-rep-box).
- **Scripts:** scripts/2026-12-15_testa_recorrencia_titulos.js (teste, OK), scripts/2026-12-15_pagar_recorrencia_aplicar.js + blocos _api/_form/_salvar/_previa.txt.
- **Decisões:** gerar tudo no servidor em uma chamada (evita série pela metade por falha de rede); feriados nacionais da mesma base do RH (não inclui municipais/estaduais).
- **Pendentes:** Marcelo conferir a 1ª série real (a criação de série não foi testada em produção para não gerar títulos de teste); anexos/aprovação continuam por título.

## 2026-12-15 — Novo título a pagar: modal mais largo
- **Solicitante:** Marcelo. **Objetivo:** textos do bloco "Repetir todo mês" quebravam/cortavam no modal estreito.
- **Ações:** modal de novo título passa a 900px (opção wide, só na criação); rótulos do bloco sem quebra. **Arquivos:** public/app.js, public/styles.css. **Script:** scripts/2026-12-15_pagar_recorrencia_modal_largo.js.
- **Pendentes:** Marcelo conferir visualmente.

## 2026-12-15 — Viáticos: caução da locadora no aluguel de carro e no Direcionador
- **Solicitante:** Marcelo. **Objetivo:** campo apartado para o colaborador informar o caução cobrado pela locadora, discriminado no resumo e na OT.
- **Ações:** campo "Caução da locadora (R$)" em cada aluguel (etapa 3); soma no total solicitado em categoria própria "Caução (locadora)" (decisão do Marcelo: somar no total) com memória de cálculo, linha no resumo, coluna na tabela do resumo e no PDF da OT; categoria também disponível na prestação de contas (despesas). Direcionador de mobilidade (BETA): campo apartado só informativo (decisão: não altera custo nem opção indicada), exibido no resultado, no retrato salvo, na tela "Ver" da OT e no PDF.
- **Arquivos:** public/app.js, public/via-direcionador.js, api/index.js (cálculo por categoria no servidor e lista de categorias de despesa). Sem migração (valor no JSON transporte_detalhes).
- **Script:** scripts/2026-12-15_viaticos_caucao_aplicar.js.
- **Pendentes:** conferir em uma solicitação real; OTs antigas não têm caução. Estorno/devolução do caução na prestação de contas segue manual (lançar a despesa na categoria Caução).

## 2026-12-15 — Viáticos: cargo e Tier acompanham as promoções do RH
- **Solicitante:** Marcelo. **Objetivo:** cargo de Marcelo e Diego em Viáticos > Configurações não mudou após a promoção; o sistema deve entender as movimentações e alocar corretamente.
- **Causa:** o cargo de viáticos (erp_colaboradores.cargo) é independente do cargo do vínculo no RH; a movimentação de carreira só atualizava o vínculo. O Tier (A/B, define a TUD) também era manual.
- **Decisões (Marcelo):** campo opcional "Tier de viáticos" na movimentação (Tier muda na vigência); sincronizar o cargo de todos os ativos com o RH (com lista antes de confirmar).
- **Ações (código pronto, NÃO publicado até a migração rodar):** movimentação aplicada atualiza cargo (e Tier) em viáticos; editar cargo no vínculo e admitir também sincronizam; botão "Sincronizar cargos com o RH" em Viáticos > Configurações (prévia + confirmação); a aplicação de movimentações agendadas também dispara ao abrir telas de viáticos; histórico mostra o Tier.
- **Arquivos:** api/index.js, public/app.js, supabase/migrations/2026-12-15-rh-movimentacao-tier.sql (tier_novo, tier_anterior em erp_rh_movimentacoes).
- **Scripts:** scripts/2026-12-15_viaticos_cargo_rh_aplicar.js + blocos _helper.txt e _endpoints.txt.
- **Pendentes:** autorização e execução da migração; publicar; Marcelo clicar em "Sincronizar cargos com o RH" e definir o Tier de Marcelo e Diego (Registrar movimentação ou Editar colaborador).

## 2026-12-15 — Migração do Tier de movimentações executada e código publicado
- **Solicitante:** Marcelo ("Sim, pode rodar"). Migração supabase/migrations/2026-12-15-rh-movimentacao-tier.sql executada no SQL Editor (navegador interno, Marcelo logou na aba): `Success. No rows returned`; conferidas as colunas tier_novo e tier_anterior em erp_rh_movimentacoes (2 linhas).
- **Ação:** código de cargo/Tier de viáticos acompanhando o RH publicado em seguida. **Pendentes:** Marcelo usar "Sincronizar cargos com o RH" e definir o Tier dele e do Diego.

## 2026-12-15 — Viáticos: tile único "Carro" abre o Direcionador de mobilidade (beta)
- **Solicitante:** Marcelo. **Objetivo:** na etapa Transporte, "Aluguel de Carro" e "Carro Próprio" viram "Carro"; ao marcar, abre o Direcionador; só avança com diária + evidência + caução, ou "Sem carro disponível" + evidência de indisponibilidade em caixa própria.
- **Decisões (Marcelo):** vale só para o super admin por enquanto (demais colaboradores mantêm os dois tiles); escolha automática pela opção mais barata; com avião/ônibus/táxi marcados, o carro próprio não combina e é aplicado o carro locado.
- **Ações:** tile "Carro" (+ checkboxes ocultos de aluguel/próprio para a lógica existente); Direcionador só aparece com Carro marcado; botão "Usar a opção indicada" removido (aplicação automática, com aviso da opção aplicada e de documentação/combinação); diária, nº de dias e caução alimentam o aluguel quando o locado é a opção; campos obrigatórios com validação ao Avançar; "sem carro" esconde diária/caução e pede a evidência de indisponibilidade (a evidência é zerada ao alternar).
- **Arquivos:** public/via-direcionador.js, public/app.js (viaWizStep3). Sem migração.
- **Scripts:** scripts/2026-12-15_viaticos_carro_unico_aplicar.js + scripts/2026-12-15_viaticos_carro_unico_funcoes.txt. Verificação existente scripts/2026-11-18_verifica_direcionador_mobilidade.js: OK.
- **Pendentes:** NÃO testado na tela (Chrome desconectado); Marcelo conferir o fluxo (carro locado, sem carro, avião + carro, desmarcar Carro). Caução 0,00 é aceito (campo só não pode ficar vazio).

## 2026-12-15 — Viáticos (beta): diária, nº de diárias e caução do aluguel travados
- **Solicitante:** Marcelo. **Objetivo:** ao cair em "Aluguel de Carro" pelo tile Carro, os 3 dados vêm do Direcionador e a pessoa não pode alterá-los.
- **Ações:** no modo Carro (beta) os campos diária, nº de diárias e caução ficam somente leitura (fundo cinza, tooltip e aviso); botões de adicionar/remover aluguel somem (um único aluguel alimentado pelo Direcionador). Fora do beta nada muda.
- **Arquivos:** public/app.js, public/styles.css. **Script:** scripts/2026-12-15_viaticos_aluguel_travado_aplicar.js.
- **Pendentes:** Marcelo conferir na tela (não testado: Chrome desconectado).

## 2026-12-15 — Aluguel de carro: layout do campo de caução
- **Solicitante:** Marcelo (título quebrado e texto largo). **Ação:** caução na mesma linha de locadora, diária e nº de diárias (título curto "🔒 Caução (R$)", sem quebra) e uma nota curta única abaixo. **Arquivos:** public/app.js, public/styles.css. **Script:** scripts/2026-12-15_viaticos_aluguel_caucao_layout.js. **Pendentes:** Marcelo conferir na tela.

## 2026-12-16 — Orçamento Anual: exportações com análises BP × gastos
- **Solicitante:** Marcelo (admin).
- **Objetivo:** corrigir a quebra dos números nas colunas Total do PDF (grade mensal) e incluir mais análises no PDF e no Excel, principalmente previsto no BP × gastos.
- **Ações:** módulo puro `public/orcamento-extra.js` (despesa × BP: teto, % do BP, folga/excesso, por categoria e mês a mês; previsto × realizado por categoria/mês com projeção de fechamento e % sobre vendas realizadas; orçado × realizado do ano anterior). PDF: grade sem "R$" nas células, colunas ajustadas (`cellWidth: 'wrap'`), título "valores em R$"; seções novas no Resumo e no Completo. Excel: bloco BP no Resumo e abas "Despesas x BP", "Previsto x Realizado", "Ano anterior" (completo). Alertas novos entram nas Observações.
- **Arquivos:** public/orcamento-extra.js (novo), public/app.js, public/index.html. Scripts: scripts/2026-12-16_orcamento_extra_aplicar.js (+ _pdf.txt, _excel.txt), scripts/2026-12-16_testa_orcamento_extra.js, scripts/2026-12-16_testa_orcamento_extra_render.js.
- **Decisões:** teto mensal = teto anual ÷ 12 (BP é anual); realizado = mesma base da tela Orçado × Realizado; sem migração.
- **Erros/limitações:** não verificado visualmente (Chrome desconectado); testes com doc/planilha simulados passaram.
- **Pendentes:** Marcelo conferir o PDF/Excel exportados.

## 2026-12-16 — Orçamento PDF: correção do sinal de menos
- **Solicitante:** Marcelo. **Objetivo:** valores com sinal negativo/diferença saíam como `"R$ ...` no PDF.
- **Causa:** o sinal "−" (U+2212) não existe na fonte Helvetica do jsPDF. **Ação:** trocado por "-" no trecho orcExtraPdf (script scripts/2026-12-16_orcamento_pdf_sinal_menos.js). Arquivo: public/app.js.
- **Pendente:** Marcelo reexportar e conferir.

## 2026-12-16 — Orçamento: destaque da análise Despesas × BP (PDF e Excel)
- **Solicitante:** Marcelo. **Objetivo:** dar corpo e destaque à análise despesas × Business Plan, de extrema importância para a empresa.
- **Ações:** PDF (Resumo e Completo): painel de abertura na 1ª página — faixa "ANÁLISE-CHAVE" com selo da situação, 4 cartões (vendas BP, teto, despesa orçada, excesso/folga), medidor despesa × meta, veredito (quanto cortar ou vendas necessárias), tabela por categoria (% do BP, % do teto, meta proporcional, reduzir p/ caber, barra de peso), mês a mês com barras × teto, e sensibilidade da meta (6–10%). Excel: aba "Despesas x BP" passa a ser a primeira, com selo colorido, cartões, indicadores, categorias e meses com barras e cenários de meta. Módulo orcamento-extra.js ganhou cortePct, vendasNecessarias, cenarios e meta proporcional por categoria.
- **Arquivos:** public/app.js, public/orcamento-extra.js. Scripts: scripts/2026-12-16_orcamento_bp_destaque_{modulo,aplicar}.js, _pdf.txt, _excel.txt; testes atualizados (testa_orcamento_extra*.js).
- **Decisões:** meta proporcional = orçado × (teto ÷ despesa orçada), corte linear; BP sai do bloco genérico e vira abertura.
- **Limitações:** não conferido visualmente (Chrome desconectado); testes com doc/planilha simulados passaram.
- **Pendentes:** Marcelo reexportar e conferir o layout.

## 2026-12-16 — Orçamento PDF: painel BP mais suave e sem vazio
- **Solicitante:** Marcelo. **Objetivo:** cores menos fortes, texto do veredito vazando da caixa e espaço em branco na 1ª página.
- **Ações/causas:** cores em tons claros (faixa, selo, cartão de excesso, medidor, barras); texto era medido com fonte diferente da usada ao escrever (agora medido em normal 8,5 com margem); painel compactado e tabela de cenários movida para logo após o veredito, e limite de quebra de página reduzido (a seção ia inteira para a página 2 deixando vazio).
- **Arquivos:** public/app.js; scripts/2026-12-16_orcamento_bp_destaque_suaviza.js (+ atualiza _pdf.txt).
- **Pendente:** Marcelo reexportar e conferir (não verificado visualmente).

## 2026-12-16 — Orçamento Excel: aba BP revisada
- **Solicitante:** Marcelo ("o Excel não está saindo conforme falamos"). **Ações:** gerado o Excel de verdade com ExcelJS num teste (scripts/2026-12-16_testa_orcamento_excel_real.js) — abas e conteúdo ok; "Previsto x Realizado" passa a sair também no Resumo; removido painel congelado com ySplit 0; cores da aba "Despesas x BP" suavizadas como no PDF (scripts/2026-12-16_orcamento_excel_resumo_extras.js e _bp_suaviza.js). Arquivo: public/app.js.
- **Pendente:** entender com Marcelo o que ainda diverge (aguardando descrição/print); não conferido visualmente.

## 2026-12-16 — Orçamento: Excel igual ao PDF + análise detalhada de Viáticos
- **Solicitante:** Marcelo. **Objetivo:** Excel com as mesmas análises do PDF; incluir análise detalhada de Viáticos em ambos.
- **Ações:** Resumo do Excel ganhou as tabelas "Receitas orçadas" e "Despesas orçadas" (total, %, média, meses com valor, maior mês) como no PDF e as notas explicativas nas abas BP e Previsto × Realizado. Nova análise de Viáticos (módulo orcamento-extra.js: viaticosAnalise): indicadores (orçado, peso na despesa, % do BP e do teto, realizado, execução, projeção, % sobre vendas realizadas, comprovado/reembolsado/aguardando comprovação), por categoria de despesa de viagem (usa o detalhamento do orçamento), mês a mês e grade mensal do realizado — no PDF (Resumo e Completo) e na aba "Viáticos" do Excel. Fonte: /api/budgets/:ano/subs + /api/reports/actuals.
- **Arquivos:** public/app.js, public/orcamento-extra.js. Scripts: scripts/2026-12-16_orcamento_excel_igual_pdf.js, _orcamento_viaticos_{modulo,aplicar}.js, _viaticos_pdf.txt, _viaticos_excel.txt, _testa_orcamento_excel_real.js (gera xlsx com ExcelJS real), testes atualizados.
- **Limitações:** não conferido visualmente (Chrome desconectado); testes com ExcelJS real e jsPDF simulado passaram.
- **Pendente:** Marcelo reexportar e conferir.

## 2026-12-16 — CORREÇÃO: aba BP do Excel do Orçamento não saía
- **Solicitante:** Marcelo ("onde está a análise do BP no Excel?"). **Causa:** erro meu — a chamada `orcBpExcelAba` foi inserida na função do Excel do **Fechamento de Viáticos** (primeira ocorrência do comentário "Aba 1: Resumo"), não em `exportOrcamentoExcel`. Efeito: o Excel do Orçamento não tinha a aba do BP e o Excel de Fechamento de Viáticos falhava ("a is not defined") desde a publicação 24819dc até esta correção.
- **Ação:** removida do Fechamento de Viáticos e colocada em exportOrcamentoExcel (scripts/2026-12-16_orcamento_excel_bp_aba_local_correto.js). Novo teste de ponta a ponta com ExcelJS real (scripts/2026-12-16_testa_orcamento_excel_fluxo.js): abas na ordem Despesas x BP, Resumo, …, no Resumo e no Completo. Arquivo: public/app.js.
- **Lição:** ao inserir por âncora de texto, conferir que a ocorrência está na função certa; o teste anterior chamava a aba diretamente e não pegou isso.
- **Pendente:** Marcelo conferir o Excel do Orçamento e, por precaução, o Excel do Fechamento de Viáticos.

## 2026-12-16 — Viáticos: categoria × mês e % sobre o mês (PDF e Excel)
- **Solicitante:** Marcelo. **Objetivo:** análise de categoria × mês com a participação (%) sobre o total do mês.
- **Ações:** além da grade de valores (agora também no Resumo do PDF), nova grade "Participação de cada categoria no total do mês" (cada coluna soma 100%, coluna Ano incluída), no PDF e na aba Viáticos do Excel (% como número formatado); linhas sem realizado (ex.: "Orçado sem detalhamento") saem das grades.
- **Arquivos:** public/app.js. Scripts: scripts/2026-12-16_orcamento_viaticos_categoria_mes_pct.js e _viaticos_grade_so_com_realizado.js.
- **Limitações:** não conferido visualmente; testado com ExcelJS real (valores lidos de volta) e jsPDF simulado.

## 2026-12-16 — Viáticos: categoria × mês do ORÇADO (ano sem realizado)
- **Solicitante:** Marcelo (print do Excel 2027: "não saiu a análise das categorias mês a mês"). **Causa:** as grades categoria × mês e % sobre o mês só existiam para o realizado; em 2027 não há realizado, então nada aparecia.
- **Ação:** o módulo passou a guardar o orçado por mês de cada categoria (orcMeses, incluindo "Orçado sem detalhamento" por diferença) e PDF/Excel ganharam "Orçado de Viáticos por categoria e mês" e "Orçado: participação de cada categoria no total do mês (%)" — sempre, com 12 meses; as grades do realizado seguem quando há realizado. Arquivos: public/orcamento-extra.js, public/app.js; script scripts/2026-12-16_orcamento_viaticos_orcado_categoria_mes.js.
- **Limitações:** não conferido visualmente; Excel lido de volta com ExcelJS real.

## 2026-12-17 — Contas a Pagar: filtro pelo status da linha
- **Solicitante:** Marcelo. **Problema:** a aba "Pendentes" trazia tudo que ainda não foi baixado (inclui "Enviado à tesouraria" e vencidos), não só o selo "Pendente".
- **Ação:** nova opção de filtro `pendsel` (status pendente, não enviado à tesouraria e no prazo = exatamente o selo "Pendente"). Visual Novo: abas Todos · Em aberto · Pendentes · Enviados · Vencidos · Pagos (a antiga "Pendentes" virou "Em aberto"); Clássico: select com "Em aberto (não baixados)" e "Pendentes (selo Pendente)". Contas a Receber inalterado. Arquivos: public/app.js, public/tema-listas.js; script scripts/2026-12-17_pagar_filtro_status_pendente.js.
- **Limitações:** não conferido visualmente (Chrome desconectado); sintaxe validada.

## 2026-12-17 — Contas a Pagar/Receber: números das abas conforme os filtros
- **Solicitante:** Marcelo ("a numeração deve refletir o que está filtrado, não o geral"). **Ação:** o draw de renderPagar/renderReceber passou a usar `passa(r, status)`; calcula a contagem de cada aba aplicando busca, categoria, centro de custo e datas (cada aba com o seu status) e avisa o visual Novo (`proagro:contagens`), que atualiza os números. Cartões de resumo do topo seguem com o total geral. Arquivos: public/app.js, public/tema-listas.js; script scripts/2026-12-17_pagar_abas_contagem_filtrada.js.
- **Limitações:** não conferido visualmente; sintaxe validada.

## 2026-12-18 — Orçamento: colunas removidas do BP mês a mês e fim da curva ABC
- **Solicitante:** Marcelo (ajustes antes de enviar o relatório). **Ações:** removidas as colunas "Teto do mês" e "% do BP do mês" da tabela mês a mês do BP (PDF e Excel); removida a curva ABC (seção do PDF completo, aba "Curva ABC" do Excel completo e do Excel simples) e a menção na descrição da opção "Análise completa". Ficou a observação "N categorias concentram 80% da despesa", que vem do cálculo e não depende da seção.
- **Arquivos:** public/app.js; script scripts/2026-12-18_orcamento_remove_colunas_e_curva_abc.js. Testes de render e de fluxo do Excel (ExcelJS real) passaram: abas sem Curva ABC.
- **Limitações:** não conferido visualmente.

## 2026-12-21 — Viáticos: desfazer decisão de excesso da TUD (OT 229)
- **Solicitante:** Marcelo (aprovou sem querer dois excessos de alimentação — 15/12 e 18/12 — na OT 229). **Motivo de não mexer direto no banco:** sem acesso ao Supabase nesta sessão (pane deslogado; não autentico por ninguém) e não havia rota para voltar uma decisão.
- **Ação:** a rota `excesso-status` aceita `status: 'pendente'` (remove a decisão e o valor guardado; só admin; auditado como "Desfez a decisão sobre o excesso…"); na tela da OT, cada excesso aprovado/reprovado ganha o botão "Desfazer" (só quem não está em somente leitura). Arquivos: api/index.js, public/app.js; script scripts/2026-12-21_viaticos_desfazer_decisao_excesso.js.
- **Pendente:** Marcelo clicar em "Desfazer" nos dois excessos da OT 229 após o deploy; não conferido visualmente.

## 2026-12-21 — Contas a Pagar: ordem por descrição e fornecedor
- **Solicitante:** Marcelo. **Ação:** GET /api/payables passa a ordenar por vencimento, descrição, fornecedor (alfabético) e id; títulos de mesma descrição e data ficam juntos, por fornecedor. Antes só ordenava por vencimento (empates sem ordem definida). Arquivo: api/index.js; script scripts/2026-12-21_pagar_ordem_descricao_fornecedor.js. Sem migração.
- **Limitações:** não conferido visualmente.

## 2026-12-21 — Contas a Receber: ordem por descrição e cliente
- Solicitante: Marcelo. Objetivo: mesma regra de Contas a Pagar (mesma descrição agrupada, em ordem alfabética) na lista de Contas a Receber.
- Ações: GET /api/receivables passa a ordenar por vencimento, descrição, cliente (client_name) e id.
- Arquivos: api/index.js; scripts/2026-12-21_receber_ordem_descricao_cliente.js.
- Decisões: vencimento segue como critério principal; id desempata para a ordem ser estável.
- Erros: nenhum. Sem verificação visual. Pendentes: Marcelo conferir após o deploy.

## 2026-12-22 — Orçamento Anual: exportação em PT-BR ou ES-MX
- Solicitante: Marcelo. Objetivo: ao exportar (Resumo ou Análise completa, Excel ou PDF), perguntar o idioma: Português (PT-BR) ou Español (ES-MX).
- Ações: novo módulo public/orcamento-idioma.js traduz na saída (PDF: envolve text/getTextWidth/splitTextToSize/autoTable do jsPDF; Excel: percorre células e nomes das abas antes de gravar). Inclui troca de separadores numéricos (1.234,56 → 1,234.56) e arquivos com sufixo _es. Modal de formato ganhou a escolha de idioma (lembra a última). gerarOrcamentoRelatorio define window.ORC_IDIOMA e volta a 'pt' no finally.
- Arquivos: public/orcamento-idioma.js (novo), public/app.js, public/index.html; scripts/2026-12-22_orcamento_idioma_aplicar.js, scripts/2026-12-22_testa_orcamento_idioma.js.
- Decisões: tradução na saída (dicionário + padrões de frase) em vez de duplicar o código de montagem; moeda segue em R$; nomes de categorias/centros de custo digitados só são traduzidos se estiverem no dicionário (FRAGMENTOS), os demais saem como cadastrados.
- Testes: tradutor (unidade, idempotência), PDF com relatorioPDF/export reais e doc simulado, Excel real relido; varredura de sobras de português = 0. Sem verificação visual (Chrome desconectado).
- Pendentes: Marcelo conferir o texto em espanhol e indicar ajustes de vocabulário; completar o dicionário com os nomes reais de categorias/centros de custo.

## 2026-12-22 — Idioma PT-BR / ES-MX em todos os relatórios exportáveis
- Solicitante: Marcelo. Objetivo: estender a escolha de idioma a todos os relatórios exportáveis da plataforma.
- Ações: public/orcamento-idioma.js ganhou `executa/registra` (pergunta o idioma em modal e traduz durante a exportação), tradução de SheetJS (XLSX.writeFile) e jsPDF (construtor interceptado, doc.save com sufixo _es), trava para o desenho interno do autoTable não retraduzir números, proteção da razão social/marca, e dicionário ampliado (Contas a Pagar, Fluxo de Caixa, Aporte, Conciliação, Viáticos, Orçado × Realizado, RH Benefícios, DRE). Exportações nomeadas foram registradas; as embutidas em telas (Pagar Excel/PDF, Fluxo Excel, seleção manual, DRE) usam `comIdiomaRel`. Excel via ExcelJS é traduzido antes de gravar; aporteBaixarPlanilha acrescenta _es.
- Arquivos: public/orcamento-idioma.js, public/app.js, public/tema-listas.js, public/tema-relatorios.js; scripts/2026-12-22_idioma_todos_aplicar.js, scripts/2026-12-22_idioma_todos_dicionario.txt, scripts/2026-12-22_idioma_todos_modulo.txt, scripts/2026-12-22_testa_orcamento_idioma.js (ampliado).
- Decisões: ficaram de fora documentos que não são relatórios (Termo de Responsabilidade, etiqueta de envio, PDFs de Custo Extra/Solicitação de Viáticos, contratos e Ficha do Colaborador) e CSVs (formato de máquina). exportPagarPDF não foi registrada (é usada com retorno de blob no pacote ZIP); a pergunta fica nos chamadores.
- Testes: unidades, frases novas, SheetJS simulado, fluxo da pergunta (cancelar/escolher/aninhado), PDF/Excel do Orçamento. Não testado em tela real (Chrome desconectado; jsPDF/SheetJS reais não disponíveis no Node).
- Pendentes: Marcelo conferir cada relatório em espanhol e apontar termos; completar vocabulário de categorias/centros de custo; decidir se Ficha do Colaborador e documentos entram.

## 2026-12-22 — RH: "Concluir admissão" não salvava o "Concluído em"
- Solicitante: Marcelo. Problema: ao concluir o onboarding de Taylor Bernardo Mondardo, aparecia "Há pendências. O onboarding ainda não foi concluído." mesmo com a data "Concluído em" preenchida na tela.
- Causa: a data só era gravada por Salvar ou ao avançar etapa; rhConcluir chamava /concluir direto, e o servidor lia a admissão sem a data (onboarding_concluido_em vazio).
- Ação: rhConcluir(id, etapa, colabId) grava o card (rhGravarCard) antes de concluir; botão passa etapa e colaborador.
- Arquivos: public/app.js; scripts/2026-12-22_rh_concluir_salva_card.js. Sem verificação visual. Pendente: Marcelo confirmar.

## 2026-12-22 — Viáticos: Importar CRLV e validar (licenciamento por estado e final de placa)
- Solicitante: Marcelo. Objetivo: importar o CRLV do colaborador, identificar placa/estado/exercício e validar a data limite de pagamento do licenciamento por final de placa em cada estado, com caixa de conferência e aprovação.
- Ações: (1) public/licenciamento.js: regra (CRLV do exercício E vale até o prazo limite de E+1 para UF+final; sem calendário só garante até 31/12/E; sem calendário e vencido o ano → "indeterminado", nunca "vencido" por chute), suporte a grupos de dois dígitos (PA) e leitura tolerante do texto do CRLV. (2) public/via-crlv.js: botão no cadastro do colaborador, leitura do PDF com pdf.js (CDN, carregado só no uso), caixa de conferência (dados editáveis, comparação com cadastro, prazo e fonte, aviso de baixa confiança, prazo manual), aprovação preenche placa/modelo/ano/validade, anexa o PDF e grava a linha de aprovação nas observações do veículo. (3) public/licenciamento-calendario.js gerado de pesquisa em fontes oficiais (3 agentes, 27 UFs): 22 UFs com dados 2026 e 8 com 2027 (ES, GO, MS, MT, PB, PR, RN, RS). Sem dados: AL, AM, AP, MA, PE, TO(2027) e demais anos.
- Arquivos: public/licenciamento.js, public/licenciamento-calendario.js, public/via-crlv.js, public/app.js, public/index.html; scripts/2026-12-22_crlv_aplicar.js, scripts/2026-12-22_licenciamento_gerar_calendario.js, scripts/2026-12-22_licenciamento_dados_a.json, _b.json, scripts/2026-12-22_testa_licenciamento.js.
- Decisões: sem migração (UF/exercício não são persistidos; a aprovação fica nas observações). Dados de baixa confiança ou ambíguos (AL, AM, AP, MA, PE) não foram incluídos. MG usa o prazo de pagamento da taxa (31/03); a exigência do CRLV na fiscalização é posterior (set–nov).
- Erros/limites: layout real do CRLV-e não testado (sem amostra); fotos/PDF escaneado exigem preenchimento manual; maioria dos calendários 2027 ainda não publicada. Sem verificação visual.
- Pendentes: amostra de CRLV para calibrar a leitura; atualizar o calendário em jan/2027 (rodar o gerador); decidir se persiste UF/exercício/aprovador (exige migração).

## 2026-12-22 — CRLV: leitura calibrada com documento real
- Solicitante: Marcelo (enviou um CRLV-e real para calibrar). Objetivo: ajustar a leitura ao layout real do CRLV-e (Senatran).
- Ações: reescrita de `extraiCRLV` em public/licenciamento.js (leitura por posição a partir da placa; modelo, UF/município, proprietário, alienação fiduciária, data de emissão). Teste com texto no layout real usando dados FICTÍCIOS e teste com o PDF real via pdf.js em Node (scripts/2026-12-22_testa_crlv_pdf_real.js, que não imprime CPF/nome).
- Resultado no PDF real: placa, RENAVAM, exercício, anos, modelo, UF e nome lidos corretamente; validade calculada pelo calendário do estado.
- Decisão: dados reais do documento NÃO vão para o repositório; testes usam valores fictícios (a placa real constava em um teste do commit bf55233 e foi substituída por placa fictícia).
- Arquivos: public/licenciamento.js, scripts/2026-12-22_testa_licenciamento.js, scripts/2026-12-22_testa_crlv_pdf_real.js.
- Pendentes: verificação visual da caixa no navegador (Chrome desconectado).

## 2026-12-22 — CRLV: botão de importar com mais destaque
- Solicitante: Marcelo (não percebeu o botão). Ação: botão passou a primário grande dentro de faixa verde com "Comece por aqui". Arquivos: public/app.js; scripts/2026-12-22_crlv_botao_destaque.js; scripts/2026-12-22_testa_crlv_dialogo.js (simulação jsdom do fluxo escolher arquivo → caixa abre: OK).
- Pendente: se o clique não abrir o seletor de arquivo no Chrome do Marcelo, investigar com console (não reproduzido na simulação).

## 2026-12-22 — CRLV: botão de importar mais discreto
- Solicitante: Marcelo (o destaque ficou exagerado). Ação: botão primário (verde) de tamanho normal, sem faixa/moldura. Arquivos: public/app.js; scripts/2026-12-22_crlv_botao_discreto.js.

## 2026-12-22 — Licenciamento SP 2027: previsão + verificação agendada
- Solicitante: Marcelo. Objetivo: SP 2027 sem calendário oficial (verificado em sp.gov.br e agenciasp; Detran-SP exige login). Ações: nova confiança "previsao" (padrão 2026, não oficial: validade não confirmada + aviso "PREVISÃO" na caixa); SP 2027 cadastrado como previsão; tarefa agendada "verificar-calendario-licenciamento-sp-2027" (segundas de jan/fev, 9h, somente pesquisa).
- Arquivos: public/licenciamento.js, public/licenciamento-calendario.js (gerado), scripts/2026-12-22_licenciamento_previsao_sp.js, scripts/2026-12-22_licenciamento_dados_b.json, scripts/2026-12-22_testa_licenciamento.js (OK).
- Pendente: substituir a previsão pelo calendário oficial quando publicado.

## 2026-12-22 — Previsão 2027 para os demais estados + verificação agendada
- Solicitante: Marcelo (testou o botão e aprovou; pediu previsão para estados sem calendário). Ações: scripts/2026-12-22_licenciamento_previsao_2027.js gera scripts/2026-12-22_licenciamento_dados_c.json com previsão 2027 (confianca "previsao") para DF, MG, PI, RO, RR, SC, SE, TO, repetindo o padrão de 2026; gerador agora lê a, b e c. Tarefa agendada "verificar-calendarios-licenciamento-2027-estados" (segundas de jan–mar, 9h30, só pesquisa).
- Decisão: sem previsão para PA, CE, AC, RJ, BA (padrão 2026 incompleto/prorrogado/dependente do IPVA) e AL, AM, AP, MA, PE (sem dados 2026 confiáveis); nesses a caixa pede o prazo manual.
- Arquivos: public/licenciamento-calendario.js (gerado), scripts/2026-12-22_licenciamento_dados_c.json, scripts/2026-12-22_licenciamento_previsao_2027.js, scripts/2026-12-22_licenciamento_gerar_calendario.js.

## 2026-12-22 — Rotina semanal de atualização dos calendários de licenciamento
- Solicitante: Marcelo ("sempre consulte e atualize, até sair todos oficiais"). Ação: tarefa agendada única "verificar-calendarios-licenciamento-2027-estados" (segundas 9h30, ano todo) passou a pesquisar fontes oficiais das 27 UFs, atualizar os JSON, gerar o calendário, testar, registrar aqui e publicar; pausa sozinha quando todas as UFs tiverem dado oficial (alta) no ano corrente e seguinte. A tarefa específica de SP foi removida (coberta pela geral).
- Decisões: só fonte oficial lida; nunca deduzir datas; sem dados pessoais no repositório.
- Pendente: dados oficiais de 14 UFs (ver lista de confiança) e 2027 de quase todas.

## 2026-12-23 — RH › Quadro de admissão: visualização Checklist
- Solicitante: Marcelo. Objetivo: segunda visualização do quadro, em formato de checklist, para agilizar.
- Ações: alternador "▦ Quadro / ☰ Checklist" (lembrado no navegador). Checklist = uma linha por candidato, uma coluna por etapa (✔ feita, ● atual, ○ futura), coluna "Falta para avançar" com as pendências da etapa atual, botão "Avançar →" quando tudo está certo (mesmo "mover" do arrasto, com a confirmação de pendência de sempre) e "Abrir". Respeita os filtros de vaga e a vista Em andamento/Encerrados; só leitura para quem não edita. Sem mudança de API.
- Arquivos: public/app.js, public/styles.css; scripts/2026-12-23_rh_quadro_checklist.js, scripts/2026-12-23_testa_rh_quadro_checklist.js (OK).
- Pendente: verificação visual (Chrome desconectado).

## 2026-12-23 — Checklist do quadro de admissão: seleção múltipla
- Solicitante: Marcelo ("Sim, adicione seleção múltipla"). Ação: caixa de seleção em cada candidato pronto para avançar, "marcar todos prontos" no cabeçalho e barra "Avançar selecionados (N)" com confirmação listando cada candidato e a etapa de destino. Cada um vai para a PRÓXIMA etapa dele, um por vez; quem o servidor recusar fica onde está e aparece no resumo final. Só quem edita vê as caixas.
- Arquivos: public/app.js, public/styles.css; scripts/2026-12-23_rh_quadro_checklist_multi.js; scripts/2026-12-23_testa_rh_quadro_checklist.js (atualizado, OK).
- Pendente: verificação visual (Chrome desconectado).

## 2026-12-23 — RH: Carta oferta parametrizada por vaga (PDF)
- Solicitante: Marcelo. Objetivo: emitir a carta oferta no card da etapa "Carta Oferta", com parâmetros por vaga (sobre a empresa, cargo, departamento, atribuições, vínculo, remuneração fixa/variável, período de experiência, benefícios…), para subir no Flash e enviar ao candidato. Decisões do Marcelo: layout padrão criado por nós; saída em PDF.
- Ações: coluna jsonb `erp_rh_vagas.carta_oferta` (migração supabase/migrations/2026-12-23-rh-carta-oferta.sql); API PUT /api/rh/vagas/:id/carta-oferta; botão "✉ Carta oferta" nos detalhes da vaga (parâmetros + "Copiar de outra vaga"); no card da etapa Carta Oferta: "Emitir carta oferta (PDF)" (campos pré-preenchidos da vaga/candidato e editáveis só para aquela carta) e "Parâmetros da vaga". PDF reaproveita o gerador do contrato (mesmo cabeçalho/estilo).
- Arquivos: api/index.js, public/app.js, supabase/migrations/2026-12-23-rh-carta-oferta.sql, scripts/2026-12-23_rh_carta_oferta_aplicar.js, scripts/2026-12-23_testa_rh_carta_oferta.js (OK, inclui PDF real com jsPDF).
- Decisões: "Sobre a empresa" não tem texto padrão inventado (o Marcelo preenche uma vez e copia entre vagas); a emissão não grava "enviada em" (o envio é pelo Flash). A migração é aditiva (ADD COLUMN IF NOT EXISTS) e exige autorização explícita antes de rodar em produção; código só é publicado depois dela.
- Pendente: autorização da migração; publicar; Marcelo preencher os parâmetros da vaga Técnico(a) de Campo Jr. (30% insalubridade etc.); verificação visual.

## 2026-12-23 — Migração da carta oferta aplicada e código publicado
- Autorização: Marcelo ("Sim, pode rodar"). Sem o conector do Supabase na sessão, o Marcelo entrou no painel e a migração foi executada no SQL Editor da conta dele: `ALTER TABLE erp_rh_vagas ADD COLUMN IF NOT EXISTS carta_oferta jsonb;` → "Success. No rows returned". Depois, publicação do commit da carta oferta.
- Observação: o painel do Supabase mostra aviso "Organization went over its plan quota — projetos serão restritos a partir de 23/12/2026" (ver pendências sobre anexos/banco).

## 2026-12-23 — Carta oferta: novo layout do PDF
- Solicitante: Marcelo (formatação feia, bullets inconsistentes). Ações: li os parâmetros da vaga Técnico(a) de Campo Jr. (consulta somente leitura no SQL Editor do Supabase, aba fechada ao final) e criei public/carta-oferta-pdf.js, que interpreta o texto livre (parágrafo, subtítulo, chamada com ":", lista com marcador e "Rótulo:" em negrito, frase de fecho centralizada) e monta: cabeçalho com logo, título, cartão-resumo da posição, seções numeradas, quadro de remuneração, validade, assinaturas em duas colunas, rodapé com paginação. rhCartaPDF (app.js) passou a usar o módulo; index.html carrega o arquivo.
- Verificação: PDF de amostra com os textos reais da vaga, renderizado em imagem e conferido página a página (3 páginas).
- Arquivos: public/carta-oferta-pdf.js, public/app.js, public/index.html, scripts/2026-12-23_testa_carta_oferta_pdf.js, scripts/2026-12-23_testa_rh_carta_oferta.js.
- Pendente: Marcelo preencher "Quem assina pela empresa" na vaga (campo vazio deixa o espaço do nome em branco).

## 2026-12-23 — Carta oferta: ajustes de espaçamento e assinatura
- Solicitante: Marcelo. Ações: Remuneração com fio divisório e respiro igual acima e abaixo entre as duas linhas; na assinatura da empresa, o nome da empresa passou a "PROAGRO SEGUROS BRASIL" (o rodapé de página mantém a razão social). Arquivo: public/carta-oferta-pdf.js. Conferido em imagem renderizada.

## 2026-12-23 — Benefícios: exportar a planilha de pedido do Flash
- Solicitante: Marcelo (enviou o modelo pedido-beneficios-flash-V1.xlsx: A CNPJ, B nome, C CPF, D alimentação e refeição, E vale-transporte, F refeição). Ações: o botão "⬇ Excel" do Pagamento do mês agora abre uma escolha (relatório de sempre e/ou planilha do Flash). Planilha: A = CNPJ da empresa (cadastro da empresa), B/C = nome e CPF do colaborador, D = vale-refeição do mês (inclui sobreaviso), E = vale-transporte do mês, F = R$0.00; mesmos cabeçalhos e valores em texto "R$660.00" como no modelo; só entra quem tem VR ou VT no mês. API: /api/rh/beneficios/mensal?cpf=1 devolve o CPF por linha somente com a permissão de dados sensíveis (o CPF não trafega na tela comum).
- Arquivos: api/index.js, public/app.js, scripts/2026-12-23_beneficios_flash_aplicar.js, scripts/2026-12-23_testa_beneficios_flash.js (OK, relê o .xlsx).
- Decisão/pendente: o auxílio home office não foi incluído (o pedido citou só D e E); perguntar ao Marcelo se vai na coluna F. Sem migração de banco. Sem verificação visual (Chrome desconectado).

## 2026-12-28 09:48 — Licenciamento: atualização com fontes oficiais (tarefa agendada)
- Solicitante: Marcelo (tarefa agendada "verificar-calendarios-licenciamento-2027-estados").
- Objetivo: completar o calendário 2026/2027 das 27 UFs só com fontes oficiais.
- Ações: três subagentes pesquisaram Detran/Sefaz/governos; dados aplicados, calendário gerado e testes OK (422 datas).
- Arquivos: scripts/2026-12-22_licenciamento_dados_{a,b,c}.json, scripts/2026-12-22_licenciamento_gerar_calendario.js (conferido_em por entrada), public/licenciamento-calendario.js, scripts/2026-12-28_licenciamento_atualizar_dados.js, scripts/2026-12-28_leitura_calendarios_licenciamento.js, scripts/2026-12-28_extracao_paginas_calendario_licenciamento.js (fontes e URLs ficam em cada entrada dos JSON).
- Atualizado: AL 2026 (media); BA 2026/2027; CE 2026; ES 2027; MG 2026; PA 2026; PI 2027 (media); RN 2026/2027 (2027 media); RR 2026; RS 2027 (30/07 passou a 31/07, Portaria 612/2026); SE 2026/2027; TO 2026.
- Decisões: MG 2026 passou de 31/03 (vencimento da taxa) para 31/08, 30/09 e 31/10 (véspera da exigência do CRLV, Portaria Detran-MG 0993/2026), confiança media; previsão MG 2027 mantida em 31/03 (conservadora). AL 2026 media porque a coluna é "Validade do CRLV". PE 2026 não incluído: a tabela oficial de limite do CRLV traz só meses, sem dia.
- Problemas: AC finais 1-8 (Portaria 230/2026) e MS 2026 dias exatos de alguns finais não lidos em fonte oficial. Execução local: a tarefa agendada roda nesta máquina (repositório e navegador locais).
- Pendentes: 2026: AC, AP, AM, MA, PE sem dado completo; AL, GO, MG, MS media. 2027: AC, AL, AP, AM, CE, MA, PA, PE, RJ sem dado; DF, MG, RO, RR, SC, SP, TO em previsão; PI e RN media.

## 2026-12-28 11:05 — Contas a Pagar: pacote da tesouraria só com os títulos selecionados
- Solicitante: Marcelo. Objetivo: gerar o Pacote da tesouraria (ZIP) só com as contas marcadas na lista; o botão Exportar leva tudo o que está filtrado.
- Ações: botão "Pacote tesouraria" na barra de seleção (visual Novo), ao lado de Excel, PDF e Lote Santander. A janela mostra quantos títulos e o total, pede a data de pagamento e avisa se algum já foi enviado à tesouraria. ZIP: Pacote_Tesouraria_selecao_AAAA-MM-DD.zip; o PDF e o LEIAME dizem "seleção manual" no lugar dos filtros da tela. Só os selecionados que entram nas planilhas do Santander ficam como enviados.
- Ajustes no resultado (valem também para o botão Exportar): transferências contadas no resumo e a tela se atualiza mesmo quando só há transferências; aviso dos títulos sem forma de pagamento, que ficam fora das planilhas do banco e não são marcados como enviados; quando nenhum título está completo, a lista de pendências aparece (antes só vinha a mensagem de erro).
- Erro encontrado e corrigido: nas abas Pendentes, Enviados e A enviar, o texto dos filtros saía "Status: undefined" no PDF e "Estatus: undefined" no LEIAME da tesouraria.
- Arquivos: public/app.js, public/tema-listas.js, public/tema-listas.css; scripts/2026-12-28_pagar_pacote_selecao_aplicar.js (alteração), scripts/2026-12-28_testa_pagar_pacote_selecao.js (teste, OK: relê o ZIP), scripts/2026-12-28_pagar_pacote_selecao_servidor_teste.js (servidor local de teste, dados fictícios, sem banco).
- Verificação: tela conferida no navegador com o servidor de teste (seleção mista, nenhum completo, Exportar com a aba Pendentes, tela estreita, tema escuro). Nenhum pacote foi gerado em produção, porque gerar marca os títulos como enviados. Execução local: a cópia de trabalho do repositório está nesta máquina.
- Decisão/pendente: a regra de marcar como enviado só o que entra nas planilhas do Santander não mudou; perguntar ao Marcelo se os títulos sem forma de pagamento também devem ser marcados.
