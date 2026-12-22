fn main() {
    // El puente con Las notas vive en LasNotasPlugin.kt. Declarar aquí sus órdenes genera los permisos
    // que pide capabilities/default.json; sin ellos, Tauri rechaza cada llamada.
    tauri_build::try_build(tauri_build::Attributes::new().plugin(
        "lasnotas",
        tauri_build::InlinedPlugin::new()
            .commands(&["comprobar", "abrir", "recoger_vuelta", "cuadernos", "paginas", "imagen"])
            .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
    ))
    .expect("no se pudo preparar la app");
}
