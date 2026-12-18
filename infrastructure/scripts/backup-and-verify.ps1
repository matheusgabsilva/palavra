param(
  [string]$BackupDir = "d:\Palavras\backups",
  [string]$SourceDb = "chegar_na_palavra",
  [string]$TestRestoreDb = "chegar_na_palavra_restore_test",
  [string]$PgBinDir = "C:\Program Files\PostgreSQL\15\bin"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$dumpFile = Join-Path $BackupDir "${SourceDb}_${timestamp}.dump"
$pgDump = Join-Path $PgBinDir "pg_dump.exe"
$pgRestore = Join-Path $PgBinDir "pg_restore.exe"
$psql = Join-Path $PgBinDir "psql.exe"

Write-Output "[1/5] Executando pg_dump de $SourceDb -> $dumpFile"
& $pgDump -h 127.0.0.1 -p 5432 -U postgres -w -Fc -f $dumpFile $SourceDb
if ($LASTEXITCODE -ne 0) { throw "Falha no pg_dump" }

$sizeBytes = (Get-Item $dumpFile).Length
Write-Output "[2/5] Dump criado ($sizeBytes bytes). Verificando integridade com pg_restore --list..."
& $pgRestore --list $dumpFile | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Falha na verificação de integridade do dump" }

Write-Output "[3/5] Criando banco separado de teste: $TestRestoreDb"
& $psql -h 127.0.0.1 -p 5432 -U postgres -w -c "DROP DATABASE IF EXISTS $TestRestoreDb;"
& $psql -h 127.0.0.1 -p 5432 -U postgres -w -c "CREATE DATABASE $TestRestoreDb;"

try {
  Write-Output "[4/5] Restaurando dump em $TestRestoreDb..."
  & $pgRestore -h 127.0.0.1 -p 5432 -U postgres -w -d $TestRestoreDb --no-owner $dumpFile
  if ($LASTEXITCODE -ne 0) { throw "Falha no pg_restore" }

  Write-Output "[5/5] Validando contagem de registros no banco restaurado..."
  'SELECT COUNT(*) AS words FROM "Word"; SELECT COUNT(*) AS curations FROM "WordCuration"; SELECT COUNT(*) AS audits FROM "AdminAuditLog";' | & $psql -h 127.0.0.1 -p 5432 -U postgres -w -d $TestRestoreDb
  if ($LASTEXITCODE -ne 0) { throw "Falha na consulta de validação pós-restauração" }
}
finally {
  & $psql -h 127.0.0.1 -p 5432 -U postgres -w -c "DROP DATABASE IF EXISTS $TestRestoreDb;" | Out-Null
  Write-Output "Banco temporário $TestRestoreDb removido. Banco principal intacto."
}
