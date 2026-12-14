-- RH: escala de sobreaviso. Cada linha é um dia (fim de semana ou feriado) em que o colaborador está de sobreaviso e, por isso,
-- recebe vale-refeição e auxílio home office no "Pagamento do mês". Tabela nova, aditiva e idempotente; nenhum dado existente muda.
-- Como executar: Supabase (SQL editor) no projeto wsieuqzrztlgxwotrjpy, somente com autorização do Marcelo.
CREATE TABLE IF NOT EXISTS erp_rh_sobreaviso (
  id          serial PRIMARY KEY,
  vinculo_id  integer NOT NULL REFERENCES erp_rh_vinculos(id) ON DELETE CASCADE,
  data        date NOT NULL,
  criado_por  integer REFERENCES erp_users(id) ON DELETE SET NULL,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vinculo_id, data)
);
CREATE INDEX IF NOT EXISTS erp_rh_sobreaviso_data_ix ON erp_rh_sobreaviso (data);
