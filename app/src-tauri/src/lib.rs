// Parte nativa (Rust) de la app. Por ahora solo arranca Tauri con el plugin "opener",
// que permite abrir enlaces en el navegador del dispositivo (lo usa el aviso de actualización).
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error al iniciar MI lector");
}
