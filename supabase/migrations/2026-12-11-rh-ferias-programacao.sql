-- RH > Férias: programação (comprovante do Flash), abono em dias, adiantamento do 13º, pagamento e histórico de substituições.
-- Propósito: a tabela de gozos passa a guardar também o que ainda VAI acontecer (programada) e de onde veio (manual ou comprovante do Flash), com o abono em dias,
--   o adiantamento do 13º, a data/valor do pagamento e a trilha de cancelamento/substituição (reemissão do comprovante pelo Flash nunca apaga o anterior).
-- Aditiva e idempotente: só ADD COLUMN IF NOT EXISTS e um índice; nenhum dado existente muda (hoje não há nenhum gozo registrado). Não altera erp_attachments
--   (o comprovante PDF vai para o dossiê como erp_attachments rh_doc / doc_tipo 'ferias_comprovante').
-- Entradas: nenhuma. Saídas: colunas novas em erp_rh_ferias_gozos.
-- Como executar: Supabase (SQL editor ou MCP apply_migration) no projeto wsieuqzrztlgxwotrjpy, somente com autorização do Marcelo.

ALTER TABLE erp_rh_ferias_gozos
  ADD COLUMN IF NOT EXISTS abono_dias          smallint     NOT NULL DEFAULT 0 CHECK (abono_dias BETWEEN 0 AND 30),   -- dias vendidos NESTA programação (além dos `dias` de descanso)
  ADD COLUMN IF NOT EXISTS adiantamento_13     boolean      NOT NULL DEFAULT false,                                  -- 1ª parcela do 13º paga junto com as férias
  ADD COLUMN IF NOT EXISTS origem              text         NOT NULL DEFAULT 'manual',                               -- manual | flash
  ADD COLUMN IF NOT EXISTS comprovante_em      date,                                                                 -- "Documento gerado em" do comprovante do Flash
  ADD COLUMN IF NOT EXISTS comprovante_anexo_id integer     REFERENCES erp_attachments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS pago_em             date,                                                                 -- art. 145 CLT: pagar até 2 dias antes do início
  ADD COLUMN IF NOT EXISTS valor_pago          numeric(12,2),
  ADD COLUMN IF NOT EXISTS cancelado_em        timestamptz,                                                          -- programação cancelada ou substituída (nunca apagada)
  ADD COLUMN IF NOT EXISTS cancelado_por       integer      REFERENCES erp_users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancelado_motivo    text,
  ADD COLUMN IF NOT EXISTS substituido_por     integer      REFERENCES erp_rh_ferias_gozos(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS erp_rh_ferias_gozos_inicio_ix ON erp_rh_ferias_gozos (inicio) WHERE cancelado_em IS NULL;

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns
   WHERE table_name = 'erp_rh_ferias_gozos'
     AND column_name IN ('abono_dias','adiantamento_13','origem','comprovante_em','comprovante_anexo_id','pago_em','valor_pago','cancelado_em','cancelado_por','cancelado_motivo','substituido_por');
  IF n <> 11 THEN RAISE EXCEPTION 'Migracao incompleta: faltou coluna em erp_rh_ferias_gozos (achei %)', n; END IF;
END $$;
