-- Propósito: excluir do banco os anexos (arquivos) das despesas de viáticos que JÁ estão no backup ZIP, mantendo todas as informações das despesas e solicitações.
-- Entradas: lista de IDs de erp_attachments do backup (coluna id_anexo do LEIA-ME_indice_dos_arquivos.csv). A lista abaixo é a executada em 08/12/2026 (201 IDs).
-- Saídas: 1 linha com apagados, mb e soma_ids (deve bater com o backup: 201 / 87,0 MB / 164082). Depois, VACUUM FULL para devolver o espaço ao banco.
-- Como executar: SQL Editor do Supabase (projeto proagro-erp). SÓ rodar depois de conferir o ZIP (scripts/2026-12-08_verifica_zip_backup_comprovantes.ps1). IRREVERSÍVEL.
WITH d AS (
  DELETE FROM erp_attachments
  WHERE entity_type = 'viatico'
    AND id IN (45,140,141,142,143,144,145,558,559,560,561,562,563,564,607,608,609,610,613,614,615,616,617,618,619,620,621,622,623,624,705,706,707,708,709,710,711,712,713,728,729,730,731,732,733,735,736,754,755,756,757,762,763,764,765,785,791,792,793,794,795,796,797,798,799,802,803,804,805,806,807,808,816,817,819,821,822,823,824,825,826,827,828,829,830,831,832,833,834,835,836,837,838,839,840,841,842,843,844,845,846,858,859,860,861,862,863,864,865,866,867,868,869,870,871,872,874,876,877,878,879,884,887,888,889,890,891,892,893,894,895,896,897,898,899,900,901,902,903,904,905,907,929,930,931,932,933,934,935,936,937,938,939,940,941,942,943,954,957,958,959,960,961,962,963,964,965,966,967,968,969,970,971,972,973,974,975,980,981,982,983,984,985,986,987,988,989,990,991,992,993,994,995,1005,1006,1007,1008,1009,1010,1011,1012)
  RETURNING id, byte_size
)
SELECT count(*) AS apagados, round(sum(byte_size)/1048576.0, 1) AS mb, sum(id) AS soma_ids FROM d;

-- Em seguida (comando separado, leva ~1 min e trava a tabela de anexos nesse tempo):
-- VACUUM FULL erp_attachments;
