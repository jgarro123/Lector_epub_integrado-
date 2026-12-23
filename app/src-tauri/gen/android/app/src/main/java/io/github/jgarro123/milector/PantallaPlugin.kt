package io.github.jgarro123.milector

import android.app.Activity
import android.view.WindowManager
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

/**
 * Que la pantalla no se apague mientras se lee. Lo pide src/pantalla-encendida.ts.
 *
 * La marca va en la ventana, así que Android solo la respeta mientras MI lector está a la vista: al
 * cambiar de app, bloquear o cerrarse, todo vuelve solo a lo normal. No hace falta ningún permiso.
 */
@TauriPlugin
class PantallaPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun mantener(invoke: Invoke) {
    val encendida = invoke.getArgs().optBoolean("encendida")
    // La ventana solo se puede tocar desde el hilo de la pantalla.
    activity.runOnUiThread {
      val marca = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
      if (encendida) activity.window.addFlags(marca) else activity.window.clearFlags(marca)
      invoke.resolve()
    }
  }
}
