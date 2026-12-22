# Cómo publicar una versión de MI lector

## Cómo llegan las actualizaciones a tus dispositivos

1. Cada versión se publica en **GitHub Releases** del repositorio `jgarro123/Lector_epub_integrado-`, con el APK adjunto.
2. Al abrirse, la app consulta la última versión publicada. Si es más nueva que la instalada, muestra el aviso **«Hay una versión nueva»**.
3. Al tocar **Descargar**, el navegador del dispositivo baja el APK. Se abre y se instala encima de la versión anterior; los datos se conservan.

> Para que Android acepte instalar encima, **todas las versiones deben firmarse con la misma clave** (ver abajo).

## Publicar (un solo comando)

Desde la carpeta del proyecto, en PowerShell:

```powershell
.\scripts\publicar.ps1 -Version 0.1.1 -Notas "Qué cambia en esta versión"
```

Se puede ejecutar también desde la copia (worktree) de una rama: publica esa copia y la sube a `main`. Todo tiene que estar en un commit.

El script:
0. ejecuta `npm run verificar` (tipos + pruebas unitarias + pruebas de extremo a extremo); **si algo falla, se detiene sin publicar**;
1. pone la versión en `app/package.json`, la única fuente del número de versión;
2. compila el APK firmado (arm64 + armv7 en un solo archivo);
3. hace commit, crea la etiqueta `v0.1.1` y la sube a GitHub;
4. crea la versión en GitHub Releases con el APK adjunto.

Reglas para el número de versión (`mayor.menor.parche`):
- **parche** (0.1.**1**): arreglos;
- **menor** (0.**2**.0): funciones nuevas;
- **mayor** (**1**.0.0): cuando la app sea estable para el uso diario.

Android necesita que cada versión tenga un número más alto que la anterior. Tauri lo calcula solo a partir de la versión.

## La clave de firma: guárdala como un tesoro

- Archivo: `%USERPROFILE%\.milector\milector-release.jks`
- Contraseña: en `app\src-tauri\gen\android\keystore.properties` (no se sube a GitHub).

**Haz una copia de los dos** (por ejemplo, en tu gestor de contraseñas o en un USB). Si se pierden, las versiones nuevas no se podrán instalar encima de la actual: habría que desinstalar la app y empezar de cero.

## Requisitos en el PC

- Node.js, Rust, JDK 17, Android SDK y NDK (en `C:\Android\Sdk`), Visual Studio Build Tools (C++).
- GitHub CLI con la sesión iniciada: `gh auth login`.

## Primera instalación en un dispositivo nuevo

1. En el dispositivo, abre la página de versiones del repositorio y descarga el último `MI-lector-X.Y.Z.apk`.
2. Ábrelo. Android pedirá permitir **«instalar apps desconocidas»** para el navegador: acéptalo solo para él.
3. Desde ahí, las actualizaciones llegan con el aviso dentro de la app.

## Más adelante

- **Windows:** el actualizador oficial de Tauri, que descarga e instala solo.
- **Android:** instalar desde la propia app sin pasar por el navegador.
- **Compilación en la nube** (GitHub Actions) para no depender de este PC.
