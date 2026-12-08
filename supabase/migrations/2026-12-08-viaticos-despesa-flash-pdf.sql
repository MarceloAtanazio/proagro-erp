-- Viáticos — importação do PDF de prestação de contas do Flash.
-- ADITIVA e idempotente: guarda em cada despesa o ID do Flash (EXP-xxxx) e o status da prestação (Finalizada = aprovada).
-- O índice parcial único impede importar a mesma despesa do Flash duas vezes (mesmo se o PDF for reenviado).
ALTER TABLE erp_viaticos_despesas ADD COLUMN IF NOT EXISTS flash_exp_id text;
ALTER TABLE erp_viaticos_despesas ADD COLUMN IF NOT EXISTS flash_status text;
CREATE UNIQUE INDEX IF NOT EXISTS ux_viaticos_despesas_flash_exp ON erp_viaticos_despesas (flash_exp_id) WHERE flash_exp_id IS NOT NULL;
