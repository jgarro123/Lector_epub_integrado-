<#
  Publica una versión nueva de MI lector en GitHub Releases.

  Uso (desde la carpeta del proyecto):
    .\scripts\publicar.ps1 -Version 0.1.1 -Notas "Qué cambia en esta versión"

  También sirve desde la copia (worktree) de una rama: publica esa copia y la sube a main. Así no se
  mezcla con lo que otra sesión tenga a medias en la carpeta principal. La copia necesita su
  app/.env.local y su keystore.properties, que no están en el repositorio.

  Pasos que hace:
    0. Ejecuta "npm run verificar" (tipos + pruebas). Si algo falla, se detiene sin publicar.
    1. Pone el número de versión en app/package.json (la única fuente de la versión).
    2. Compila el APK firmado para Android (arm64 + armv7 en un solo archivo).
    3. Hace commit, crea la etiqueta vX.Y.Z y lo sube a GitHub.
    4. Crea la versión en GitHub Releases con el APK adjunto.
  Las apps instaladas ven la versión nueva la próxima vez que se abren.
#>
param(
  [Parameter(Mandatory = $true)][string]$Version,
  [string]$Notas = ""
)
$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $PSScriptRoot
$app = Join-Path $raiz "app"

if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "La versión debe tener la forma 1.2.3" }
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw "Falta GitHub CLI (gh)." }
gh auth status *> $null
if ($LASTEXITCODE -ne 0) { throw "No has iniciado sesión en GitHub CLI: ejecuta 'gh auth login'." }
if (git -C $raiz tag --list "v$Version") { throw "La etiqueta v$Version ya existe." }
# Se comprueba antes de compilar: si a esta copia le falta algo de main, el push final se rechazaría.
git -C $raiz fetch --quiet origin
git -C $raiz merge-base --is-ancestor origin/main HEAD
if ($LASTEXITCODE -ne 0) { throw "A esta copia le faltan cambios que ya están en main. Únelos primero." }
# El paso 3 incluye todo lo que haya sin guardar: que sea a propósito y no el trabajo a medias de otra sesión.
if (git -C $raiz status --porcelain) { throw "Hay cambios sin guardar en $raiz. Haz commit antes de publicar." }
foreach ($privado in "app\.env.local", "app\src-tauri\gen\android\keystore.properties") {
  if (-not (Test-Path (Join-Path $raiz $privado))) { throw "Falta $privado en esta copia." }
}

Push-Location $app
try {
  # Regla del proyecto: nunca se compila ni se publica sin que pasen todas las pruebas.
  Write-Host "0/4 Verificando: tipos, pruebas unitarias y pruebas de extremo a extremo" -ForegroundColor Cyan
  npm run verificar
  if ($LASTEXITCODE -ne 0) { throw "Las pruebas fallaron: no se publica nada." }
  # El hook pre-push no necesita repetir la verificación que acabamos de hacer.
  $env:MILECTOR_VERIFICADO = "1"

  Write-Host "1/4 Versión $Version en app/package.json" -ForegroundColor Cyan
  npm version $Version --no-git-tag-version --allow-same-version | Out-Null

  Write-Host "2/4 Compilando el APK firmado (tarda unos minutos)" -ForegroundColor Cyan
  npm run tauri android build -- --apk --target aarch64 --target armv7
  if ($LASTEXITCODE -ne 0) { throw "Falló la compilación de Android." }
}
finally { Pop-Location }

$apkOrigen = Join-Path $app "src-tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release.apk"
if (-not (Test-Path $apkOrigen)) { throw "No encuentro el APK en $apkOrigen" }
$salida = Join-Path $raiz "dist-publicar"
New-Item -ItemType Directory -Force $salida | Out-Null
$apk = Join-Path $salida "MI-lector-$Version.apk"
Copy-Item $apkOrigen $apk -Force

Write-Host "3/4 Commit, etiqueta v$Version y subida a GitHub" -ForegroundColor Cyan
git -C $raiz add -A
git -C $raiz commit -m "Versión $Version" | Out-Null
git -C $raiz tag "v$Version"
git -C $raiz push origin HEAD:main "v$Version"
if ($LASTEXITCODE -ne 0) { throw "Falló el push a GitHub." }

Write-Host "4/4 Creando la versión en GitHub Releases" -ForegroundColor Cyan
if (-not $Notas) { $Notas = "MI lector v$Version" }
gh release create "v$Version" $apk --repo jgarro123/Lector_epub_integrado- --title "MI lector v$Version" --notes $Notas
if ($LASTEXITCODE -ne 0) { throw "Falló la creación de la versión en GitHub." }

Write-Host "Listo: v$Version publicada." -ForegroundColor Green
