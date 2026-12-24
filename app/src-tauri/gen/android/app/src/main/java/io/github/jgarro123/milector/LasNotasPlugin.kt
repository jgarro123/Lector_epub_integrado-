package io.github.jgarro123.milector

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.database.Cursor
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.util.Log
import android.webkit.WebView
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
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
      for (clave in listOf("libroId", "enlaceId")) {
        intent.getStringExtra(clave)?.takeIf(ID::matches)?.let { put(clave, it) }
      }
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
    for (clave in listOf("tipo", "cuadernoId", "libroId", "libro", "nombre", "cita", "enlaceId", "enlaceTexto", "enlaceLetra")) {
      if (datos.has(clave)) intent.putExtra(clave, datos.getString(clave))
    }
    intent.putExtra("contrato", CONTRATO)
    intent.putExtra("yaVista", datos.optBoolean("yaVista"))
    adjuntarPortada(intent, datos)
    try {
      activity.startActivity(intent)
      responder(invoke, "lista")
    } catch (e: Exception) {
      invoke.reject("No se pudo abrir Las notas", e)
    }
  }

  // La portada es un adorno: si algo falla, la nota se abre sin ella. Son unos 50 KB, así que escribirla
  // aquí no se nota; en `fondo` tendría que esperar a que terminaran de copiarse las hojas.
  private fun adjuntarPortada(intent: Intent, datos: JSObject) {
    try {
      // El id será el nombre de un archivo: sin comprobarlo podría apuntar a otra carpeta.
      val libro = datos.getString("libroId", null)?.takeIf(ID::matches) ?: return
      val imagen = datos.getString("portada", null) ?: return
      val carpeta = File(activity.cacheDir, "portadas").apply { mkdirs() }
      val archivo = File(carpeta, libro)
      // Con otro nombre hasta que esté entera: Las notas podría estar leyendo la anterior.
      val nueva = File(carpeta, "$libro.nueva")
      nueva.writeBytes(Base64.decode(imagen, Base64.NO_WRAP))
      check(nueva.renameTo(archivo)) { "No se pudo guardar la portada" }
      val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", archivo)
      intent.putExtra("portada", uri.toString())
      // Android solo da permiso sobre lo que va en ClipData, no sobre una dirección escrita en un dato.
      intent.clipData = ClipData.newRawUri("portada", uri)
      intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    } catch (e: Exception) {
      Log.w("LasNotas", "La nota se abre sin la portada", e)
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
        // Las versiones anteriores no lo dicen: entonces no admiten ninguna función nueva.
        put("funciones", c.extras.getString("funciones").orEmpty())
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

  /** Dónde está cada enlace a un pasaje dentro de las hojas de un cuaderno (docs/cuadernos-enlazados.md §5.4). */
  @Command
  fun enlaces(invoke: Invoke) {
    val cuaderno = idDe(invoke, "cuadernoId") ?: return
    leer(invoke) {
      consultar("notas", cuaderno, "enlaces").use { c ->
        val lista = JSArray()
        val enlace = c.getColumnIndexOrThrow("enlaceId")
        val pagina = c.getColumnIndexOrThrow("paginaId")
        // Las versiones anteriores no la tienen: sin ella, todo son citas.
        val forma = c.getColumnIndex("forma")
        val medidas = listOf("izquierda", "arriba", "ancho", "alto").map { it to c.getColumnIndexOrThrow(it) }
        while (c.moveToNext()) lista.put(JSObject().apply {
          put("enlaceId", c.getString(enlace))
          put("paginaId", c.getString(pagina))
          for ((nombre, columna) in medidas) put(nombre, c.getDouble(columna))
          if (forma >= 0 && !c.isNull(forma)) put("forma", c.getString(forma))
        })
        JSObject().apply { put("enlaces", lista) }
      }
    }
  }

  @Command
  fun imagen(invoke: Invoke) {
    val pagina = idDe(invoke, "paginaId") ?: return
    leer(invoke) {
      val uri = direccion("paginas", pagina).buildUpon().appendQueryParameter("ancho", "1600").build()
      val entrada = activity.contentResolver.openInputStream(uri) ?: throw FileNotFoundException("sin imagen")
      val bytes = entrada.use { it.readBytes() }
      check(bytes.size <= MAXIMO) { "La imagen de la página es demasiado grande" }
      JSObject().apply { put("webp", Base64.encodeToString(bytes, Base64.NO_WRAP)) }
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
        // Mientras Juan escribe, Las notas contesta así a todo. No es un fallo: hay que volver a preguntar.
        if (e.message == "ocupada") invoke.resolve(JSObject().apply { put("ocupada", true) })
        else invoke.reject("No se pudo leer Las notas", e)
      }
    }
  }
}
