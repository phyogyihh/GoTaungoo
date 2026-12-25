param(
    [string]$DbHost = "localhost",
    [int]$DbPort = 5433,
    [string]$DbUser = "postgres",
    [string]$DbName = "gotaungoo",
    [string]$BackupDir = "$PSScriptRoot\..\backups",
    [string]$PgBinDir = "C:\Program Files\PostgreSQL\18\bin"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$outFile = Join-Path $BackupDir "${DbName}_${timestamp}.dump"
$pgDump = Join-Path $PgBinDir "pg_dump.exe"

Write-Host "Backing up PostgreSQL database '$DbName' to $outFile ..."
& $pgDump -h $DbHost -p $DbPort -U $DbUser -F c -b -v -f $outFile $DbName

if ($LASTEXITCODE -ne 0) {
    throw "pg_dump failed with exit code $LASTEXITCODE"
}
Write-Host "Backup completed successfully: $outFile"
