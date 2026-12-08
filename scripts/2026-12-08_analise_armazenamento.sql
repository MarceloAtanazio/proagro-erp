-- Propósito: análise geral (somente leitura) do armazenamento do banco: total, anexos por tipo/kind, tabelas > 2 MB, outros schemas e crescimento mensal dos anexos.
-- Entradas: nenhuma. Saídas: linhas item/valor/extra.
-- Como executar: colar no SQL Editor do Supabase (projeto proagro-erp) e clicar em Run.
SELECT '1 banco total' AS item, pg_size_pretty(pg_database_size(current_database())) AS valor, '' AS extra
UNION ALL SELECT '2 anexos tipo '||entity_type||'/'||kind, count(*)::text||' arq', round(sum(byte_size)/1048576.0,1)::text||' MB' FROM erp_attachments GROUP BY entity_type, kind
UNION ALL SELECT '3 tabela '||relname, round(pg_total_relation_size(oid)/1048576.0,1)::text||' MB', '' FROM pg_class WHERE relkind='r' AND relnamespace='public'::regnamespace AND pg_total_relation_size(oid)>2000000
UNION ALL SELECT '4 schemas fora do public', pg_size_pretty(coalesce(sum(pg_total_relation_size(c.oid)),0)::bigint), '' FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='r' AND n.nspname NOT IN ('public','pg_catalog','information_schema')
UNION ALL SELECT '5 mes '||to_char(created_at,'YYYY-MM'), count(*)::text||' arq', round(sum(byte_size)/1048576.0,1)::text||' MB' FROM erp_attachments GROUP BY 1
ORDER BY 1;
