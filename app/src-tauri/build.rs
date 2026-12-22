fn main() {
    // El puente con Las notas vive en LasNotasPlugin.kt y la cámara, en FotoPlugin.kt. Declarar aquí sus
    // órdenes genera los permisos que pide capabilities/default.json; sin ellos, Tauri rechaza cada llamada.
    let ordenes = |lista: &'static [&'static str]| {
        tauri_build::InlinedPlugin::new()
            .commands(lista)
            .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands)
    };
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .plugin(
                "lasnotas",
                ordenes(&["comprobar", "abrir", "recoger_vuelta", "cuadernos", "paginas", "imagen"]),
            )
            .plugin("foto", ordenes(&["tomar", "recuperar"])),
    )
    .expect("no se pudo preparar la app");
}
