package io.github.jgarro123.milector

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.provider.MediaStore
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.core.content.FileProvider
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.roundToInt

// Lado mayor de la foto al leerla: bastan unos 20 píxeles por letra, y más solo gasta memoria.
private const val LADO_LEER = 3000

// Lado mayor de la imagen que se enseña. Alcanza para acercarla con dos dedos.
private const val LADO_VER = 1800

// Una foto recuperada después de una hora ya no es la que se estaba tomando.
private const val VIGENCIA_MS = 60 * 60 * 1000L

/**
 * Fotografiar una página de papel y leer sus palabras en el aparato (docs/foto-subrayado.md).
 * Las respuestas llegan a src/camara.ts.
 *
 * Usa la cámara del sistema, así que no hace falta el permiso de cámara. No hay que declararlo en el
 * manifiesto: declarado y sin conceder, Android rechaza la petición.
 */
@TauriPlugin
class FotoPlugin(private val activity: Activity) : Plugin(activity) {
  // Los comandos llegan por el hilo de la pantalla. Leer una foto la congelaría.
  private val fondo = Executors.newSingleThreadExecutor()
  private val archivo get() = File(activity.cacheDir, "foto/pagina.jpg")

  @Command
  fun tomar(invoke: Invoke) {
    try {
      archivo.parentFile?.mkdirs()
      archivo.delete()
      val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", archivo)
      val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
        .putExtra(MediaStore.EXTRA_OUTPUT, uri)
        // El permiso para escribir solo este archivo viaja con la petición.
        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
      intent.clipData = ClipData.newRawUri("", uri)
      startActivityForResult(invoke, intent, "alVolver")
    } catch (e: ActivityNotFoundException) {
      invoke.reject("No hay una app de cámara", "SIN_CAMARA", e)
    } catch (e: Exception) {
      invoke.reject("No se pudo abrir la cámara", e)
    }
  }

  @ActivityCallback
  fun alVolver(invoke: Invoke, resultado: ActivityResult) {
    if (resultado.resultCode == Activity.RESULT_OK) return leer(invoke)
    archivo.delete()
    invoke.resolve(JSObject())
  }

  /** Android cerró MI lector con la cámara abierta: la foto quedó en el archivo, sin nadie esperándola. */
  @Command
  fun recuperar(invoke: Invoke) {
    val vigente = archivo.length() > 0 && System.currentTimeMillis() - archivo.lastModified() < VIGENCIA_MS
    if (vigente) return leer(invoke)
    archivo.delete()
    invoke.resolve(JSObject())
  }

  private fun leer(invoke: Invoke) {
    fondo.execute {
      try {
        invoke.resolve(leerFoto())
      } catch (e: Exception) {
        invoke.reject("No se pudo leer la foto", e)
      } catch (e: OutOfMemoryError) {
        invoke.reject("La foto es demasiado grande para la memoria de este aparato")
      } finally {
        archivo.delete() // la foto no se guarda
      }
    }
  }

  private fun leerFoto(): JSObject {
    var foto = abrir()
    val lector = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    val texto = lector.use {
      var leido = Tasks.await(it.process(InputImage.fromBitmap(foto, 0)))
      // Con el teléfono plano sobre el libro, la foto puede salir de lado o al revés. El segundo
      // intento cubre el caso de haber girado hacia el lado contrario.
      for (intento in 1..2) {
        val giro = giroDe(leido)
        if (giro == 0) break
        foto = girar(foto, -giro, 1f)
        leido = Tasks.await(it.process(InputImage.fromBitmap(foto, 0)))
      }
      leido
    }

    val escala = minOf(1f, LADO_VER.toFloat() / max(foto.width, foto.height))
    val visible = if (escala < 1f) girar(foto, 0, escala) else foto
    val renglones = JSArray()
    for (bloque in texto.textBlocks) for (linea in bloque.lines) {
      val palabras = JSArray()
      for (palabra in linea.elements) {
        val caja = palabra.boundingBox ?: continue
        palabras.put(JSObject().apply {
          put("texto", palabra.text)
          put("x", (caja.left * escala).roundToInt())
          put("y", (caja.top * escala).roundToInt())
          put("ancho", (caja.width() * escala).roundToInt())
          put("alto", (caja.height() * escala).roundToInt())
        })
      }
      if (palabras.length() > 0) renglones.put(palabras)
    }
    val jpg = ByteArrayOutputStream()
    visible.compress(Bitmap.CompressFormat.JPEG, 82, jpg)
    return JSObject().apply {
      put("ancho", visible.width)
      put("alto", visible.height)
      put("renglones", renglones)
      put("jpg", Base64.encodeToString(jpg.toByteArray(), Base64.NO_WRAP))
    }
  }

  /** La foto derecha según lo que anotó la cámara y reducida a un tamaño que quepa en la memoria. */
  private fun abrir(): Bitmap {
    val medidas = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(archivo.path, medidas)
    val lado = max(medidas.outWidth, medidas.outHeight)
    check(lado > 0) { "La cámara no entregó una foto" }
    var paso = 1
    while (lado / (paso * 2) >= LADO_LEER) paso *= 2
    val foto = BitmapFactory.decodeFile(archivo.path, BitmapFactory.Options().apply { inSampleSize = paso })
      ?: throw IllegalStateException("La foto no se puede abrir")
    val giro = when (ExifInterface(archivo.path)
      .getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
      ExifInterface.ORIENTATION_ROTATE_90 -> 90
      ExifInterface.ORIENTATION_ROTATE_180 -> 180
      ExifInterface.ORIENTATION_ROTATE_270 -> 270
      else -> 0
    }
    return girar(foto, giro, minOf(1f, LADO_LEER.toFloat() / max(foto.width, foto.height)))
  }

  private fun girar(foto: Bitmap, grados: Int, escala: Float): Bitmap {
    if (grados == 0 && escala == 1f) return foto
    val cambio = Matrix().apply {
      postScale(escala, escala)
      postRotate(grados.toFloat())
    }
    return Bitmap.createBitmap(foto, 0, 0, foto.width, foto.height, cambio, true)
  }

  /** Cuánto está girado el texto, en cuartos de vuelta: 0, 90, 180 o 270. Decide el renglón del medio. */
  private fun giroDe(texto: Text): Int {
    val cuartos = texto.textBlocks.flatMap { it.lines }.filter { it.elements.size > 2 }
      .map { Math.floorMod((it.angle / 90f).roundToInt(), 4) }
    return (cuartos.groupingBy { it }.eachCount().maxByOrNull { it.value }?.key ?: 0) * 90
  }
}
