package com.shreyas.barcode

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.util.Log
import android.view.HapticFeedbackConstants
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/**
 * Hosts the app screens (assets/www) and gives them what a web page can't do on its own:
 * the barcode scanner, label photos read on the phone (ML Kit, and Mirage as an experiment),
 * Open Food Facts lookups, and sharing.
 */
class MainActivity : ComponentActivity() {

    companion object {
        private const val TAG = "Barcode"
        private const val CLAUDE = "com.anthropic.claude"
        private const val LIGHT_BG = "#EEF6F3"
        private const val DARK_BG = "#081412"
        private val restarts = mutableListOf<Long>()
        private val work = Executors.newFixedThreadPool(2)
    }

    private lateinit var root: FrameLayout
    private lateinit var web: WebView
    @Volatile private var pageReady = false
    private var launch = JSONObject()
    @Volatile private var insetTop = 0f
    @Volatile private var insetBottom = 0f
    @Volatile private var keyboardOpen = false

    // A label photo being taken or picked: which request it answers and which readers to run.
    private data class Pending(val reqId: String, val engines: String, val file: File?)
    @Volatile private var pending: Pending? = null

    private val takePicture = registerForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val p = pending
        onPhoto(if (ok && p?.file != null) FileProvider.getUriForFile(this, "$packageName.files", p.file) else null)
    }

    private val pickPhoto = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> onPhoto(uri) }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) window.isNavigationBarContrastEnforced = false
        root = FrameLayout(this)
        web = WebView(this)
        root.addView(web, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        setContentView(root)
        // The page draws under the status and gesture bars and is told how much room they take.
        // With the keyboard open, the page is lifted above it.
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val kb = insets.isVisible(WindowInsetsCompat.Type.ime()) && ime.bottom > bars.bottom
            v.setPadding(bars.left, 0, bars.right, if (kb) ime.bottom else 0)
            val d = resources.displayMetrics.density
            val top = bars.top / d
            val bottom = if (kb) 0f else bars.bottom / d
            if (top != insetTop || bottom != insetBottom || kb != keyboardOpen) {
                insetTop = top
                insetBottom = bottom
                keyboardOpen = kb
                emit("insets", JSONObject().put("top", top.toDouble()).put("bottom", bottom.toDouble()).put("keyboard", kb).toString())
            }
            WindowInsetsCompat.CONSUMED
        }
        applyBars(!isNight())
        Web.setup(this, web, Bridge(), "BarcodeNative", onOutside = { url -> openOutside(url) }, onGone = {
            // Restart the screen, but stop trying if the page keeps failing.
            pageReady = false
            val now = System.currentTimeMillis()
            restarts.removeAll { now - it > 60_000 }
            restarts.add(now)
            runOnUiThread { if (restarts.size > 2) finish() else recreate() }
        })
        readLaunch(intent)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!pageReady) {
                    moveTaskToBack(true)
                    return
                }
                web.evaluateJavascript("(window.Barcode&&window.Barcode.back)?window.Barcode.back():false") { r ->
                    if (r != "true") moveTaskToBack(true)
                }
            }
        })
        web.loadUrl("https://${Web.HOST}/index.html")
    }

    private fun isNight(): Boolean =
        (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    /** Light theme: dark status-bar icons on the light background. Night: light icons. */
    private fun applyBars(lightTheme: Boolean) {
        val bg = Color.parseColor(if (lightTheme) LIGHT_BG else DARK_BG)
        root.setBackgroundColor(bg)
        if (::web.isInitialized) web.setBackgroundColor(bg)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = lightTheme
            isAppearanceLightNavigationBars = lightTheme
        }
    }

    /** Sends an event to the page: window.Barcode.onNative(type, json). */
    fun emit(type: String, json: String) {
        if (!pageReady) return
        val js = "window.Barcode&&window.Barcode.onNative&&window.Barcode.onNative(${JSONObject.quote(type)},${JSONObject.quote(json)})"
        runOnUiThread {
            try {
                web.evaluateJavascript(js, null)
            } catch (e: Exception) {
                Log.w(TAG, "emit failed", e)
            }
        }
    }

    private fun reply(type: String, reqId: String, o: JSONObject) = emit(type, o.put("reqId", reqId).toString())

    private fun readLaunch(i: Intent?) {
        if (i == null) return
        // App shortcuts (long-press the icon): "scan" or "label".
        i.getStringExtra("action")?.let { if (it == "scan" || it == "label") launch.put("action", it) }
        if (!BuildConfig.DEBUG) return
        // Test build only: sample data and screens for the automatic emulator check.
        if (i.getBooleanExtra("demo", false)) launch.put("demo", true)
        if (i.getBooleanExtra("reset", false)) launch.put("reset", true)
        if (i.hasExtra("lite")) launch.put("lite", i.getBooleanExtra("lite", false))
        i.getStringExtra("screen")?.let { launch.put("screen", it) }
        i.getStringExtra("code")?.let { launch.put("code", it) }
        i.getStringExtra("open")?.let { launch.put("open", it) }
        i.getStringExtra("scrollTo")?.let { launch.put("scrollTo", it) }
        i.getStringExtra("theme")?.let { launch.put("theme", it) }
        i.getStringExtra("lookup")?.let { launch.put("lookup", it) }
        // A test picture pushed into the app's files by the CI check, read like a label photo.
        i.getStringExtra("ocrFile")?.let { name ->
            val f = File(filesDir, name)
            val engines = i.getStringExtra("engines") ?: "mlkit"
            work.execute {
                val r = try {
                    LabelReader.read(this, Uri.fromFile(f), engines)
                } catch (e: Throwable) {
                    JSONObject().put("ok", false).put("error", e.toString())
                }
                deliver("ocrtest", r)
            }
        }
    }

    /** Hands a launch value to the page now if it is showing, or when it asks (ready()). */
    private fun deliver(key: String, value: Any) {
        synchronized(this) {
            if (!pageReady) {
                launch.put(key, value)
                return
            }
        }
        emit("open", JSONObject().put(key, value).toString())
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val o = synchronized(this) {
            readLaunch(intent)
            if (pageReady && launch.length() > 0) launch.also { launch = JSONObject() } else null
        }
        if (o != null) emit("open", o.toString())
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        if (::web.isInitialized) web.settings.textZoom = textZoomFor(this)
        emit("night", JSONObject().put("night", isNight()).toString())
    }

    override fun onDestroy() {
        try {
            root.removeView(web)
            web.destroy()
        } catch (e: Exception) {
            Log.w(TAG, "cleanup", e)
        }
        super.onDestroy()
    }

    private fun openOutside(url: String): Boolean {
        if (!url.startsWith("https://")) return false
        runOnUiThread {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (e: Exception) {
                Log.w(TAG, "open url failed", e)
            }
        }
        return true
    }

    // ---------------- Barcode scanner ----------------

    private fun scan(reqId: String) {
        val options = GmsBarcodeScannerOptions.Builder()
            .setBarcodeFormats(Barcode.FORMAT_EAN_13, Barcode.FORMAT_EAN_8, Barcode.FORMAT_UPC_A, Barcode.FORMAT_UPC_E, Barcode.FORMAT_CODE_128, Barcode.FORMAT_ITF)
            .enableAutoZoom()
            .build()
        runOnUiThread {
            try {
                GmsBarcodeScanning.getClient(this, options).startScan()
                    .addOnSuccessListener { b ->
                        val code = b.rawValue.orEmpty()
                        Log.i("BarcodeTest", "SCANNED format=${b.format}")
                        reply("scan", reqId, JSONObject().put("ok", code.isNotEmpty()).put("code", code).put("format", formatName(b.format)).apply { if (code.isEmpty()) put("error", "empty") })
                    }
                    .addOnCanceledListener { reply("scan", reqId, JSONObject().put("ok", false).put("error", "cancelled")) }
                    .addOnFailureListener { e ->
                        Log.w(TAG, "scanner failed", e)
                        val msg = e.message.orEmpty()
                        val err = if (msg.contains("download", true) || msg.contains("not available", true) || msg.contains("module", true)) "no-scanner" else msg.ifEmpty { "failed" }
                        reply("scan", reqId, JSONObject().put("ok", false).put("error", err))
                    }
            } catch (e: Exception) {
                Log.w(TAG, "scanner unavailable", e)
                reply("scan", reqId, JSONObject().put("ok", false).put("error", "no-scanner"))
            }
        }
    }

    private fun formatName(f: Int) = when (f) {
        Barcode.FORMAT_EAN_13 -> "EAN_13"
        Barcode.FORMAT_EAN_8 -> "EAN_8"
        Barcode.FORMAT_UPC_A -> "UPC_A"
        Barcode.FORMAT_UPC_E -> "UPC_E"
        Barcode.FORMAT_CODE_128 -> "CODE_128"
        Barcode.FORMAT_ITF -> "ITF"
        else -> "OTHER"
    }

    // ---------------- Label photos ----------------

    private fun capture(reqId: String, source: String, engines: String) {
        val old = pending
        if (old != null) reply("capture", old.reqId, JSONObject().put("ok", false).put("error", "cancelled"))
        runOnUiThread {
            try {
                if (source == "gallery") {
                    pending = Pending(reqId, engines, null)
                    pickPhoto.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                } else {
                    val dir = File(cacheDir, "photos").apply { mkdirs() }
                    dir.listFiles()?.forEach { it.delete() }
                    val f = File(dir, "label-${System.currentTimeMillis()}.jpg")
                    pending = Pending(reqId, engines, f)
                    takePicture.launch(FileProvider.getUriForFile(this, "$packageName.files", f))
                }
            } catch (e: ActivityNotFoundException) {
                pending = null
                reply("capture", reqId, JSONObject().put("ok", false).put("error", if (source == "gallery") "no gallery app found" else "no camera app found"))
            } catch (e: Exception) {
                Log.w(TAG, "capture failed", e)
                pending = null
                reply("capture", reqId, JSONObject().put("ok", false).put("error", e.message ?: "failed"))
            }
        }
    }

    private fun onPhoto(uri: Uri?) {
        val p = pending ?: return
        pending = null
        if (uri == null) {
            p.file?.delete()
            reply("capture", p.reqId, JSONObject().put("ok", false).put("error", "cancelled"))
            return
        }
        work.execute {
            val r = try {
                LabelReader.read(this, uri, p.engines)
            } catch (e: Throwable) {
                Log.w(TAG, "reading the photo failed", e)
                JSONObject().put("ok", false).put("error", e.message ?: "couldn't read the photo")
            } finally {
                // Photos are read on the phone and not kept.
                p.file?.delete()
            }
            reply("capture", p.reqId, r)
        }
    }

    // ---------------- Sharing ----------------

    private fun shareText(text: String, target: String): String {
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
        val hasClaude = packageManager.getLaunchIntentForPackage(CLAUDE) != null
        val useClaude = target == "claude" && hasClaude
        runOnUiThread {
            try {
                if (useClaude) startActivity(Intent(send).setPackage(CLAUDE))
                else startActivity(Intent.createChooser(send, "Send to"))
            } catch (e: ActivityNotFoundException) {
                try {
                    startActivity(Intent.createChooser(send, "Send to"))
                } catch (e2: Exception) {
                    Log.w(TAG, "share failed", e2)
                }
            } catch (e: Exception) {
                Log.w(TAG, "share failed", e)
            }
        }
        return if (useClaude) "claude" else "chooser"
    }

    /** The score card picture (a PNG made by the page) goes out through the share sheet. */
    private fun shareImage(dataUrl: String, text: String): String {
        return try {
            val comma = dataUrl.indexOf(',')
            if (!dataUrl.startsWith("data:image/png;base64,") || comma < 0) return "bad"
            val bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT)
            val dir = File(cacheDir, "share").apply { mkdirs() }
            dir.listFiles()?.forEach { it.delete() }
            val f = File(dir, "barcode-score-${System.currentTimeMillis()}.png")
            f.writeBytes(bytes)
            val uri = FileProvider.getUriForFile(this, "$packageName.files", f)
            val send = Intent(Intent.ACTION_SEND)
                .setType("image/png")
                .putExtra(Intent.EXTRA_STREAM, uri)
                .putExtra(Intent.EXTRA_TEXT, text)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            send.clipData = ClipData.newRawUri("score", uri)
            runOnUiThread {
                try {
                    startActivity(Intent.createChooser(send, "Share score").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                } catch (e: Exception) {
                    Log.w(TAG, "share image failed", e)
                }
            }
            "ok"
        } catch (e: Exception) {
            Log.w(TAG, "share image failed", e)
            "failed"
        }
    }

    /** Everything the page can call, as window.BarcodeNative.*. Runs on a background thread. */
    inner class Bridge {
        @JavascriptInterface
        fun ready(): String = synchronized(this@MainActivity) { readyLocked() }

        private fun readyLocked(): String {
            pageReady = true
            val o = JSONObject()
                .put("inApp", true)
                .put("version", BuildConfig.VERSION_NAME)
                .put("sdk", Build.VERSION.SDK_INT)
                .put("debug", BuildConfig.DEBUG)
                .put("night", isNight())
                .put("claudeApp", packageManager.getLaunchIntentForPackage(CLAUDE) != null)
                .put("insetTop", insetTop.toDouble())
                .put("insetBottom", insetBottom.toDouble())
                .put("keyboard", keyboardOpen)
            val keys = launch.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                o.put(k, launch.get(k))
            }
            launch = JSONObject()
            return o.toString()
        }

        @JavascriptInterface
        fun scanBarcode(reqId: String) = scan(reqId)

        /** source: "camera" or "gallery"; engines: "mlkit", "mirage" or "both". */
        @JavascriptInterface
        fun captureText(reqId: String, source: String, engines: String) = capture(reqId, source, engines)

        /** Open Food Facts lookups only. The answer comes back as an "http" event with the same id. */
        @JavascriptInterface
        fun fetchText(reqId: String, url: String) {
            work.execute { reply("http", reqId, Net.get(url)) }
        }

        @JavascriptInterface
        fun shareText(text: String, target: String): String = this@MainActivity.shareText(text, target)

        @JavascriptInterface
        fun shareImage(dataUrl: String, text: String): String = this@MainActivity.shareImage(dataUrl, text)

        @JavascriptInterface
        fun openUrl(url: String): Boolean = openOutside(url)

        @JavascriptInterface
        fun setBars(lightTheme: Boolean) = runOnUiThread { applyBars(lightTheme) }

        @JavascriptInterface
        fun haptic() = runOnUiThread {
            val c = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
            web.performHapticFeedback(c)
        }

        @JavascriptInterface
        fun mirageStatus(): String = Mirage.status(this@MainActivity).toString()

        @JavascriptInterface
        fun mirageDownload(reqId: String) {
            work.execute {
                val r = Mirage.download(this@MainActivity) { pct ->
                    emit("mirage", JSONObject().put("state", "downloading").put("pct", pct).toString())
                }
                reply("mirage", reqId, r)
            }
        }

        @JavascriptInterface
        fun mirageRemove(): Boolean = Mirage.remove(this@MainActivity)

        /** Lines the CI emulator check looks for in the log. */
        @JavascriptInterface
        fun log(msg: String) {
            Log.i("BarcodeTest", msg.take(500))
        }
    }
}
