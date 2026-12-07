-- Proposito: conferir o uso de armazenamento do banco (limite do plano: 500 MB) e quem consome mais espaco, com foco nos anexos.
-- Entradas: nenhuma. Saidas: 3 resultados (tamanho total do banco, 15 maiores tabelas, resumo dos anexos).
-- Como executar: Supabase > SQL Editor > colar e rodar (somente leitura).
select pg_size_pretty(pg_database_size(current_database())) as tamanho_total_banco;

select relname as tabela, pg_size_pretty(pg_total_relation_size(c.oid)) as tamanho
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by pg_total_relation_size(c.oid) desc limit 15;

select count(*) as anexos, pg_size_pretty(sum(byte_size)::bigint) as tamanho_dados
from erp_attachments;
