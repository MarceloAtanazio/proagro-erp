-- Viáticos — quilometragem: vários trajetos por viagem (ex.: ida num dia, volta em outro).
-- ADITIVA e idempotente. O servidor já aceitava vários registros por viagem; faltava a data e a descrição do trajeto.
ALTER TABLE erp_viaticos_km ADD COLUMN IF NOT EXISTS data_trajeto date;
ALTER TABLE erp_viaticos_km ADD COLUMN IF NOT EXISTS trajeto text;
