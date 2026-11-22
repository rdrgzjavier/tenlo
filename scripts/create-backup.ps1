[CmdletBinding()]
param(
  [string]$OutputRoot = (Join-Path ([Environment]::GetFolderPath("MyDocuments")) "Copias Tenlo")
)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$supabase = Join-Path $repoRoot "node_modules\.bin\supabase.cmd"
$dockerBin = Join-Path $env:LOCALAPPDATA "Programs\DockerDesktop\resources\bin"
$timestamp = Get-Date -Format "yyyy-MM-dd-HHmmss"
$bundlePath = Join-Path $OutputRoot "tenlo-supabase-$timestamp"
$projectRef = "khwymwnswbemgtpggvpg"
$previousNodeExtraCaCerts = $env:NODE_EXTRA_CA_CERTS
$temporaryCertificate = Join-Path $env:TEMP "tenlo-avast-root.pem"

try {
  if (Test-Path -LiteralPath $dockerBin -PathType Container) {
    $env:Path = "$dockerBin;$env:Path"
  }
  if (-not (Test-Path -LiteralPath $supabase -PathType Leaf)) {
    throw "No se encuentra la CLI de Supabase fijada en el proyecto."
  }

  $avastCertificate = Get-ChildItem "Cert:\CurrentUser\Root" | Where-Object {
    $_.Subject -like "CN=Avast Web/Mail Shield Root*"
  } | Select-Object -First 1
  if ($null -ne $avastCertificate) {
    $derCertificate = Join-Path $env:TEMP "tenlo-avast-root.cer"
    Export-Certificate -Cert $avastCertificate -FilePath $derCertificate -Force | Out-Null
    & certutil.exe -f -encode $derCertificate $temporaryCertificate *> $null
    if ($LASTEXITCODE -ne 0) { throw "No se ha podido preparar el certificado publico de Avast para la CLI." }
    $env:NODE_EXTRA_CA_CERTS = $temporaryCertificate
  }

  $authCheck = (& $supabase projects list --output-format json 2>&1 | Out-String)
  if ($LASTEXITCODE -ne 0) {
    if ($authCheck -match "Access token not provided|not logged in|login") {
      throw "La CLI de Supabase aun no esta autorizada. Ejecuta primero scripts/authenticate-supabase-cli.ps1."
    }
    throw "No se ha podido validar la autenticacion de Supabase CLI: $authCheck"
  }

  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "backup-preflight.ps1") -OutputRoot $OutputRoot -RemoteAuthReady
  if ($LASTEXITCODE -ne 0) { throw "El preflight de copia no se ha superado." }

  New-Item -ItemType Directory -Path $bundlePath -Force | Out-Null
  Push-Location $bundlePath
  try {
    & $supabase db dump --remote=$projectRef -f roles.sql --role-only
    if ($LASTEXITCODE -ne 0) { throw "Ha fallado el volcado de roles." }
    & $supabase db dump --remote=$projectRef -f schema.sql
    if ($LASTEXITCODE -ne 0) { throw "Ha fallado el volcado de esquema." }
    & $supabase db dump --remote=$projectRef -f data.sql --use-copy --data-only -x "storage.buckets_vectors" -x "storage.vector_indexes"
    if ($LASTEXITCODE -ne 0) { throw "Ha fallado el volcado de datos." }

    $files = @("roles.sql", "schema.sql", "data.sql")
    foreach ($file in $files) {
      if (-not (Test-Path -LiteralPath $file -PathType Leaf) -or (Get-Item -LiteralPath $file).Length -eq 0) {
        throw "El archivo $file no existe o esta vacio."
      }
    }

    $hashLines = Get-FileHash $files -Algorithm SHA256 | ForEach-Object {
      "{0}  {1}" -f $_.Hash.ToLowerInvariant(), (Split-Path $_.Path -Leaf)
    }
    Set-Content -LiteralPath "SHA256SUMS.txt" -Value $hashLines -Encoding utf8
    @(
      "fecha=$((Get-Date).ToString('o'))"
      "responsable=propietario Tenlo"
      "proyecto=Tenlo Supabase"
      "supabase_cli=$(& $supabase --version)"
      "resultado=volcado logico generado"
      "observaciones=pendiente de cifrado y restauracion aislada"
    ) | Set-Content -LiteralPath "control.txt" -Encoding utf8
  }
  finally {
    Pop-Location
  }

  Write-Host ""
  Write-Host "COPIA GENERADA" -ForegroundColor Green
  Write-Host $bundlePath
  Write-Host "La copia aun debe cifrarse y probarse antes de considerarla recuperable."
}
finally {
  if ([string]::IsNullOrWhiteSpace($previousNodeExtraCaCerts)) {
    Remove-Item Env:NODE_EXTRA_CA_CERTS -ErrorAction SilentlyContinue
  }
  else {
    $env:NODE_EXTRA_CA_CERTS = $previousNodeExtraCaCerts
  }
}

