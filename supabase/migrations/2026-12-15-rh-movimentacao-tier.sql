-- Promoção no RH passa a poder mudar o Tier de viáticos (A/B) na data de vigência.
-- tier_novo: Tier a aplicar (NULL = mantém o atual). tier_anterior: Tier que valia antes, gravado ao aplicar.
ALTER TABLE erp_rh_movimentacoes ADD COLUMN IF NOT EXISTS tier_novo     text;
ALTER TABLE erp_rh_movimentacoes ADD COLUMN IF NOT EXISTS tier_anterior text;

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns
   WHERE table_name = 'erp_rh_movimentacoes' AND column_name IN ('tier_novo', 'tier_anterior');
  IF n <> 2 THEN RAISE EXCEPTION 'Migracao incompleta: erp_rh_movimentacoes sem tier_novo/tier_anterior'; END IF;
END $$;
