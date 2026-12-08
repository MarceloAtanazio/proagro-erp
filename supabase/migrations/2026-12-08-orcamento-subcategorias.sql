-- Orçamento Anual: detalhamento de uma linha em sub-categorias (hoje só "Viáticos":
-- Alimentação, Hospedagem, Combustível...). O total mensal de cada linha continua em
-- erp_budgets (soma das sub-categorias); esta tabela guarda só o detalhe.
-- ADITIVA e idempotente.
CREATE TABLE IF NOT EXISTS erp_budget_subs (
  id          bigserial PRIMARY KEY,
  year        integer       NOT NULL,
  type        text          NOT NULL DEFAULT 'despesa',
  category    text          NOT NULL,
  cost_center text          NOT NULL DEFAULT '',
  sub         text          NOT NULL,
  month       integer       NOT NULL CHECK (month BETWEEN 1 AND 12),
  amount      numeric(14,2) NOT NULL DEFAULT 0,
  UNIQUE (year, type, category, cost_center, sub, month)
);
