<#
.SYNOPSIS
  Build a Microsoft Store-ready MSIX package for CtrlMate (Tauri 2 + Rust).

.DESCRIPTION
  Stages ctrlmate.exe, AppxManifest.xml (populated with your Partner Center Identity),
  and store/msix/Assets into a clean layout and packs an x64 .msix via Windows SDK makeappx.exe.

.EXAMPLE
  # Local test / WACK verification build (self-signed):
  .\scripts\build-msix.ps1 -SelfSign

.EXAMPLE
  # Official Microsoft Store Partner Center submission build (unsigned; Store signs on ingestion):
  .\scripts\build-msix.ps1 `
    -PackageName "12345YourName.CtrlMate" `
    -Publisher "CN=XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX" `
    -PublisherDisplayName "o_mesut" `
    -Version "0.2.0.0" `
    -RebuildApp
#>
param(
  [string]$PackageName = "omesut.CtrlMate",
  [string]$Publisher = "CN=C72DA69F-7A32-466C-91B1-41402EC38FEF",
  [string]$PublisherDisplayName = "o_mesut",
  [string]$Version = "",
  [switch]$RebuildApp,
  [switch]$SelfSign
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot

# Resolve 4-part MSIX version from package.json if omitted
if ([string]::IsNullOrWhiteSpace($Version)) {
  $pkgJson = Get-Content (Join-Path $repoRoot "package.json") -Raw | ConvertFrom-Json
  $rawVer = [string]$pkgJson.version
  $parts = $rawVer.Split(".")
  while ($parts.Count -lt 4) { $parts += "0" }
  $Version = ($parts[0..3] -join ".")
}

if ($RebuildApp) {
  Write-Host "[1/4] Building ctrlmate.exe (release)..." -ForegroundColor Cyan
  $env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
  Push-Location $repoRoot
  try {
    npm run build:win
    if ($LASTEXITCODE -ne 0) { throw "npm run build:win failed with exit code $LASTEXITCODE" }
  } finally {
    Pop-Location
  }
}

$exePath = Join-Path $repoRoot "src-tauri\target\release\ctrlmate.exe"
if (-not (Test-Path $exePath)) {
  throw "ctrlmate.exe not found at $exePath. Run with -RebuildApp or execute 'npm run build:win' first."
}

# Locate Windows SDK makeappx.exe & signtool.exe
$kitsRoot = "C:\Program Files (x86)\Windows Kits\10\bin"
$makeappx = Get-ChildItem -Path $kitsRoot -Filter "makeappx.exe" -Recurse -ErrorAction SilentlyContinue |
  Where-Object { $_.FullName -match "\\x64\\makeappx\.exe$" } |
  Sort-Object FullName -Descending |
  Select-Object -First 1

if (-not $makeappx) {
  throw "makeappx.exe not found under $kitsRoot. Please install Windows 10/11 SDK."
}
$signtool = Join-Path $makeappx.DirectoryName "signtool.exe"

Write-Host "[2/4] Staging MSIX layout (Version=$Version)..." -ForegroundColor Cyan
$distDir = Join-Path $repoRoot "dist-store"
$stageDir = Join-Path $distDir "stage_x64"
if (Test-Path $stageDir) { Remove-Item $stageDir -Recurse -Force }
New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

Copy-Item $exePath (Join-Path $stageDir "ctrlmate.exe")
Copy-Item (Join-Path $repoRoot "store\msix\Assets") (Join-Path $stageDir "Assets") -Recurse

$manifestTemplate = Get-Content (Join-Path $repoRoot "store\msix\AppxManifest.xml") -Raw -Encoding UTF8
$manifestXml = $manifestTemplate.
  Replace("__PACKAGE_NAME__", $PackageName).
  Replace("__PUBLISHER__", $Publisher).
  Replace("__PUBLISHER_DISPLAY_NAME__", $PublisherDisplayName).
  Replace("__VERSION__", $Version)

[System.IO.File]::WriteAllText((Join-Path $stageDir "AppxManifest.xml"), $manifestXml, [System.Text.UTF8Encoding]::new($false))

$outMsix = Join-Path $distDir "CtrlMate_${Version}_x64.msix"
if (Test-Path $outMsix) { Remove-Item $outMsix -Force }

Write-Host "[3/4] Packing MSIX with $($makeappx.FullName)..." -ForegroundColor Cyan
& $makeappx.FullName pack /d $stageDir /p $outMsix /o
if ($LASTEXITCODE -ne 0) {
  throw "makeappx pack failed with exit code $LASTEXITCODE"
}

if ($SelfSign) {
  Write-Host "[4/4] Self-signing MSIX for local install / WACK verification..." -ForegroundColor Cyan
  if (-not (Test-Path $signtool)) {
    throw "signtool.exe not found at $signtool"
  }
  $cert = Get-ChildItem Cert:\CurrentUser\My |
    Where-Object { $_.Subject -eq $Publisher -and $_.HasPrivateKey } |
    Sort-Object NotAfter -Descending |
    Select-Object -First 1

  if (-not $cert) {
    $cert = New-SelfSignedCertificate `
      -Type Custom `
      -Subject $Publisher `
      -KeyUsage DigitalSignature `
      -FriendlyName "CtrlMate Local MSIX Dev Cert" `
      -CertStoreLocation "Cert:\CurrentUser\My" `
      -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3", "2.5.29.19={text}")
    Write-Host "Created dev cert thumbprint: $($cert.Thumbprint)" -ForegroundColor Yellow
  }

  $pfxPath = Join-Path $distDir "ctrlmate-dev.pfx"
  $cerPath = Join-Path $distDir "ctrlmate-dev.cer"
  $pw = ConvertTo-SecureString -String "CtrlMateDev123!" -Force -AsPlainText
  Export-PfxCertificate -Cert $cert -FilePath $pfxPath -Password $pw | Out-Null
  Export-Certificate -Cert $cert -FilePath $cerPath | Out-Null

  & $signtool sign /fd SHA256 /a /f $pfxPath /p "CtrlMateDev123!" $outMsix
  if ($LASTEXITCODE -ne 0) {
    throw "signtool failed with exit code $LASTEXITCODE"
  }
  Write-Host "Self-signed OK. To sideload locally, trust $cerPath in LocalMachine\TrustedPeople then double-click $outMsix." -ForegroundColor Green
} else {
  Write-Host "[4/4] Unsigned MSIX ready for Microsoft Partner Center upload (Store signs automatically)." -ForegroundColor Green
}

$sizeMb = [math]::Round((Get-Item $outMsix).Length / 1MB, 2)
Write-Host "DONE: $outMsix ($sizeMb MB)" -ForegroundColor Green
