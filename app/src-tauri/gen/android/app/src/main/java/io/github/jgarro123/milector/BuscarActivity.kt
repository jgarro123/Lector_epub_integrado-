package io.github.jgarro123.milector

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Browser
import android.widget.Toast

/**
 * «Buscar en Chrome», en la barra que Android enseña al seleccionar un texto (copiar, compartir, leer en
 * voz alta…). Android la encuentra por el manifiesto, igual que a «Leer en voz alta», y le pasa lo
 * seleccionado. No tiene pantalla: abre la búsqueda y se cierra.
 *
 * Android solo enseña ahí las que cualquier app puede llamar, así que también sale fuera de MI lector.
 * No hay nada que proteger: solo recibe un texto y lo busca, sin tocar los libros ni las notas.
 */
class BuscarActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val texto = intent?.takeIf { it.action == Intent.ACTION_PROCESS_TEXT }
      ?.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString().orEmpty()
      .replace(Regex("\\s+"), " ").trim().take(MAXIMO)
    if (texto.isNotEmpty()) buscar(texto)
    finish() // sin pantalla, hay que cerrarse aquí mismo
  }

  private fun buscar(texto: String) {
    val direccion = Uri.parse("https://www.google.com/search").buildUpon().appendQueryParameter("q", texto).build()
    val intent = Intent(Intent.ACTION_VIEW, direccion)
      .addCategory(Intent.CATEGORY_BROWSABLE)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      // Sin esto, Chrome reutilizaría la pestaña de la búsqueda anterior.
      .putExtra(Browser.EXTRA_CREATE_NEW_TAB, true)
      .putExtra(Browser.EXTRA_APPLICATION_ID, packageName)
    try {
      startActivity(Intent(intent).setPackage(CHROME))
    } catch (_: ActivityNotFoundException) {
      try {
        startActivity(intent) // sin Chrome, el navegador que haya
      } catch (_: ActivityNotFoundException) {
        Toast.makeText(this, "No hay un navegador para buscar.", Toast.LENGTH_LONG).show()
      }
    }
  }

  private companion object {
    const val CHROME = "com.android.chrome"
    const val MAXIMO = 1000 // Google no admite búsquedas mucho más largas
  }
}
