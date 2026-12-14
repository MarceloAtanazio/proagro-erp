-- RH: dias da semana em home office do colaborador HÍBRIDO (para o cálculo mensal de benefícios por dia).
-- Aditiva e idempotente: uma coluna de texto opcional no vínculo, ex.: '1,3,5' = segunda, quarta e sexta (1 = segunda ... 5 = sexta). Nenhum dado existente muda.
-- Como executar: Supabase (SQL editor) no projeto wsieuqzrztlgxwotrjpy, somente com autorização do Marcelo.
ALTER TABLE erp_rh_vinculos ADD COLUMN IF NOT EXISTS home_office_dias text;
