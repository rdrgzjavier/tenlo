[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$supabase = Join-Path $repoRoot "node_modules\.bin\supabase.cmd"
$temporaryDer = Join-Path $env:TEMP "tenlo-avast-root.cer"
$temporaryPem = Join-Path $env:TEMP "tenlo-avast-root.pem"

if (-not (Test-Path -LiteralPath $supabase -PathType Leaf)) {
  throw "No se encuentra la CLI de Supabase fijada en el proyecto."
}

$avastCertificate = Get-ChildItem "Cert:\CurrentUser\Root" | Where-Object {
  $_.Subject -like "CN=Avast Web/Mail Shield Root*"
} | Select-Object -First 1
if ($null -eq $avastCertificate) {
  throw "No se encuentra el certificado publico de Avast en el almacen del usuario."
}

Export-Certificate -Cert $avastCertificate -FilePath $temporaryDer -Force | Out-Null
& certutil.exe -f -encode $temporaryDer $temporaryPem *> $null
if ($LASTEXITCODE -ne 0) { throw "No se ha podido preparar el certificado publico de Avast para la CLI." }

$previousNodeExtraCaCerts = $env:NODE_EXTRA_CA_CERTS
try {
  $env:NODE_EXTRA_CA_CERTS = $temporaryPem
  Write-Host "Se abrira el acceso oficial de Supabase. Completa la autorizacion en tu navegador." -ForegroundColor Cyan
  & $supabase login --name tenlo-backup --output-format text
  if ($LASTEXITCODE -ne 0) { throw "No se ha completado el acceso de Supabase CLI." }
  & $supabase projects list --output-format json *> $null
  if ($LASTEXITCODE -ne 0) { throw "La CLI no ha podido verificar la sesion despues del acceso." }
  Write-Host "Supabase CLI autorizada correctamente." -ForegroundColor Green
}
finally {
  if ([string]::IsNullOrWhiteSpace($previousNodeExtraCaCerts)) {
    Remove-Item Env:NODE_EXTRA_CA_CERTS -ErrorAction SilentlyContinue
  }
  else {
    $env:NODE_EXTRA_CA_CERTS = $previousNodeExtraCaCerts
  }
}
