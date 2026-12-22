package io.github.jgarro123.milector

import android.app.Activity
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.database.Cursor
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.webkit.WebView
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.FileNotFoundException
import java.util.concurrent.Executors

private const val LAS_NOTAS = "io.github.jgarro123.lasnotas"
private const val ABRIR = "$LAS_NOTAS.ABRIR_NOTA"
private const val VER = "io.github.jgarro123.milector.VER_NOTA"
private const val PROVEEDOR = "$LAS_NOTAS.milector"
private const val CONTRATO = 1

// Certificado con el que se firma Las notas. Es público: viaja dentro de cada APK.
private const val HUELLA = "f8674dedf1882b5fb0e4ed9b1f3f4fe4b4c9c53f68dfc7114e842a70f6bb5d9d"

// Tope de una imagen. Una página llena ronda 0,5 MB; más de esto sería un error.
private const val MAXIMO = 12 * 1024 * 1024

private val ID = Regex("^[a-z0-9-]{1,100}$")

/**
 * El puente con Las notas en la tablet. El acuerdo entre las dos apps está en docs/nota-escrita.md §4.
 * Las respuestas llegan a src/las-notas.ts.
 */
@TauriPlugin
class LasNotasPlugin(private val activity: Activity) : Plugin(activity) {
  // Los comandos llegan por el hilo de la pantalla. Leer hojas e imágenes la congelaría.
  private val fondo = Executors.newSingleThreadExecutor()
  private var vuelta: JSObject? = null

  override fun load(webView: WebView) {
    recordar(activity.intent)
  }

  override fun onNewIntent(intent: Intent) {
    recordar(intent)
  }

  // La interfaz pregunta por la vuelta cuando ya está lista. Aquí solo se guarda, sin avisar:
  // si Android había cerrado la app, todavía no habría nadie escuchando.
  private fun recordar(intent: Intent?) {
    if (intent?.action != VER) return
    // Al reabrir desde «Recientes», Android repite la última petición. Ya se atendió.
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
    if (intent.getIntExtra("contrato", 0) != CONTRATO) return
    val cuaderno = intent.getStringExtra("cuadernoId")?.takeIf(ID::matches) ?: return
    vuelta = JSObject().apply {
      put("cuadernoId", cuaderno)
      intent.getStringExtra("libroId")?.takeIf(ID::matches)?.let { put("libroId", it) }
    }
  }

  @Command
  fun recogerVuelta(invoke: Invoke) {
    invoke.resolve(vuelta ?: JSObject())
    vuelta = null
  }

  @Command
  fun comprobar(invoke: Invoke) = responder(invoke, comprobarApp())

  @Command
  fun abrir(invoke: Invoke) {
    val estado = comprobarApp()
    if (estado != "lista") return responder(invoke, estado)
    val datos = invoke.getArgs()
    val intent = Intent(ABRIR).setPackage(LAS_NOTAS)
    for (clave in listOf("tipo", "cuadernoId", "libroId", "libro", "nombre", "cita")) {
      if (datos.has(clave)) intent.putExtra(clave, datos.getString(clave))
    }
    intent.putExtra("contrato", CONTRATO)
    intent.putExtra("yaVista", datos.optBoolean("yaVista"))
    try {
      activity.startActivity(intent)
      responder(invoke, "lista")
    } catch (e: Exception) {
      invoke.reject("No se pudo abrir Las notas", e)
    }
  }

  @Command
  fun cuadernos(invoke: Invoke) = leer(invoke) {
    consultar("notas").use { c ->
      val lista = JSArray()
      val id = c.getColumnIndexOrThrow("cuadernoId")
      val estado = c.getColumnIndexOrThrow("estado")
      val marca = c.getColumnIndexOrThrow("marca")
      while (c.moveToNext()) lista.put(JSObject().apply {
        put("cuadernoId", c.getString(id))
        put("estado", c.getString(estado))
        put("marca", c.getString(marca))
      })
      JSObject().apply {
        put("contrato", c.extras.getInt("contrato"))
        put("cuadernos", lista)
      }
    }
  }

  @Command
  fun paginas(invoke: Invoke) {
    val cuaderno = idDe(invoke, "cuadernoId") ?: return
    leer(invoke) {
      consultar("notas", cuaderno).use { c ->
        val lista = JSArray()
        val id = c.getColumnIndexOrThrow("paginaId")
        val marca = c.getColumnIndexOrThrow("marca")
        val escrita = c.getColumnIndexOrThrow("escrita")
        val estado = c.getColumnIndexOrThrow("estado")
        while (c.moveToNext()) lista.put(JSObject().apply {
          put("paginaId", c.getString(id))
          put("marca", c.getString(marca))
          put("escrita", c.getInt(escrita) != 0)
          put("estado", c.getString(estado))
        })
        JSObject().apply { put("paginas", lista) }
      }
    }
  }

  @Command
  fun imagen(invoke: Invoke) {
    val pagina = idDe(invoke, "paginaId") ?: return
    leer(invoke) {
      val uri = direccion("paginas", pagina).buildUpon().appendQueryParameter("ancho", "1600").build()
      try {
        val entrada = activity.contentResolver.openInputStream(uri) ?: throw FileNotFoundException("sin imagen")
        val bytes = entrada.use { it.readBytes() }
        check(bytes.size <= MAXIMO) { "La imagen de la página es demasiado grande" }
        JSObject().apply { put("webp", Base64.encodeToString(bytes, Base64.NO_WRAP)) }
      } catch (e: FileNotFoundException) {
        // Android solo deja pasar este tipo de error entre apps, y con él su mensaje.
        if (e.message != "ocupada") throw e
        JSObject().apply { put("ocupada", true) }
      }
    }
  }

  private fun comprobarApp(): String {
    val pm = activity.packageManager
    try {
      pm.getPackageInfo(LAS_NOTAS, 0)
    } catch (e: PackageManager.NameNotFoundException) {
      return "no-instalada"
    }
    if (!esLaOriginal(pm)) return "desconocida"
    return if (Intent(ABRIR).setPackage(LAS_NOTAS).resolveActivity(pm) == null) "antigua" else "lista"
  }

  // Otra app podría usar el mismo nombre de paquete. Sin comprobar la firma le daríamos las citas.
  private fun esLaOriginal(pm: PackageManager): Boolean {
    // Las notas necesita Android 10, así que en uno anterior no puede ser ella.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return false
    val huella = HUELLA.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
    if (pm.hasSigningCertificate(LAS_NOTAS, huella, PackageManager.CERT_INPUT_SHA256)) return true
    // Las dos en versión de pruebas y firmadas con la misma clave de desarrollo.
    val pruebas = activity.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
    return pruebas && pm.checkSignatures(activity.packageName, LAS_NOTAS) == PackageManager.SIGNATURE_MATCH
  }

  private fun direccion(vararg partes: String): Uri =
    partes.fold(Uri.Builder().scheme("content").authority(PROVEEDOR)) { uri, parte -> uri.appendPath(parte) }.build()

  private fun consultar(vararg partes: String): Cursor =
    activity.contentResolver.query(direccion(*partes), null, null, null, null)
      ?: throw IllegalStateException("Las notas no respondió")

  private fun idDe(invoke: Invoke, clave: String): String? {
    val id = invoke.getArgs().getString(clave)
    if (ID.matches(id)) return id
    invoke.reject("Identificador no válido")
    return null
  }

  private fun responder(invoke: Invoke, estado: String) = invoke.resolve(JSObject().apply { put("estado", estado) })

  private fun leer(invoke: Invoke, accion: () -> JSObject) {
    if (comprobarApp() != "lista") return invoke.reject("Las notas no está disponible")
    fondo.execute {
      try {
        invoke.resolve(accion())
      } catch (e: Exception) {
        invoke.reject("No se pudo leer Las notas", e)
      }
    }
  }
}
