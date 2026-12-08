-- Propósito: detalhar o que ocupa o banco do Supabase (anexos) para decidir a otimização. SOMENTE LEITURA.
-- Entradas: nenhuma (usa erp_attachments e o catálogo do Postgres).
-- Saídas: 3 consultas — (1) anexos por tipo/kind, (2) por tipo de documento de RH, duplicados, tabelas e arquivos grandes, (3) por faixa de tamanho, formato e mês.
-- Como executar: colar no SQL Editor do Supabase (projeto proagro-erp) e rodar uma consulta por vez.

-- (1) Anexos por tipo
SELECT entity_type, kind, count(*) AS qtd, round(sum(byte_size)/1048576.0,1) AS mb, round(avg(byte_size)/1024.0) AS kb_medio,
       round(max(byte_size)/1048576.0,2) AS mb_maior, to_char(min(created_at),'YYYY-MM-DD') AS desde, to_char(max(created_at),'YYYY-MM-DD') AS ate
FROM erp_attachments GROUP BY 1,2 ORDER BY sum(byte_size) DESC;

-- (2) RH por tipo de documento, duplicados (mesmo conteúdo), tabelas > 1 MB e arquivos grandes
SELECT '1 rh_doc '||coalesce(doc_tipo,'?') AS grupo, count(*) AS qtd, round(sum(byte_size)/1048576.0,1) AS mb FROM erp_attachments WHERE entity_type='rh_doc' GROUP BY 1
UNION ALL SELECT '2 duplicados (mesmo conteudo) copias extras', count(*), round(sum(byte_size)/1048576.0,1)
  FROM (SELECT byte_size, row_number() OVER (PARTITION BY md5(data) ORDER BY id) rn FROM erp_attachments) x WHERE rn>1
UNION ALL SELECT '3 tabela '||relname, 0, round(pg_total_relation_size(oid)/1048576.0,1) FROM pg_class
  WHERE relkind='r' AND relnamespace='public'::regnamespace AND pg_total_relation_size(oid)>1000000
UNION ALL SELECT '4 pdf >1,5MB', count(*), round(sum(byte_size)/1048576.0,1) FROM erp_attachments WHERE mime_type='application/pdf' AND byte_size>1500000
UNION ALL SELECT '5 imagem >1MB', count(*), round(sum(byte_size)/1048576.0,1) FROM erp_attachments WHERE mime_type LIKE 'image/%' AND byte_size>1000000
ORDER BY 1;

-- (3) Faixa de tamanho, formato e mês
SELECT 'faixa:'||CASE WHEN byte_size<100000 THEN 'a <100KB' WHEN byte_size<500000 THEN 'b 100-500KB' WHEN byte_size<1500000 THEN 'c 0,5-1,5MB' ELSE 'd >1,5MB' END AS grupo,
       count(*) AS qtd, round(sum(byte_size)/1048576.0,1) AS mb, round(avg(byte_size)/1024.0) AS kb_medio FROM erp_attachments GROUP BY 1
UNION ALL SELECT 'mime:'||coalesce(mime_type,'?'), count(*), round(sum(byte_size)/1048576.0,1), round(avg(byte_size)/1024.0) FROM erp_attachments GROUP BY 1
UNION ALL SELECT 'mes:'||to_char(created_at,'YYYY-MM'), count(*), round(sum(byte_size)/1048576.0,1), round(avg(byte_size)/1024.0) FROM erp_attachments GROUP BY 1
ORDER BY 1;
