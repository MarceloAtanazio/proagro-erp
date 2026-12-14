-- Fornecedor: forma de pagamento padrão e dados bancários (para pagamento por transferência no lote do Santander).
-- Aditiva e idempotente: só colunas novas, todas opcionais; não altera nenhum dado existente nem o comportamento de quem não as preenche.
ALTER TABLE erp_suppliers ADD COLUMN IF NOT EXISTS forma_pagamento text;
ALTER TABLE erp_suppliers ADD COLUMN IF NOT EXISTS banco_numero   text;
ALTER TABLE erp_suppliers ADD COLUMN IF NOT EXISTS banco_nome     text;
ALTER TABLE erp_suppliers ADD COLUMN IF NOT EXISTS banco_ispb     text;
ALTER TABLE erp_suppliers ADD COLUMN IF NOT EXISTS agencia        text;
ALTER TABLE erp_suppliers ADD COLUMN IF NOT EXISTS conta          text;
ALTER TABLE erp_suppliers ADD COLUMN IF NOT EXISTS conta_tipo     text;

DO $$
BEGIN
  IF (SELECT count(*) FROM information_schema.columns WHERE table_name = 'erp_suppliers'
       AND column_name IN ('forma_pagamento','banco_numero','banco_nome','banco_ispb','agencia','conta','conta_tipo')) <> 7 THEN
    RAISE EXCEPTION 'Migração incompleta: faltam colunas em erp_suppliers';
  END IF;
END $$;
