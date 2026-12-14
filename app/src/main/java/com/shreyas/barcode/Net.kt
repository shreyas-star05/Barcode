package com.shreyas.barcode

import android.util.Log
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL

/** Open Food Facts lookups. Only openfoodfacts.org is reachable from the page. */
object Net {
    private const val UA = "Barcode/1.0 (Android; github.com/shreyas-star05/barcode)"
    private const val MAX_BYTES = 6 * 1024 * 1024

    private fun allowed(u: URL): Boolean {
        val host = u.host.lowercase()
        return u.protocol == "https" && (host == "openfoodfacts.org" || host.endsWith(".openfoodfacts.org"))
    }

    fun get(url: String): JSONObject {
        val u = try {
            URL(url)
        } catch (e: Exception) {
            return JSONObject().put("ok", false).put("status", 0).put("error", "bad url")
        }
        if (!allowed(u)) return JSONObject().put("ok", false).put("status", 0).put("error", "blocked")
        var conn: HttpURLConnection? = null
        return try {
            conn = (u.openConnection() as HttpURLConnection).apply {
                connectTimeout = 12_000
                readTimeout = 20_000
                requestMethod = "GET"
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", UA)
                setRequestProperty("Accept", "application/json")
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.use { input ->
                val out = ByteArrayOutputStream()
                val buf = ByteArray(16 * 1024)
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    out.write(buf, 0, n)
                    if (out.size() > MAX_BYTES) break
                }
                out.toString("UTF-8")
            } ?: ""
            Log.i("BarcodeTest", "HTTP $code ${u.host}${u.path} ${body.length}b")
            JSONObject().put("ok", true).put("status", code).put("body", body)
        } catch (e: Exception) {
            Log.w("BarcodeNet", "request failed: ${e.javaClass.simpleName}")
            JSONObject().put("ok", false).put("status", 0).put("error", "offline")
        } finally {
            conn?.disconnect()
        }
    }
}
