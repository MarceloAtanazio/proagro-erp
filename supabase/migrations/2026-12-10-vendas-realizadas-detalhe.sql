-- Orçado x Realizado — detalhe das vendas realizadas importadas da planilha de gestão de propostas.
-- ADITIVA e idempotente: só acrescenta 3 colunas NULL em erp_budget_bp (prêmio e nº de apólices por mês, total de apólices e a fonte). Nenhum dado existente é alterado.
ALTER TABLE erp_budget_bp ADD COLUMN IF NOT EXISTS vendas_realizadas_meses jsonb;   -- { "valores": [12 números], "qtds": [12 inteiros] }
ALTER TABLE erp_budget_bp ADD COLUMN IF NOT EXISTS vendas_realizadas_qtd   integer;
ALTER TABLE erp_budget_bp ADD COLUMN IF NOT EXISTS vendas_realizadas_fonte text;
