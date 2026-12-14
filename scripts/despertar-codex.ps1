<#
  Despierta a Codex para que ejecute una tarea del puente (docs/puente/), sin tener que escribirle.

  Uso (desde la raíz del proyecto):
    .\scripts\despertar-codex.ps1               # la siguiente tarea pendiente
    .\scripts\despertar-codex.ps1 -Tarea 002    # una tarea concreta
    .\scripts\despertar-codex.ps1 -Tarea 001 -Acceso total   # si necesita compilar o publicar

  Usa el programa de terminal que trae la app de escritorio de Codex (gasta cuota de Codex,
  no tokens de Claude). Codex trabaja solo, sigue AGENTS.md y deja su informe en docs/puente/informes/.
  La salida completa queda en .puente/ (fuera del repositorio).

  Acceso:
    normal → puede escribir en el proyecto y usar la red (npm, git push). Suficiente para la mayoría.
    total  → sin caja de arena: hace falta para compilar el APK y publicar (Gradle, Android SDK, gh).
#>
param(
  [string]$Tarea = "",
  [ValidateSet("normal", "total")][string]$Acceso = "normal"
)
$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $PSScriptRoot

# La app de Codex se instala desde la tienda de Windows; su carpeta cambia con cada versión.
$paquete = Get-AppxPackage -Name "OpenAI.Codex"
if (-not $paquete) { throw "No encuentro la app de Codex instalada." }
$codex = Join-Path $paquete.InstallLocation "app\resources\codex.exe"
if (-not (Test-Path $codex)) { throw "No encuentro codex.exe en $codex" }

$cual = if ($Tarea) { "la tarea $Tarea" } else { "la siguiente tarea con 'Estado: pendiente' (la de número más bajo)" }
$encargo = @"
Eres Codex trabajando en MI lector. Lee AGENTS.md, CLAUDE.md y docs/puente/README.md.
Ejecuta $cual de docs/puente/tareas/ siguiendo el protocolo del puente al pie de la letra:
estado 'en curso', rama propia, pruebas, 'npm run verificar' en verde, informe en docs/puente/informes/NNN.md
con la plantilla, estado 'hecha' y commit. Integra o publica solo si la tarea lo dice.
Si algo no cuadra, no improvises: déjalo como pregunta en el informe y marca 'Estado: bloqueada'.
Responde al final con un resumen de tres líneas en español.
"@

$carpeta = Join-Path $raiz ".puente"
New-Item -ItemType Directory -Force $carpeta | Out-Null
$marca = Get-Date -Format "yyyyMMdd-HHmmss"
$ultimo = Join-Path $carpeta "ultimo-mensaje-$marca.txt"
$registro = Join-Path $carpeta "registro-$marca.txt"

$opciones = @("exec", "-C", $raiz, "-o", $ultimo)
if ($Acceso -eq "total") { $opciones += @("-s", "danger-full-access") }
else { $opciones += @("-s", "workspace-write", "-c", "sandbox_workspace_write.network_access=true") }

Write-Host "Despertando a Codex para $cual (acceso $Acceso)…" -ForegroundColor Cyan
& $codex @opciones $encargo *>&1 | Tee-Object -FilePath $registro | Select-Object -Last 40
Write-Host "`nRegistro completo: $registro" -ForegroundColor DarkGray
if (Test-Path $ultimo) {
  Write-Host "Resumen de Codex:" -ForegroundColor Green
  Get-Content $ultimo
}
node (Join-Path $raiz "scripts\puente.mjs") estado
