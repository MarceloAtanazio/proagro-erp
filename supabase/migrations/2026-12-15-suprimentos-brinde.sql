-- Suprimentos: saída de estoque como PRESENTE / BRINDE a funcionário (boas-vindas, aniversário, reconhecimento...).
-- Aditiva e idempotente: duas colunas opcionais em erp_estoque_movimentos. finalidade = 'brinde' marca a saída como definitiva (sem custódia, devolução nem termo);
-- motivo_brinde guarda a ocasião. Os envios existentes ficam com finalidade nula e não mudam.
-- Como executar: Supabase (SQL editor) no projeto wsieuqzrztlgxwotrjpy, somente com autorização do Marcelo.
ALTER TABLE erp_estoque_movimentos ADD COLUMN IF NOT EXISTS finalidade text;
ALTER TABLE erp_estoque_movimentos ADD COLUMN IF NOT EXISTS motivo_brinde text;
