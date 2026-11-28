# ============================================================
# AL-BAYAAN - Publication du terminal Android (une commande)
#
#   powershell -ExecutionPolicy Bypass -File scripts\release-mobile.ps1
#
# 1. lit la version dans mobile/school_attendance/pubspec.yaml
# 2. verifie la coherence avec AppConfig.appVersion
# 3. construit l'APK release (universel + split arm64)
# 4. cree la Release GitHub v<version> et y joint l'APK arm64
# 5. affiche les 2 variables a mettre sur Vercel
#
# Prerequis : Flutter + JDK, identifiant GitHub deja enregistre (git credential).
# Aucun secret n'est ecrit dans le depot.
# ============================================================

$ErrorActionPreference = 'Stop'
$env:GIT_TERMINAL_PROMPT = '0'

$root = Split-Path -Parent $PSScriptRoot
$app = Join-Path $root 'mobile\school_attendance'
$pubspec = Join-Path $app 'pubspec.yaml'
$configFile = Join-Path $app 'lib\app\config\app_config.dart'
$apkDir = Join-Path $app 'build\app\outputs\flutter-apk'
$apkArm64 = Join-Path $apkDir 'app-arm64-v8a-release.apk'

if (-not (Test-Path $pubspec)) { throw "pubspec.yaml introuvable" }

$versionLine = (Select-String -LiteralPath $pubspec -Pattern '^version:\s*(.+)$').Matches[0].Groups[1].Value.Trim()
$version = $versionLine.Split('+')[0]
$configVersion = (Select-String -LiteralPath $configFile -Pattern "appVersion = '([^']+)'").Matches[0].Groups[1].Value

if ($version -ne $configVersion) {
  throw "Versions incoherentes : pubspec=$version / AppConfig=$configVersion"
}

$tag = "v$version"
Write-Host "Version a publier : $tag" -ForegroundColor Cyan

Write-Host "Build de l'APK release..." -ForegroundColor Cyan
Push-Location $app
try {
  & flutter pub get | Out-Host
  & flutter build apk --release | Out-Host
  & flutter build apk --release --split-per-abi | Out-Host
} finally {
  Pop-Location
}

if (-not (Test-Path $apkArm64)) { throw "APK arm64 introuvable : $apkArm64" }

$repo = 'Liman5/AL-BAYAAN'
$cfg = Join-Path $env:TEMP 'albayan_gh_cfg.txt'
$cred = ("protocol=https`nhost=github.com`nusername=Liman5`n`n" | & git credential fill 2>$null)
$token = ($cred | Select-String -Pattern '^password=(.+)').Matches.Groups[1].Value
if (-not $token) { throw "Aucun identifiant GitHub enregistre (git credential)." }
("header = `"Authorization: token $token`"`nuser-agent = `"albayan-release`"") |
  Set-Content -LiteralPath $cfg -Encoding ASCII

try {
  $existingJson = & curl.exe -s -K $cfg -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/$repo/releases/tags/$tag"
  $existing = $null
  try { $existing = $existingJson | ConvertFrom-Json } catch { $existing = $null }

  if ($existing -and $existing.id) {
    $releaseId = $existing.id
    Write-Host "Release $tag existante (id $releaseId)" -ForegroundColor Yellow
  } else {
    $body = @{
      tag_name         = $tag
      target_commitish = 'main'
      name             = "Terminal Android $version"
      draft            = $false
      prerelease       = $false
      body             = "Publication automatique du terminal Android ($version)."
    } | ConvertTo-Json -Depth 5

    $bodyFile = Join-Path $env:TEMP 'albayan_release_body.json'
    [IO.File]::WriteAllText($bodyFile, $body, (New-Object System.Text.UTF8Encoding($false)))

    $createdJson = & curl.exe -s -K $cfg -X POST -H 'Accept: application/vnd.github+json' -H 'Content-Type: application/json' --data-binary "@$bodyFile" "https://api.github.com/repos/$repo/releases"
    Remove-Item -LiteralPath $bodyFile -Force -ErrorAction SilentlyContinue

    $created = $createdJson | ConvertFrom-Json
    if (-not $created.id) { throw "Creation de la release impossible : $createdJson" }
    $releaseId = $created.id
    Write-Host "Release $tag creee (id $releaseId)" -ForegroundColor Green
  }

  $assetsJson = & curl.exe -s -K $cfg -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/$repo/releases/$releaseId/assets"
  $assets = $assetsJson | ConvertFrom-Json
  $name = Split-Path -Leaf $apkArm64
  $present = @($assets | Where-Object { $_.name -eq $name }).Count

  if ($present -gt 0) {
    Write-Host "APK deja attache a la release." -ForegroundColor Yellow
  } else {
    $size = [math]::Round((Get-Item $apkArm64).Length / 1MB, 2)
    Write-Host "Envoi de l'APK ($size Mo)..." -ForegroundColor Cyan
    $uploadJson = & curl.exe -s -K $cfg -X POST -H 'Content-Type: application/vnd.android.package-archive' --data-binary "@$apkArm64" "https://uploads.github.com/repos/$repo/releases/$releaseId/assets?name=$name"
    $uploaded = $uploadJson | ConvertFrom-Json
    if (-not $uploaded.browser_download_url) { throw "Upload impossible : $uploadJson" }
  }

  $url = "https://github.com/$repo/releases/download/$tag/$name"
  Write-Host ''
  Write-Host 'Publication terminee.' -ForegroundColor Green
  Write-Host "APK arm64 : $apkArm64"
  Write-Host ''
  Write-Host 'A configurer sur Vercel puis redeployer :' -ForegroundColor Cyan
  Write-Host "TERMINAL_APP_VERSION=$version"
  Write-Host "TERMINAL_APP_APK_URL=$url"
  Write-Host ''
  Write-Host "URL : $url"
} finally {
  Remove-Item -LiteralPath $cfg -Force -ErrorAction SilentlyContinue
}
