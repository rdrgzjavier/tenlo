[CmdletBinding()]
param(
  [string]$OutputRoot = "",
  [switch]$RemoteAuthReady
)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$checks = @()

$localSupabase = Join-Path $repoRoot "node_modules\.bin\supabase.cmd"
$supabaseAvailable = ($null -ne (Get-Command "supabase" -ErrorAction SilentlyContinue)) -or (Test-Path -LiteralPath $localSupabase -PathType Leaf)
$checks += [pscustomobject]@{ Check = "command:supabase"; Ready = $supabaseAvailable }

$dockerCommand = Get-Command "docker" -ErrorAction SilentlyContinue
if ($null -eq $dockerCommand -and -not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
  $dockerCandidate = Join-Path $env:LOCALAPPDATA "Programs\DockerDesktop\resources\bin\docker.exe"
  if (Test-Path -LiteralPath $dockerCandidate -PathType Leaf) {
    $dockerCommand = Get-Item -LiteralPath $dockerCandidate
  }
}
$dockerReady = $false
if ($null -ne $dockerCommand) {
  & $dockerCommand.Source info --format '{{.ServerVersion}}' *> $null
  $dockerReady = $LASTEXITCODE -eq 0
}
$checks += [pscustomobject]@{ Check = "docker:engine"; Ready = $dockerReady }

$localPsql = $null -ne (Get-Command "psql" -ErrorAction SilentlyContinue)
$containerPsql = $false
if (-not $localPsql -and $dockerReady) {
  & $dockerCommand.Source image inspect "postgres:17-alpine" *> $null
  if ($LASTEXITCODE -eq 0) {
    & $dockerCommand.Source run --rm "postgres:17-alpine" psql --version *> $null
    $containerPsql = $LASTEXITCODE -eq 0
  }
}
$checks += [pscustomobject]@{ Check = "psql:local_or_postgres17_container"; Ready = ($localPsql -or $containerPsql) }

$remoteTargetReady = $RemoteAuthReady -or -not [string]::IsNullOrWhiteSpace($env:TENLO_DB_URL)
$checks += [pscustomobject]@{ Check = "remote:cli_auth_or_TENLO_DB_URL"; Ready = $remoteTargetReady }

$outputReady = $false
if (-not [string]::IsNullOrWhiteSpace($OutputRoot)) {
  $absoluteOutput = [System.IO.Path]::GetFullPath($OutputRoot)
  $insideRepository = $absoluteOutput.Equals($repoRoot, [System.StringComparison]::OrdinalIgnoreCase) -or
    $absoluteOutput.StartsWith($repoRoot + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)
  $outputReady = [System.IO.Path]::IsPathRooted($absoluteOutput) -and -not $insideRepository
}
$checks += [pscustomobject]@{ Check = "output:outside_repository"; Ready = $outputReady }

$checks | Format-Table -AutoSize
$missing = @($checks | Where-Object { -not $_.Ready })
if ($missing.Count -gt 0) {
  Write-Error ("Preflight incompleto: " + (($missing | ForEach-Object Check) -join ", "))
  exit 1
}

Write-Host "OK Preflight de copia preparado. No se ha conectado a la base ni escrito datos."
