package com.shreyas.barcode

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import androidx.exifinterface.media.ExifInterface
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min

/**
 * Reads a label photo on the phone. ML Kit reads English (Latin script) and Hindi/Marathi
 * (Devanagari); Mirage is the optional experiment. Nothing is uploaded.
 *
 * The answer the page gets:
 * { ok, w, h, preview, results: [ {engine:"mlkit", ok, ms, ocr:{text, blocks:[{lines:[{text, box, words:[{text, box}]}]}]}},
 *                                 {engine:"mirage", ok, ms, json, w, h} ] }
 */
object LabelReader {
    private const val TAG = "BarcodeOcr"
    private const val MLKIT_MAX_SIDE = 2400
    private const val MIRAGE_MAX_SIDE = 1280

    private val latin by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }
    private val devanagari by lazy { TextRecognition.getClient(DevanagariTextRecognizerOptions.Builder().build()) }

    fun read(ctx: Context, uri: Uri, engines: String): JSONObject {
        val bmp = loadBitmap(ctx, uri, MLKIT_MAX_SIDE) ?: return JSONObject().put("ok", false).put("error", "couldn't open the photo")
        val results = JSONArray()
        if (engines != "mirage") results.put(mlkit(bmp))
        if (engines == "mirage" || engines == "both") results.put(mirage(ctx, bmp))
        return JSONObject()
            .put("ok", true)
            .put("w", bmp.width)
            .put("h", bmp.height)
            .put("preview", preview(bmp))
            .put("results", results)
    }

    // ---------------- ML Kit ----------------

    private class Line(val text: String, val box: Rect, val words: List<Pair<String, Rect>>, val block: Int)

    private fun mlkit(bmp: Bitmap): JSONObject {
        val t0 = SystemClock.elapsedRealtime()
        return try {
            val image = InputImage.fromBitmap(bmp, 0)
            val lat = Tasks.await(latin.process(image), 40, TimeUnit.SECONDS)
            val lines = lines(lat, 0).toMutableList()
            // Hindi and Marathi: the Devanagari reader replaces the Latin reader's attempt at those lines.
            val dev = try {
                Tasks.await(devanagari.process(image), 40, TimeUnit.SECONDS)
            } catch (e: Exception) {
                Log.w(TAG, "devanagari reader failed", e)
                null
            }
            var devCount = 0
            if (dev != null) {
                for (l in lines(dev, 10_000)) {
                    if (!hasDevanagari(l.text)) continue
                    lines.removeAll { overlap(it.box, l.box) > 0.4f }
                    lines.add(l)
                    devCount++
                }
            }
            val ms = SystemClock.elapsedRealtime() - t0
            val ocr = ocrJson(lines)
            Log.i("BarcodeTest", "MLKIT lines=${lines.size} devanagari=$devCount ms=$ms")
            JSONObject().put("engine", "mlkit").put("ok", lines.isNotEmpty()).put("ms", ms).put("ocr", ocr)
                .apply { if (lines.isEmpty()) put("error", "No text found.") }
        } catch (e: Exception) {
            Log.w(TAG, "ML Kit failed", e)
            JSONObject().put("engine", "mlkit").put("ok", false).put("ms", SystemClock.elapsedRealtime() - t0).put("error", e.message ?: "ML Kit failed")
        }
    }

    private fun lines(text: Text, blockBase: Int): List<Line> {
        val out = ArrayList<Line>()
        text.textBlocks.forEachIndexed { bi, b ->
            for (l in b.lines) {
                val box = l.boundingBox ?: continue
                val words = l.elements.mapNotNull { e -> e.boundingBox?.let { e.text to it } }
                out.add(Line(l.text, box, words, blockBase + bi))
            }
        }
        return out
    }

    private fun hasDevanagari(s: String) = s.any { it in 'ऀ'..'ॿ' }

    /** How much of the smaller box the two boxes share (0..1). */
    private fun overlap(a: Rect, b: Rect): Float {
        val r = Rect()
        if (!r.setIntersect(a, b)) return 0f
        val inter = r.width().toFloat() * r.height()
        val small = min(a.width().toFloat() * a.height(), b.width().toFloat() * b.height())
        return if (small <= 0f) 0f else inter / small
    }

    private fun box(r: Rect) = JSONArray().put(r.left).put(r.top).put(r.right).put(r.bottom)

    private fun ocrJson(lines: List<Line>): JSONObject {
        val blocks = JSONArray()
        val text = StringBuilder()
        // Keep the reader's own grouping, ordered top to bottom.
        val groups = lines.groupBy { it.block }.values.sortedBy { g -> g.minOf { it.box.top } }
        for (g in groups) {
            val ls = JSONArray()
            for (l in g.sortedWith(compareBy({ it.box.top }, { it.box.left }))) {
                val ws = JSONArray()
                for ((t, r) in l.words) ws.put(JSONObject().put("text", t).put("box", box(r)))
                ls.put(JSONObject().put("text", l.text).put("box", box(l.box)).put("words", ws))
                text.append(l.text).append('\n')
            }
            blocks.put(JSONObject().put("lines", ls))
        }
        return JSONObject().put("engine", "mlkit").put("text", text.toString().trim()).put("blocks", blocks)
    }

    // ---------------- Mirage (experiment) ----------------

    private fun mirage(ctx: Context, bmp: Bitmap): JSONObject {
        val t0 = SystemClock.elapsedRealtime()
        val small = scaled(bmp, MIRAGE_MAX_SIDE)
        val r = Mirage.describeText(ctx, small)
        val ms = SystemClock.elapsedRealtime() - t0
        Log.i("BarcodeTest", "MIRAGE ok=${r.first != null} ms=$ms")
        return if (r.first != null) {
            JSONObject().put("engine", "mirage").put("ok", true).put("ms", ms).put("json", r.first).put("w", small.width).put("h", small.height)
        } else {
            JSONObject().put("engine", "mirage").put("ok", false).put("ms", ms).put("error", r.second ?: "Mirage failed")
        }
    }

    // ---------------- Images ----------------

    /** Opens the photo upright, at most maxSide pixels on the long side, as a normal ARGB bitmap. */
    fun loadBitmap(ctx: Context, uri: Uri, maxSide: Int): Bitmap? {
        val decoded: Bitmap? = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                // Handles JPEG, HEIC and turns the photo upright from its EXIF data.
                ImageDecoder.decodeBitmap(ImageDecoder.createSource(ctx.contentResolver, uri)) { dec, info, _ ->
                    dec.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                    dec.isMutableRequired = false
                    val s = max(info.size.width, info.size.height)
                    if (s > maxSide) {
                        val f = maxSide.toFloat() / s
                        dec.setTargetSize(max(1, (info.size.width * f).toInt()), max(1, (info.size.height * f).toInt()))
                    }
                }
            } else {
                legacyDecode(ctx, uri, maxSide)
            }
        } catch (e: Exception) {
            Log.w(TAG, "decode failed", e)
            try {
                legacyDecode(ctx, uri, maxSide)
            } catch (e2: Exception) {
                null
            }
        }
        val bmp = decoded ?: return null
        val argb = if (bmp.config == Bitmap.Config.ARGB_8888) bmp else bmp.copy(Bitmap.Config.ARGB_8888, false)
        return scaled(argb, maxSide)
    }

    private fun legacyDecode(ctx: Context, uri: Uri, maxSide: Int): Bitmap? {
        val cr = ctx.contentResolver
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        cr.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        var sample = 1
        while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxSide) sample *= 2
        val opts = BitmapFactory.Options().apply {
            inSampleSize = sample
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        val raw = cr.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) } ?: return null
        val rotation = try {
            cr.openInputStream(uri)?.use { ExifInterface(it).rotationDegrees } ?: 0
        } catch (e: Exception) {
            0
        }
        if (rotation == 0) return raw
        val m = Matrix().apply { postRotate(rotation.toFloat()) }
        return Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, m, true)
    }

    private fun scaled(bmp: Bitmap, maxSide: Int): Bitmap {
        val s = max(bmp.width, bmp.height)
        if (s <= maxSide) return bmp
        val f = maxSide.toFloat() / s
        return Bitmap.createScaledBitmap(bmp, max(1, (bmp.width * f).toInt()), max(1, (bmp.height * f).toInt()), true)
    }

    /** A small picture for the photo tile on the label screen. */
    private fun preview(bmp: Bitmap): String {
        val small = scaled(bmp, 360)
        val out = ByteArrayOutputStream()
        small.compress(Bitmap.CompressFormat.JPEG, 70, out)
        return "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }

    /** Packed RGB bytes (3 per pixel), what Mirage takes. */
    fun rgbBytes(bmp: Bitmap): ByteArray {
        val w = bmp.width
        val h = bmp.height
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, 0, 0, w, h)
        val out = ByteArray(w * h * 3)
        var j = 0
        for (c in px) {
            out[j++] = (c shr 16 and 0xff).toByte()
            out[j++] = (c shr 8 and 0xff).toByte()
            out[j++] = (c and 0xff).toByte()
        }
        return out
    }
}
