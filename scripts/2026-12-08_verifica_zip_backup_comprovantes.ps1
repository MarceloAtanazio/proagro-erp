# Propósito: conferir o ZIP de backup dos comprovantes de viáticos: abre o ZIP, confere se todos os arquivos do índice (CSV) existem e se o SHA-256 de cada um bate.
# Entradas: caminho do ZIP (parâmetro -Zip) e uma pasta vazia para extrair (parâmetro -Destino).
# Saídas: imprime total de arquivos, divergências e "VERIFICACAO OK" quando tudo bate.
# Como executar: powershell -File scripts/2026-12-08_verifica_zip_backup_comprovantes.ps1 -Zip "C:\...\Backup.zip" -Destino "C:\...\pasta_vazia"
param([string]$Zip, [string]$Destino)
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::ExtractToDirectory($Zip, $Destino)
$csvPath = Join-Path $Destino 'LEIA-ME_indice_dos_arquivos.csv'
$linhas = Import-Csv -Path $csvPath -Delimiter ';' -Encoding UTF8
$falhas = 0; $ok = 0
foreach ($l in $linhas) {
  $arq = Join-Path $Destino ($l.caminho_no_zip -replace '/', '\')
  if (-not (Test-Path -LiteralPath $arq)) { Write-Output "FALTA: $($l.caminho_no_zip)"; $falhas++; continue }
  $h = (Get-FileHash -LiteralPath $arq -Algorithm SHA256).Hash.ToLower()
  if ($h -ne $l.sha256 -or (Get-Item -LiteralPath $arq).Length -ne [int64]$l.bytes) { Write-Output "DIVERGE: $($l.caminho_no_zip)"; $falhas++ } else { $ok++ }
}
$total = (Get-ChildItem -Path $Destino -Recurse -File | Measure-Object).Count
Write-Output "indice=$($linhas.Count) conferidos_ok=$ok falhas=$falhas arquivos_no_zip=$total (esperado indice+2)"
if ($linhas.Count -gt 0 -and $falhas -eq 0 -and $ok -eq $linhas.Count) { Write-Output 'VERIFICACAO OK' } else { Write-Output 'VERIFICACAO COM FALHAS' }
