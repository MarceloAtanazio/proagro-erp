-- Orçamento Anual — Business Plan (BP) por ano.
-- ADITIVA e idempotente. Guarda, por ano, as vendas previstas no BP (digitadas à mão) e a meta de despesas em % do BP
-- (a meta da empresa é no máximo 8%). Com isso o Orçamento Anual calcula quanto as despesas representam sobre o BP.
CREATE TABLE IF NOT EXISTS erp_budget_bp (
  year             integer PRIMARY KEY CHECK (year BETWEEN 2000 AND 2100),
  vendas_previstas numeric(16,2) NOT NULL DEFAULT 0 CHECK (vendas_previstas >= 0),
  meta_pct         numeric(5,2)  NOT NULL DEFAULT 8 CHECK (meta_pct >= 0 AND meta_pct <= 100),
  observacao       text,
  updated_by       integer REFERENCES erp_users(id) ON DELETE SET NULL,
  updated_at       timestamptz NOT NULL DEFAULT now()
);
