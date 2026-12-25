param(
    [Parameter(Mandatory = $true)]
    [string]$BackupFile,
    [string]$DbHost = "localhost",
    [int]$DbPort = 5433,
    [string]$DbUser = "postgres",
    [string]$DbName = "gotaungoo",
    [string]$PgBinDir = "C:\Program Files\PostgreSQL\18\bin"
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path $BackupFile)) {
    throw "Backup file not found: $BackupFile"
}

$pgRestore = Join-Path $PgBinDir "pg_restore.exe"
Write-Host "Restoring '$BackupFile' into database '$DbName'..."
& $pgRestore -h $DbHost -p $DbPort -U $DbUser -d $DbName --clean --if-exists -v $BackupFile

if ($LASTEXITCODE -ne 0) {
    throw "pg_restore failed with exit code $LASTEXITCODE"
}
Write-Host "Database restore completed successfully."
