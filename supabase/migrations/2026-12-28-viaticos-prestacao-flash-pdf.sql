-- Viáticos: PDF de prestação de contas do Flash guardado na viagem.
-- Propósito: aceitar o tipo de anexo 'viatico_prestacao' (entity_id = id de erp_viaticos_solicitacoes) em erp_attachments, usado pela importação do PDF do Flash.
--   Aditiva e idempotente: só amplia a lista de tipos aceitos; não altera nem apaga dados. Numa transação, para a tabela nunca ficar sem a regra; desiste em 5 s se estiver ocupada.
-- Entradas: nenhuma. Saídas: erp_attachments_entity_type_check passa a aceitar 'viatico_prestacao' além dos 14 tipos que já aceitava.
-- Como executar: Supabase (SQL Editor) no projeto do ERP, somente com autorização do responsável. Aplicada em 28/12/2026.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE erp_attachments DROP CONSTRAINT IF EXISTS erp_attachments_entity_type_check;
ALTER TABLE erp_attachments ADD CONSTRAINT erp_attachments_entity_type_check
  CHECK (entity_type = ANY (ARRAY['payable','receivable','viatico','colab_cnh','colab_veiculo','colab_seguro',
    'viatico_km','contrato','rh_doc','rh_admissao_doc','envio_termo','rc_orcamento','termo_lote','viatico_cotacao','viatico_prestacao']));
COMMIT;
