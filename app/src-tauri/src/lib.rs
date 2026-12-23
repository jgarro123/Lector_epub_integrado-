// Parte nativa (Rust) de la app.
// - Plugin "opener": abre enlaces en el navegador del dispositivo (aviso de actualización, Google).
// - Un mini servidor local para el inicio de sesión con Google: Google devuelve a la persona a
//   http://127.0.0.1:<puerto>/?code=... y aquí recogemos esa dirección para dársela a la interfaz.
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::sync::Mutex;
use std::time::{Duration, Instant};

// Puerto abierto esperando el retorno de Google (solo uno a la vez).
#[derive(Default)]
struct EsperaOauth(Mutex<Option<TcpListener>>);

// Tiempo máximo para completar el inicio de sesión en el navegador.
const LIMITE: Duration = Duration::from_secs(5 * 60);

const PAGINA_LISTA: &str = "<!doctype html><html lang=\"es\"><meta charset=\"utf-8\">\
<meta name=\"viewport\" content=\"width=device-width\"><title>MI lector</title>\
<body style=\"font-family:system-ui;text-align:center;padding:3em\">\
<h1 style=\"color:#7a4fb5\">MI lector</h1><p>Listo. Ya puedes volver a la app.</p></body></html>";

// Paso 1: abre un puerto libre en 127.0.0.1 (solo accesible desde este mismo dispositivo)
// y devuelve su número para construir la dirección de retorno.
#[tauri::command]
fn oauth_abrir_puerto(estado: tauri::State<EsperaOauth>) -> Result<u16, String> {
    let escucha = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let puerto = escucha.local_addr().map_err(|e| e.to_string())?.port();
    *estado.0.lock().unwrap() = Some(escucha);
    Ok(puerto)
}

// Paso 2: espera a que el navegador vuelva y devuelve la ruta pedida, p. ej. "/?code=...&state=...".
// Se ejecuta en un hilo aparte para no congelar la app mientras tanto.
#[tauri::command]
async fn oauth_esperar_retorno(estado: tauri::State<'_, EsperaOauth>) -> Result<String, String> {
    let escucha = estado
        .0
        .lock()
        .unwrap()
        .take()
        .ok_or("No hay ningún puerto abierto para el inicio de sesión")?;
    tauri::async_runtime::spawn_blocking(move || esperar(escucha))
        .await
        .map_err(|e| e.to_string())?
}

fn esperar(escucha: TcpListener) -> Result<String, String> {
    // Modo "no bloqueante": así podemos rendirnos si pasa el tiempo límite.
    escucha.set_nonblocking(true).map_err(|e| e.to_string())?;
    let inicio = Instant::now();
    loop {
        match escucha.accept() {
            Ok((mut conexion, _)) => {
                conexion.set_nonblocking(false).map_err(|e| e.to_string())?;
                conexion.set_read_timeout(Some(Duration::from_secs(10))).ok();
                let mut primera_linea = String::new();
                BufReader::new(&conexion)
                    .read_line(&mut primera_linea)
                    .map_err(|e| e.to_string())?;
                // La primera línea es del estilo "GET /?code=...&state=... HTTP/1.1".
                let ruta = primera_linea.split_whitespace().nth(1).unwrap_or("").to_string();
                if ruta.contains("code=") || ruta.contains("error=") {
                    let respuesta = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        PAGINA_LISTA.len(),
                        PAGINA_LISTA
                    );
                    conexion.write_all(respuesta.as_bytes()).ok();
                    return Ok(ruta);
                }
                // Otras peticiones del navegador (como el icono /favicon.ico) se ignoran.
                conexion
                    .write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                    .ok();
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                if inicio.elapsed() > LIMITE {
                    return Err("Se acabó el tiempo para iniciar sesión. Inténtalo de nuevo.".into());
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            Err(e) => return Err(e.to_string()),
        }
    }
}

// El puente con Las notas (LasNotasPlugin.kt). Fuera de Android existe, pero no atiende nada:
// la interfaz solo lo llama en la tablet.
fn las_notas() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("lasnotas")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin("io.github.jgarro123.milector", "LasNotasPlugin")?;
            Ok(())
        })
        .build()
}

// Fotografiar una página de papel y leer sus palabras (FotoPlugin.kt). También es solo de Android.
fn foto() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("foto")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin("io.github.jgarro123.milector", "FotoPlugin")?;
            Ok(())
        })
        .build()
}

// Que la pantalla no se apague mientras se lee (PantallaPlugin.kt). También es solo de Android.
fn pantalla() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("pantalla")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin("io.github.jgarro123.milector", "PantallaPlugin")?;
            Ok(())
        })
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(las_notas())
        .plugin(foto())
        .plugin(pantalla())
        .manage(EsperaOauth::default())
        .invoke_handler(tauri::generate_handler![oauth_abrir_puerto, oauth_esperar_retorno])
        .run(tauri::generate_context!())
        .expect("error al iniciar MI lector");
}
