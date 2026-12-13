# Fase 0 — Configurar Google Cloud para MI lector

Objetivo: que la app pueda iniciar sesión con tu cuenta de Google y guardar datos en tu Drive. Todo es gratis y no pide tarjeta.

> **Usa tu cuenta personal de Google**, la del Drive donde quieres tener los libros y las notas, no una cuenta del trabajo. Antes de empezar, comprueba arriba a la derecha de la consola qué cuenta está activa.

## Paso 1 — Crear el proyecto

1. Entra en https://console.cloud.google.com/
2. Arriba, junto al logo, abre el selector de proyectos → **Proyecto nuevo**.
3. Nombre: `MI lector`. Organización: *Sin organización*. → **Crear**.
4. Comprueba que el selector de arriba muestre **MI lector** antes de seguir.

## Paso 2 — Activar la API de Google Drive

1. Menú ☰ → **APIs y servicios** → **Biblioteca**.
2. Busca **Google Drive API**, ábrela → **Habilitar**.

## Paso 3 — Pantalla de consentimiento (Google Auth Platform)

1. Menú ☰ → **Google Auth Platform** (puede aparecer como «Pantalla de consentimiento de OAuth») → **Comenzar**.
2. **Información de la app:** nombre `MI lector`; correo de asistencia: tu Gmail.
3. **Público:** **Externo** (con una cuenta personal es la única opción).
4. **Información de contacto:** tu Gmail.
5. Acepta la política de datos de usuario de las API de Google → **Crear**.
6. **No subas logotipo**: obligaría a que Google revise la app.

## Paso 4 — Permisos (alcances)

1. En Google Auth Platform → **Acceso a los datos** → **Agregar o quitar permisos**.
2. Marca estos dos (puedes pegarlos en el filtro):
   - `https://www.googleapis.com/auth/drive.file`: solo los archivos que crea o abre la app;
   - `https://www.googleapis.com/auth/drive.appdata`: su carpeta oculta de datos.
3. **Actualizar** → **Guardar**.

Los dos son permisos «no sensibles»: no requieren revisión de Google.

## Paso 5 — Publicar la app (modo Production)

1. Google Auth Platform → **Público** → **Publicar app** → confirmar.
2. El estado debe quedar en **En producción**. Así la sesión no caduca cada 7 días.
3. Al iniciar sesión verás «Google no verificó esta app». Es normal para una app personal: **Avanzado → Ir a MI lector**.

## Paso 6 — Crear la credencial (ID de cliente)

1. Google Auth Platform → **Clientes** → **Crear cliente**.
2. Tipo de aplicación: **App de escritorio**. Nombre: `MI lector (PC y Android)` → **Crear**.
3. Se muestran el **ID de cliente** y el **Secreto del cliente**. Descarga el JSON y guárdalo junto a tu clave de firma (`%USERPROFILE%\.milector\`).

¿Por qué «escritorio» también para Android? La app inicia sesión abriendo el navegador y recibe la respuesta en un pequeño servidor local (dirección `127.0.0.1`), con PKCE. Ese método sirve igual en Windows y en Android, con una sola credencial. **Comprobar que funciona en la tablet es justo el objetivo de esta fase.**

## Paso 7 — Pasar la credencial a la app (esto lo haces tú)

1. Copia `app/.env.local.example` como `app/.env.local`.
2. Abre `app/.env.local` con el Bloc de notas y pega el ID y el secreto en sus líneas.
3. `app/.env.local` está excluido de git y no se sube a GitHub.

> En las apps instaladas, Google no considera confidencial el «secreto del cliente», porque viaja dentro de la app. Aun así lo mantenemos fuera del repositorio público, por higiene y para que GitHub no lo marque como secreto expuesto.
