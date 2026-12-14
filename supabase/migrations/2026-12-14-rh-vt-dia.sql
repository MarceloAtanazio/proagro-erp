-- RH: valor do vale-transporte por dia (ida e volta) de cada vínculo, para o cálculo mensal de benefícios.
-- Aditiva e idempotente: uma coluna numérica opcional; nenhum dado existente muda. Só vale para quem tem vt_opcao = 'sim'.
-- Como executar: Supabase (SQL editor) no projeto wsieuqzrztlgxwotrjpy, somente com autorização do Marcelo.
ALTER TABLE erp_rh_vinculos ADD COLUMN IF NOT EXISTS vt_dia numeric(10,2);
