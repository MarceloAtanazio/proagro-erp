-- Orçado x Realizado — vendas realizadas do ano (digitadas à mão enquanto não há integração com o sistema de vendas).
-- ADITIVA e idempotente: só acrescenta 2 colunas NULL em erp_budget_bp. Nenhum dado existente é alterado.
ALTER TABLE erp_budget_bp ADD COLUMN IF NOT EXISTS vendas_realizadas     numeric(16,2) CHECK (vendas_realizadas IS NULL OR vendas_realizadas >= 0);
ALTER TABLE erp_budget_bp ADD COLUMN IF NOT EXISTS vendas_realizadas_ate date;
