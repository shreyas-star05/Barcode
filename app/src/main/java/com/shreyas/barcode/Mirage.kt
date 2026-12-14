package com.shreyas.barcode

import android.content.Context
import android.graphics.Bitmap
import android.os.Build
import android.util.Log
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * The Mirage experiment: Cactus Compute's 22 MB on-device vision model.
 * The engine (Cactus 4.2.2, Android arm64) is built into the app when CI could fetch it;
 * the model weights are downloaded only when you tap "Download Mirage" and can be removed.
 * The app works the same without it.
 */
object Mirage {
    private const val TAG = "BarcodeMirage"
    // Pinned to one published version of the weights, checked by SHA-256 after download.
    private const val WEIGHTS_URL = "https://huggingface.co/Cactus-Compute/mirage/resolve/76c1e9e53381aca8fc3843c636216c96ff220122/mirage.cact"
    private const val WEIGHTS_SHA256 = "4249a0f7515272ff76b9414bec17d7e7daf84b15b66c7fb4f17fce1e66f9f237"
    private const val MIRAGE_BIT = 4 // CACTUS_VISION in cactus.h
    // Ask only for text, with room for a full nutrition table.
    private const val OPTIONS = """{"sections":["text"],"max_text_lines":256}"""

    private val lock = Any()
    @Volatile private var libLoaded: Boolean? = null
    @Volatile private var libError: String? = null
    @Volatile private var modelLoaded = false

    private fun weightsFile(ctx: Context) = File(File(ctx.filesDir, "mirage"), "mirage.cact")

    // The phone's main ABI. (x86 emulators also list arm64-v8a, through translation, but run the x86 build.)
    private fun arm64() = Build.SUPPORTED_ABIS.firstOrNull() == "arm64-v8a"

    private fun loadLibrary(): Boolean {
        libLoaded?.let { return it }
        synchronized(lock) {
            libLoaded?.let { return it }
            val ok = try {
                if (!BuildConfig.WITH_MIRAGE) {
                    libError = "this build doesn't include the Mirage engine"
                    false
                } else if (!arm64()) {
                    libError = "Mirage needs a 64-bit ARM phone"
                    false
                } else {
                    System.loadLibrary("barcode_mirage")
                    true
                }
            } catch (e: Throwable) {
                Log.w(TAG, "engine didn't load", e)
                libError = "the engine didn't load on this phone (${e.javaClass.simpleName})"
                false
            }
            libLoaded = ok
            return ok
        }
    }

    fun status(ctx: Context): JSONObject {
        val supported = loadLibrary()
        val f = weightsFile(ctx)
        val installed = supported && f.isFile && f.length() > 1_000_000
        return JSONObject()
            .put("supported", supported)
            .put("installed", installed)
            .put("sizeMB", if (f.isFile) f.length() / 1_000_000L else 22L)
            .apply { if (!supported) put("reason", libError ?: "not available") }
    }

    /** Downloads the weights, checks them, and test-loads them into the engine. */
    fun download(ctx: Context, progress: (Int) -> Unit): JSONObject {
        if (!loadLibrary()) return JSONObject().put("ok", false).put("error", libError ?: "not available")
        val f = weightsFile(ctx)
        f.parentFile?.mkdirs()
        val part = File(f.parentFile, "mirage.cact.part")
        var conn: HttpURLConnection? = null
        try {
            conn = (URL(WEIGHTS_URL).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 30_000
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", "Barcode/1.0 (Android)")
            }
            val code = conn.responseCode
            if (code !in 200..299) return JSONObject().put("ok", false).put("error", "download failed (HTTP $code)")
            val total = conn.contentLengthLong
            val md = MessageDigest.getInstance("SHA-256")
            var done = 0L
            var lastPct = -1
            conn.inputStream.use { input ->
                part.outputStream().use { out ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        md.update(buf, 0, n)
                        done += n
                        if (total > 0) {
                            val pct = ((done * 100) / total).toInt()
                            if (pct >= lastPct + 5) {
                                lastPct = pct
                                progress(pct)
                            }
                        }
                    }
                }
            }
            val sha = md.digest().joinToString("") { "%02x".format(it) }
            if (sha != WEIGHTS_SHA256) {
                part.delete()
                return JSONObject().put("ok", false).put("error", "the download didn't match the published file; try again")
            }
            if (f.exists()) f.delete()
            if (!part.renameTo(f)) return JSONObject().put("ok", false).put("error", "couldn't save the model")
            Log.i("BarcodeTest", "MIRAGE downloaded ${f.length()} bytes")
        } catch (e: Exception) {
            Log.w(TAG, "download failed", e)
            part.delete()
            return JSONObject().put("ok", false).put("error", "download failed (${e.javaClass.simpleName}); check the internet")
        } finally {
            conn?.disconnect()
        }
        // Make sure this engine can actually use it before calling it ready.
        val err = ensureModel(ctx)
        if (err != null) {
            f.delete()
            return JSONObject().put("ok", false).put("error", err)
        }
        return JSONObject().put("ok", true)
    }

    fun remove(ctx: Context): Boolean {
        synchronized(lock) {
            modelLoaded = false
            File(ctx.filesDir, "mirage").deleteRecursively()
        }
        return true
    }

    /** Loads the weights into the engine once. Returns an error message, or null when ready. */
    private fun ensureModel(ctx: Context): String? {
        if (!loadLibrary()) return libError ?: "not available"
        synchronized(lock) {
            if (modelLoaded) return null
            val f = weightsFile(ctx)
            if (!f.isFile) return "Mirage isn't downloaded"
            val code = try {
                MirageNative.loadFile(f.absolutePath)
            } catch (e: Throwable) {
                return "the engine failed to start (${e.javaClass.simpleName})"
            }
            if (code < 0) return "the engine couldn't load the model: ${MirageNative.lastError().ifEmpty { "code $code" }}"
            if ((MirageNative.models() and MIRAGE_BIT) == 0) return "that file isn't the Mirage vision model"
            modelLoaded = true
            Log.i("BarcodeTest", "MIRAGE model loaded")
            return null
        }
    }

    /** Reads the text in a photo. Returns (json, null) or (null, error). */
    fun describeText(ctx: Context, bmp: Bitmap): Pair<JSONObject?, String?> {
        val err = ensureModel(ctx)
        if (err != null) return null to err
        return try {
            val rgb = LabelReader.rgbBytes(bmp)
            val out = synchronized(lock) { MirageNative.describe(rgb, bmp.width, bmp.height, OPTIONS) }
            if (out == null) {
                null to "Mirage couldn't read it: ${MirageNative.lastError()}"
            } else {
                JSONObject(String(out, Charsets.UTF_8)) to null
            }
        } catch (e: Throwable) {
            Log.w(TAG, "describe failed", e)
            null to "Mirage failed (${e.javaClass.simpleName})"
        }
    }
}

/** The C functions in libbarcode_mirage.so (src/main/cpp/mirage_jni.cpp). */
object MirageNative {
    @JvmStatic external fun loadFile(path: String): Int
    @JvmStatic external fun models(): Int
    @JvmStatic external fun lastError(): String
    /** Packed RGB in, the engine's JSON out as UTF-8 bytes (or null on failure). */
    @JvmStatic external fun describe(rgb: ByteArray, width: Int, height: Int, options: String): ByteArray?
}
