package com.stickermaker.audiostickers

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.util.Log
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.MimeTypeMap
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import androidx.webkit.ServiceWorkerClientCompat
import androidx.webkit.ServiceWorkerControllerCompat
import androidx.webkit.UserAgentMetadata
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.android.gms.common.moduleinstall.ModuleInstallStatusUpdate
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.common.MlKitException
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenter
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * WhatsApp Web inside a WebView (presented as desktop Chrome) plus an injected "Audio sticker"
 * panel that converts media and sends sound stickers through WhatsApp Web's own code.
 */
class MainActivity : ComponentActivity() {

    companion object {
        const val WA_URL = "https://web.whatsapp.com/"
        const val WA_ORIGIN = "https://web.whatsapp.com"
        const val SHARED_PREFIX = "https://web.whatsapp.com/__waas_shared__/"
        const val PREFS = "settings"
        const val KEY_LAYOUT = "layoutWidth"
        val LAYOUT_CHOICES = intArrayOf(600, 760, 980)
        val LAYOUT_LABELS = arrayOf("Narrow (600 px, bigger text)", "Medium (760 px)", "Wide (980 px, like a laptop)")
        val LAYOUT_LABELS_ES = arrayOf("Estrecha (600 px, texto más grande)", "Media (760 px)", "Ancha (980 px, como un portátil)")
        const val DEFAULT_LAYOUT = 760
        // Online meme sounds: myinstants.com's search and trending pages (its API asks for a key since December
        // 2026), and the sound files. The bridge only fetches these.
        val SOUNDS_PAGE = Regex("^https://www\\.myinstants\\.com/[a-z]{2}/(search|index)/[^#\\s]*$")
        const val MAX_PAGE_BYTES = 3 * 1024 * 1024
        const val SOUNDS_MEDIA = "https://www.myinstants.com/media/sounds/"
        const val MAX_SOUND_BYTES = 15 * 1024 * 1024
        // YouTube sounds (youtube.js): its search and player answers, and pieces of its sound files.
        val YT_APIS = setOf("search", "player", "visitor_id")
        val YT_HEADERS = setOf("User-Agent", "X-Goog-Visitor-Id", "X-Youtube-Client-Name", "X-Youtube-Client-Version")
        val YT_ID = Regex("[A-Za-z0-9_-]{11}")
        const val MAX_YT_JSON = 8 * 1024 * 1024
        const val MAX_YT_PIECE = 4 * 1024 * 1024L
        const val KEY_FAB_BOTTOM = "fabBottom"
        const val KEY_THEME = "theme"
        val THEMES = arrayOf("auto", "light", "dark")
        val THEME_LABELS = arrayOf("Auto (follow the phone)", "Light", "Dark")
        val THEME_LABELS_ES = arrayOf("Auto (como el móvil)", "Claro", "Oscuro")
        // Language of the panel and of the app's own messages: auto (the phone's), English or Spanish.
        const val KEY_LANG = "language"
        val LANGS = arrayOf("auto", "en", "es")
        val LANG_LABELS = arrayOf("Auto (follow the phone)", "English", "Español")
        val LANG_LABELS_ES = arrayOf("Auto (como el móvil)", "English", "Español")
        // Behind the status bar: WhatsApp Web's background in each theme.
        const val BAR_LIGHT = 0xFFFFFFFF.toInt()
        const val BAR_DARK = 0xFF111B21.toInt()
        // Behind the status and navigation bars while the panel is open: the panel's own background.
        const val PANEL_LIGHT = 0xFFF2F2F7.toInt()
        const val PANEL_DARK = 0xFF000000.toInt()
        val SCRIPT_FILES = listOf("i18n.js", "i18n-es.js", "theme.js", "logger.js", "focus.js", "effects.js", "cutedit.js", "matte.js", "parts.js", "smart.js", "audiofx.js", "slides.js", "convert.js", "youtube.js", "wa.js", "library.js", "packs.js", "ui.js", "link.js", "main.js")
        // Smart select for moving parts: EdgeTAM (Apache-2.0) as ONNX, fp16, from a pinned revision of
        // onnx-community/EdgeTAM-ONNX on Hugging Face. Downloaded once on request, checked byte for byte.
        const val SMART_URL = "https://huggingface.co/onnx-community/EdgeTAM-ONNX/resolve/9c77c7bff7fd0f3079585fa17af7f730ddc531ed/onnx/"
        data class SmartFile(val name: String, val size: Long, val sha256: String)
        val SMART_FILES = listOf(
            SmartFile("vision_encoder_fp16.onnx", 167617, "d8f560849085892866a5c652a600cafbbd301e11c15ff0d89c81e15fe91264ac"),
            SmartFile("vision_encoder_fp16.onnx_data", 9739536, "6a6741eb00b3049939675569818b207953cb13113a80ca9580c9c714d8646b38"),
            SmartFile("prompt_encoder_mask_decoder_fp16.onnx", 229799, "f6c0e539017b05ff12cd5be869f2a125d946dee10f6e79b64a7466dfceafafb9"),
            SmartFile("prompt_encoder_mask_decoder_fp16.onnx_data", 10454016, "bda4d98aef24b7589313f9771c8d2d6380716a256bf5c926326eaf5054097d5b"),
        )
    }

    private lateinit var web: WebView
    private lateinit var root: FrameLayout
    private lateinit var fab: ImageButton
    private var panelOpen = false
    private var pageScale = 0f // WhatsApp Web's zoom (screen pixels per page pixel), from onScaleChanged
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingPermission: PermissionRequest? = null
    private val sharedUris = ConcurrentHashMap<String, Uri>()
    private val sharedTypes = ConcurrentHashMap<String, String>()
    private val net = Executors.newFixedThreadPool(3)
    // One cut-out at a time: the model is big and the phone has one GPU.
    private val cutter = Executors.newSingleThreadExecutor()
    // One smart-select download at a time (a second request waits, then finds the files there).
    private val smartNet = Executors.newSingleThreadExecutor()
    private val segmenter: SubjectSegmenter by lazy {
        SubjectSegmentation.getClient(SubjectSegmenterOptions.Builder().enableForegroundBitmap().build())
    }
    // For GIFs and videos: only how sure it is that each pixel is in front (one byte per pixel per frame).
    private val maskSegmenter: SubjectSegmenter by lazy {
        SubjectSegmentation.getClient(SubjectSegmenterOptions.Builder().enableForegroundConfidenceMask().build())
    }
    // Once Play services has the remover, there is no need to ask again for every batch.
    @Volatile private var maskSegmenterReady = false
    private val pendingShared = mutableListOf<JSONObject>()
    private var docStartInjected = false
    private lateinit var injectedScript: String
    private lateinit var updater: Updater

    private val pickFiles = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val cb = fileCallback
        fileCallback = null
        if (cb == null) return@registerForActivityResult
        val data = res.data
        if (res.resultCode != RESULT_OK || data == null) {
            cb.onReceiveValue(null)
            return@registerForActivityResult
        }
        val uris = mutableListOf<Uri>()
        val clip = data.clipData
        if (clip != null) for (i in 0 until clip.itemCount) uris.add(clip.getItemAt(i).uri)
        else data.data?.let { uris.add(it) }
        cb.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
    }

    // WhatsApp's «Add sticker pack» dialog: the panel waits for its answer (request id, pack id).
    private var pendingAdd: Pair<String, String>? = null
    private val addPackDialog = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val (reqId, packId) = pendingAdd ?: return@registerForActivityResult
        pendingAdd = null
        // WhatsApp explains a refused pack in "validation_error" (meant for developers: it goes to the debug log).
        val err = res.data?.getStringExtra("validation_error")
        net.execute {
            val out = JSONObject().put("added", res.resultCode == RESULT_OK).put("code", res.resultCode).put("error", err ?: JSONObject.NULL)
                .put("where", packAddedJson(packId))
            netReply(reqId, true, out.toString())
        }
    }

    private val micPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val req = pendingPermission
        pendingPermission = null
        if (req == null) return@registerForActivityResult
        if (granted) req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else req.deny()
    }

    // ------------------------------------------------------------------ setup

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        injectedScript = buildInjectedScript()

        root = FrameLayout(this)
        web = WebView(this)
        root.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

        val size = (56 * resources.displayMetrics.density).toInt()
        fab = ImageButton(this).apply {
            setImageResource(R.drawable.ic_fab)
            setBackgroundResource(R.drawable.fab_bg)
            elevation = 8 * resources.displayMetrics.density
            contentDescription = tr("Audio sticker", "Sticker con sonido")
            setOnClickListener { web.evaluateJavascript("window.WAAS && WAAS.ui && WAAS.ui.toggle()", null) }
            setOnLongClickListener { showMenu(); true }
        }
        val lp = FrameLayout.LayoutParams(size, size, Gravity.BOTTOM or Gravity.END)
        val dp = resources.displayMetrics.density
        val savedBottom = getSharedPreferences(PREFS, MODE_PRIVATE).getInt(KEY_FAB_BOTTOM, (88 * dp).toInt())
        lp.setMargins(0, 0, (16 * dp).toInt(), savedBottom)
        root.addView(fab, lp)
        makeDraggable(fab, root)
        setContentView(root)

        // Edge-to-edge (targetSdk 35+): keep content clear of the system bars and the keyboard.
        root.setOnApplyWindowInsetsListener { v, insets ->
            val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
            val ime = insets.getInsets(WindowInsets.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
            WindowInsets.CONSUMED
        }

        configureWebView()
        // The page keeps its priority in the background too (linking finishes there while you type the code).
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        applyTheme()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                web.evaluateJavascript("(window.WAAS && WAAS.ui && WAAS.ui.back) ? WAAS.ui.back() : false") { r ->
                    if (r != "true") moveTaskToBack(true)
                }
            }
        })

        updater = Updater(this, net) { dialog() }
        handleShareIntent(intent)
        if (savedInstanceState == null) {
            web.loadUrl(WA_URL)
            // After WhatsApp has had time to load, so the question does not get in the way.
            root.postDelayed({ if (!isFinishing) updater.autoCheck() }, 6000)
        } else web.restoreState(savedInstanceState)
    }

    override fun onResume() {
        super.onResume()
        if (::updater.isInitialized) updater.onResume()
    }

    // ------------------------------------------------------------------ theme

    private fun themeMode(): String = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_THEME, "auto").takeIf { it in THEMES } ?: "auto"

    private fun systemDark(): Boolean = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    private fun isDark(): Boolean = when (themeMode()) { "dark" -> true; "light" -> false; else -> systemDark() }

    /** Status and navigation bars: dark icons on the light theme, light icons on the dark one. */
    private fun applyTheme() {
        val dark = isDark()
        root.setBackgroundColor(if (panelOpen) (if (dark) PANEL_DARK else PANEL_LIGHT) else if (dark) BAR_DARK else BAR_LIGHT)
        web.setBackgroundColor(if (dark) BAR_DARK else BAR_LIGHT)
        val lightBars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        window.insetsController?.setSystemBarsAppearance(if (dark) 0 else lightBars, lightBars)
    }

    private fun setThemeMode(mode: String, tellPage: Boolean) {
        if (mode !in THEMES) return
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_THEME, mode).apply()
        applyTheme()
        if (tellPage) web.evaluateJavascript("window.WAAS && WAAS.theme && WAAS.theme.set(${JSONObject.quote(mode)}, true)", null)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        applyTheme()
        web.evaluateJavascript("window.WAAS && WAAS.theme && WAAS.theme._system(${systemDark()})", null)
    }

    // ------------------------------------------------------------------ language

    private fun langMode(): String = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_LANG, "auto").takeIf { it in LANGS } ?: "auto"

    fun spanish(): Boolean = when (langMode()) { "es" -> true; "en" -> false; else -> java.util.Locale.getDefault().language == "es" }

    /** The text in the chosen language. */
    fun tr(en: String, es: String): String = if (spanish()) es else en

    private fun chooseLanguage() {
        dialog()
            .setTitle(tr("Language", "Idioma"))
            .setSingleChoiceItems(if (spanish()) LANG_LABELS_ES else LANG_LABELS, LANGS.indexOf(langMode())) { d, which ->
                d.dismiss()
                if (LANGS[which] == langMode()) return@setSingleChoiceItems
                getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_LANG, LANGS[which]).apply()
                web.reload() // the panel is built in one language: reload WhatsApp to rebuild it
            }
            .setNegativeButton(tr("Cancel", "Cancelar"), null)
            .show()
    }

    /** Dialogs in the chosen theme. */
    private fun dialog() = AlertDialog.Builder(this, if (isDark()) android.R.style.Theme_DeviceDefault_Dialog_Alert else android.R.style.Theme_DeviceDefault_Light_Dialog_Alert)

    private fun chooseTheme() {
        dialog()
            .setTitle(tr("Theme", "Tema"))
            .setSingleChoiceItems(if (spanish()) THEME_LABELS_ES else THEME_LABELS, THEMES.indexOf(themeMode())) { d, which ->
                setThemeMode(THEMES[which], true)
                d.dismiss()
            }
            .setNegativeButton(tr("Cancel", "Cancelar"), null)
            .show()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleShareIntent(intent)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        WebView.setWebContentsDebuggingEnabled(true)
        val s = web.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.mediaPlaybackRequiresUserGesture = false
        s.useWideViewPort = true
        s.loadWithOverviewMode = true
        s.setSupportZoom(true)
        s.builtInZoomControls = true
        s.displayZoomControls = false
        s.allowFileAccess = false
        s.allowContentAccess = true
        s.javaScriptCanOpenWindowsAutomatically = false
        s.cacheMode = WebSettings.LOAD_DEFAULT

        // WhatsApp Web only runs on desktop browsers: present the WebView's own Chromium as desktop Chrome on Linux.
        val def = WebSettings.getDefaultUserAgent(this)
        val full = Regex("Chrome/([\\d.]+)").find(def)?.groupValues?.get(1) ?: "140.0.0.0"
        val major = full.substringBefore('.')
        s.userAgentString = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/$major.0.0.0 Safari/537.36"
        if (WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
            try {
                val brands = listOf(
                    UserAgentMetadata.BrandVersion.Builder().setBrand("Chromium").setMajorVersion(major).setFullVersion(full).build(),
                    UserAgentMetadata.BrandVersion.Builder().setBrand("Google Chrome").setMajorVersion(major).setFullVersion(full).build(),
                    UserAgentMetadata.BrandVersion.Builder().setBrand("Not_A Brand").setMajorVersion("24").setFullVersion("24.0.0.0").build(),
                )
                val md = UserAgentMetadata.Builder()
                    .setBrandVersionList(brands)
                    .setFullVersion(full)
                    .setPlatform("Linux")
                    .setPlatformVersion("6.0.0")
                    .setArchitecture("x86")
                    .setBitness(64)
                    .setMobile(false)
                    .setModel("")
                    .build()
                WebSettingsCompat.setUserAgentMetadata(s, md)
            } catch (e: Throwable) { /* keep the plain user agent */ }
        }

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true)

        web.addJavascriptInterface(Bridge(), "WAASAndroid")

        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(web, injectedScript, setOf(WA_ORIGIN))
            docStartInjected = true
        }

        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE)) {
            ServiceWorkerControllerCompat.getInstance().setServiceWorkerClient(object : ServiceWorkerClientCompat() {
                override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? = serveShared(request.url)
            })
        }

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? = serveShared(request.url)

            override fun onScaleChanged(view: WebView, oldScale: Float, newScale: Float) {
                pageScale = newScale
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                val host = url.host ?: return false
                if (url.scheme == "https" && host == "web.whatsapp.com") return false
                // Everything else (help pages, links in chats) opens in the normal browser.
                try { startActivity(Intent(Intent.ACTION_VIEW, url)) } catch (e: ActivityNotFoundException) { /* ignore */ }
                return true
            }

            // A new page starts with the panel closed (it may have been open: Settings can reload WhatsApp),
            // so the button that opens it has to be there again.
            override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                showPanel(false)
            }

            override fun onPageFinished(view: WebView, url: String) {
                if (!docStartInjected && url.startsWith(WA_URL)) view.evaluateJavascript(injectedScript, null)
                deliverShared()
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                // Only the panel's own log lines; WhatsApp's console stays out of logcat.
                if (m.message().contains("[WAAS]")) Log.i("WAAS", m.message().take(1000))
                return true
            }

            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                val mimes = params.acceptTypes
                    .flatMap { it.split(',') }
                    .map { it.trim().lowercase() }
                    .filter { it.isNotEmpty() }
                    .map { if (it.startsWith(".")) MimeTypeMap.getSingleton().getMimeTypeFromExtension(it.drop(1)) ?: "*/*" else it }
                    .distinct()
                val intent = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
                when {
                    mimes.isEmpty() || mimes.contains("*/*") -> intent.type = "*/*"
                    mimes.size == 1 -> intent.type = mimes[0]
                    else -> {
                        intent.type = "*/*"
                        intent.putExtra(Intent.EXTRA_MIME_TYPES, mimes.toTypedArray())
                    }
                }
                if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                return try {
                    pickFiles.launch(intent)
                    true
                } catch (e: ActivityNotFoundException) {
                    fileCallback = null
                    callback.onReceiveValue(null)
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val wantsAudio = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                    if (request.origin.host != "web.whatsapp.com" || !wantsAudio) {
                        request.deny()
                        return@runOnUiThread
                    }
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                    } else {
                        pendingPermission?.deny()
                        pendingPermission = request
                        micPermission.launch(Manifest.permission.RECORD_AUDIO)
                    }
                }
            }
        }

        web.setDownloadListener { url, _, _, _, _ ->
            if (url.startsWith("http")) try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (e: Exception) { /* ignore */ }
        }
    }

    /** Lets the floating button be dragged up and down (so it never hides WhatsApp's buttons). Taps still work. */
    @SuppressLint("ClickableViewAccessibility")
    private fun makeDraggable(v: View, parent: View) {
        val slop = 12 * resources.displayMetrics.density
        var downY = 0f
        var startBottom = 0
        var dragging = false
        v.setOnTouchListener { view, ev ->
            val lp = view.layoutParams as FrameLayout.LayoutParams
            when (ev.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> {
                    downY = ev.rawY; startBottom = lp.bottomMargin; dragging = false
                    view.animate().scaleX(0.9f).scaleY(0.9f).setStartDelay(0).setDuration(90).start()
                }
                android.view.MotionEvent.ACTION_MOVE -> {
                    val dy = ev.rawY - downY
                    if (!dragging && kotlin.math.abs(dy) > slop) {
                        dragging = true
                        view.cancelLongPress()
                    }
                    if (dragging) {
                        val max = parent.height - parent.paddingTop - parent.paddingBottom - view.height
                        lp.bottomMargin = (startBottom - dy).toInt().coerceIn(0, maxOf(0, max))
                        view.layoutParams = lp
                    }
                }
                android.view.MotionEvent.ACTION_UP, android.view.MotionEvent.ACTION_CANCEL -> {
                    view.animate().scaleX(1f).scaleY(1f).setStartDelay(0).setDuration(160).start()
                    if (dragging) {
                        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putInt(KEY_FAB_BOTTOM, lp.bottomMargin).apply()
                        dragging = false
                        return@setOnTouchListener true // swallow the click after a drag
                    }
                }
            }
            false
        }
    }

    /** Concatenates the injected scripts, preceded by the layout width (viewport) setup. */
    private fun buildInjectedScript(): String {
        val sb = StringBuilder()
        sb.append("(function(){if(window.top!==window||window.__waasInjected)return;window.__waasInjected=true;\n")
        sb.append("window.WAAS_PLATFORM={android:true,layoutWidth:").append(layoutWidth()).append(",appVersion:")
            .append(JSONObject.quote(appVersion())).append("};\n")
        for (f in SCRIPT_FILES) {
            sb.append("try{\n")
            sb.append(assets.open("waas/$f").bufferedReader().use { it.readText() })
            sb.append("\n}catch(e){console.error('[WAAS] ").append(f).append("',e);}\n")
        }
        sb.append("})();")
        return sb.toString()
    }

    /**
     * The sticker panel is a phone screen, not a web page: while it is open, pinch-zoom is off, and if WhatsApp
     * Web was zoomed in, it goes back to its normal size first (the panel shares the page, and so its zoom).
     * When the panel closes, WhatsApp Web can be zoomed again.
     */
    private fun lockZoom(on: Boolean) {
        val s = web.settings
        if (!on) { s.setSupportZoom(true); return }
        val fit = if (web.width > 0) web.width.toFloat() / layoutWidth() else 0f
        if (fit > 0f && pageScale > fit * 1.02f) {
            try { web.zoomBy((fit / pageScale).coerceIn(0.02f, 50f)) } catch (e: Exception) { Log.w("WAAS", "zoom reset: ${e.message}") }
        }
        // After the zoom-out has been applied: no more pinching while the panel is open.
        web.postDelayed({ if (panelOpen) s.setSupportZoom(false) }, 250)
    }

    /** The panel opened or closed: colours, zoom and the floating button follow. */
    private fun showPanel(visible: Boolean) {
        panelOpen = visible
        applyTheme()
        lockZoom(visible)
        if (visible) fab.visibility = View.GONE
        else if (fab.visibility != View.VISIBLE) {
            // Pops back in once the panel has slid away.
            fab.scaleX = 0.6f; fab.scaleY = 0.6f; fab.alpha = 0f
            fab.visibility = View.VISIBLE
            fab.animate().scaleX(1f).scaleY(1f).alpha(1f).setStartDelay(180).setDuration(220).start()
        }
    }

    private fun layoutWidth(): Int = getSharedPreferences(PREFS, MODE_PRIVATE).getInt(KEY_LAYOUT, DEFAULT_LAYOUT)

    private fun appVersion(): String = try {
        packageManager.getPackageInfo(packageName, 0).versionName ?: "?"
    } catch (e: Exception) { "?" }

    // ------------------------------------------------------------------ long-press menu

    private fun showMenu() {
        val items = if (spanish()) arrayOf("Tema…", "Ancho de la página…", "Recargar WhatsApp", "Buscar actualizaciones", "Compartir registro de depuración", "Acerca de", "Idioma…")
            else arrayOf("Theme…", "Page width…", "Reload WhatsApp", "Check for updates", "Share debug log", "About", "Language…")
        dialog()
            .setTitle("Audio Stickers ${appVersion()}")
            .setItems(items) { _, which ->
                when (which) {
                    0 -> chooseTheme()
                    1 -> chooseLayout()
                    2 -> web.reload()
                    3 -> updater.check(manual = true)
                    4 -> web.evaluateJavascript("window.WAAS && WAAS.ui && WAAS.ui.shareLog && WAAS.ui.shareLog()", null)
                    6 -> chooseLanguage()
                    5 -> dialog()
                        .setTitle(tr("About", "Acerca de"))
                        .setMessage(if (spanish())
                            "Herramienta no oficial. Abre WhatsApp Web y añade un panel para crear stickers con sonido.\n\n" +
                                "Toca el botón verde para abrir el panel. Mantenlo pulsado para ver este menú.\n\n" +
                                "El código de conversión y envío está adaptado de WA-audio-stickers de Shirtep " +
                                "(PolyForm Noncommercial 1.0.0) y de su versión en inglés de vish-4-1."
                        else
                            "Unofficial tool. Runs WhatsApp Web and adds a panel to create stickers with sound.\n\n" +
                                "Tap the green button to open the panel. Long-press it for this menu.\n\n" +
                                "Conversion and sending code adapted from WA-audio-stickers by Shirtep " +
                                "(PolyForm Noncommercial 1.0.0) and its English fork by vish-4-1."
                        )
                        .setPositiveButton("OK", null)
                        .show()
                }
            }
            .show()
    }

    private fun chooseLayout() {
        val current = LAYOUT_CHOICES.indexOf(layoutWidth()).coerceAtLeast(0)
        dialog()
            .setTitle(tr("WhatsApp page width", "Ancho de la página de WhatsApp"))
            .setSingleChoiceItems(if (spanish()) LAYOUT_LABELS_ES else LAYOUT_LABELS, current) { d, which ->
                getSharedPreferences(PREFS, MODE_PRIVATE).edit().putInt(KEY_LAYOUT, LAYOUT_CHOICES[which]).apply()
                d.dismiss()
                Toast.makeText(this, tr("Restarting…", "Reiniciando…"), Toast.LENGTH_SHORT).show()
                recreateWithNewScript()
            }
            .setNegativeButton(tr("Cancel", "Cancelar"), null)
            .show()
    }

    private fun recreateWithNewScript() {
        // Document-start scripts cannot be replaced in place: restart the activity.
        val i = Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TASK or Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(i)
        finish()
        Runtime.getRuntime().exit(0)
    }

    // ------------------------------------------------------------------ shared files

    private fun handleShareIntent(intent: Intent?) {
        if (intent == null) return
        val uris = mutableListOf<Uri>()
        when (intent.action) {
            Intent.ACTION_SEND -> {
                @Suppress("DEPRECATION")
                (intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM))?.let { uris.add(it) }
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                @Suppress("DEPRECATION")
                intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
            }
            else -> return
        }
        if (uris.isEmpty()) return
        synchronized(pendingShared) {
            for (u in uris) {
                val id = UUID.randomUUID().toString()
                sharedUris[id] = u
                var name = "shared"
                try {
                    contentResolver.query(u, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                        if (c.moveToFirst()) name = c.getString(0) ?: name
                    }
                } catch (e: Exception) { /* keep default */ }
                val type = contentResolver.getType(u) ?: intent.type ?: "application/octet-stream"
                pendingShared.add(JSONObject().put("url", SHARED_PREFIX + id).put("name", name).put("type", type))
            }
        }
        intent.action = null
        deliverShared()
    }

    private fun deliverShared() {
        if (!::web.isInitialized) return
        web.evaluateJavascript("window.WAAS && WAAS.ui && WAAS.ui.pullShared && WAAS.ui.pullShared()", null)
    }

    private fun serveShared(url: Uri): WebResourceResponse? {
        val s = url.toString()
        if (!s.startsWith(SHARED_PREFIX)) return null
        // Smart select: ONNX Runtime (bundled) and the model (downloaded), for the page's worker.
        val path = (url.path ?: "").removePrefix("/__waas_shared__/")
        if (path.startsWith("ort/") || path.startsWith("smart/")) return serveSmart(path)
        if (path.startsWith("yt/")) return youtubeThumb(path.removePrefix("yt/"))
        if (path.startsWith("pack/")) {
            val seg = path.split('/')
            val f = if (seg.size == 3 && PackStore.validId(seg[1]) && PackStore.validFile(seg[2])) File(PackStore.packDir(this, seg[1]), seg[2]) else null
            if (f == null || !f.isFile) return WebResourceResponse("text/plain", "utf-8", 404, "Not found", mapOf(), null)
            val type = when { f.name.endsWith(".webp") -> "image/webp"; f.name.endsWith(".png") -> "image/png"; else -> "audio/ogg" }
            return WebResourceResponse(type, null, 200, "OK", mapOf("Cache-Control" to "no-store"), f.inputStream())
        }
        // Files bundled with the app (the meme caption font), served on WhatsApp's origin.
        val asset = s.removePrefix(SHARED_PREFIX).removePrefix("asset/")
        if (asset != s.removePrefix(SHARED_PREFIX)) {
            if (!Regex("[a-z0-9_-]+\\.ttf").matches(asset)) return WebResourceResponse("text/plain", "utf-8", 404, "Not found", mapOf(), null)
            return try {
                WebResourceResponse("font/ttf", null, 200, "OK", mapOf("Cache-Control" to "max-age=86400"), assets.open("waas/fonts/$asset"))
            } catch (e: Exception) {
                WebResourceResponse("text/plain", "utf-8", 404, "Not found", mapOf(), null)
            }
        }
        val uri = sharedUris[s.removePrefix(SHARED_PREFIX)] ?: return WebResourceResponse("text/plain", "utf-8", 404, "Not found", mapOf(), null)
        return try {
            val type = sharedTypes[s.removePrefix(SHARED_PREFIX)] ?: contentResolver.getType(uri) ?: "application/octet-stream"
            WebResourceResponse(type, null, 200, "OK", mapOf("Cache-Control" to "no-store"), contentResolver.openInputStream(uri))
        } catch (e: Exception) {
            WebResourceResponse("text/plain", "utf-8", 500, "Error", mapOf(), null)
        }
    }

    private fun serveSmart(path: String): WebResourceResponse {
        val notFound = WebResourceResponse("text/plain", "utf-8", 404, "Not found", mapOf(), null)
        // Same-origin, and fine for a page that requires CORP/COEP (WhatsApp's does).
        val headers = mapOf("Cache-Control" to "no-store", "Cross-Origin-Resource-Policy" to "same-origin", "Cross-Origin-Embedder-Policy" to "require-corp")
        return try {
            if (path.startsWith("ort/")) {
                val name = path.removePrefix("ort/")
                if (!Regex("[a-z0-9._-]+\\.(js|mjs|wasm)").matches(name)) return notFound
                val type = if (name.endsWith(".wasm")) "application/wasm" else "text/javascript"
                WebResourceResponse(type, if (type == "text/javascript") "utf-8" else null, 200, "OK", headers, assets.open("waas/ort/$name"))
            } else {
                val f = SMART_FILES.find { it.name == path.removePrefix("smart/") } ?: return notFound
                val file = File(smartDir(), f.name)
                if (file.length() != f.size) return notFound
                WebResourceResponse("application/octet-stream", null, 200, "OK", headers, file.inputStream())
            }
        } catch (e: Exception) {
            notFound
        }
    }

    // ------------------------------------------------------------------ smart select model

    private fun smartDir() = File(filesDir, "smart")
    private fun smartReady() = SMART_FILES.all { File(smartDir(), it.name).length() == it.size }

    /**
     * status → {ready, mb}; get → downloads what is missing (progress: percent as text), resuming a
     * cut-off download, and checks every file's SHA-256; remove → deletes it; engine → runs ort-page.js on the page (no worker).
     */
    private fun smartModel(id: String, action: String) {
        when (action) {
            "status" -> netReply(id, true, JSONObject().put("ready", smartReady()).put("mb", Math.round(SMART_FILES.sumOf { it.size } / 1e6)).toString())
            // Runs ONNX Runtime and smart select's code on the page itself, for WebViews that will not start
            // its worker. Only this file from the app's assets; it runs like the panel's own scripts.
            "engine" -> runOnUiThread {
                try {
                    val js = assets.open("waas/ort/ort-page.js").bufferedReader().use { it.readText() }
                    web.evaluateJavascript(js) { netReply(id, true, "{}") }
                } catch (e: Exception) {
                    netReply(id, false, tr("Could not start smart select on the page: ", "No se pudo iniciar la selección inteligente en la página: ") + e.message)
                }
            }
            "remove" -> smartNet.execute {
                smartDir().deleteRecursively()
                netReply(id, true, "{}")
            }
            "get" -> smartNet.execute {
                try {
                    val dir = smartDir().apply { mkdirs() }
                    val total = SMART_FILES.sumOf { it.size }
                    var before = SMART_FILES.filter { File(dir, it.name).length() == it.size }.sumOf { it.size }
                    var lastPct = -1
                    val report = { got: Long ->
                        val pct = (100 * (before + got) / total).toInt()
                        if (pct != lastPct) { lastPct = pct; netProgress(id, pct.toString()) }
                    }
                    report(0)
                    for (f in SMART_FILES) {
                        val out = File(dir, f.name)
                        if (out.length() == f.size) continue
                        smartFetch(f, File(dir, f.name + ".part"), report)
                        val tmp = File(dir, f.name + ".part")
                        if (!tmp.renameTo(out)) throw Exception(tr("Could not save the smart select files", "No se pudieron guardar los archivos de la selección inteligente"))
                        before += f.size
                    }
                    netReply(id, true, JSONObject().put("ready", true).toString())
                } catch (e: Exception) {
                    Log.w("AudioStickers", "smart download", e)
                    val msg = when (e) {
                        is java.net.UnknownHostException -> tr("No internet connection. Try again when you are online.", "No hay conexión a internet. Vuelve a intentarlo cuando tengas conexión.")
                        is java.net.SocketTimeoutException -> tr("The download stalled. Try again: it goes on where it stopped.", "La descarga se atascó. Vuelve a intentarlo: sigue donde se quedó.")
                        else -> e.message ?: e.toString()
                    }
                    netReply(id, false, msg)
                }
            }
            else -> netReply(id, false, "Unknown request")
        }
    }

    /** Downloads one file into tmp (going on from what tmp already has), checking its size and SHA-256. */
    private fun smartFetch(f: SmartFile, tmp: File, report: (Long) -> Unit) {
        var have = if (tmp.exists() && tmp.length() < f.size) tmp.length() else 0L
        if (have == 0L) tmp.delete()
        val c = URL(SMART_URL + f.name).openConnection() as HttpURLConnection
        c.connectTimeout = 15000
        c.readTimeout = 30000
        c.instanceFollowRedirects = true
        c.setRequestProperty("User-Agent", "AudioStickers/${appVersion()} (Android)")
        if (have > 0) c.setRequestProperty("Range", "bytes=$have-")
        val code = c.responseCode
        if (code == 200) have = 0L else if (code != 206) throw Exception(tr("The download failed (HTTP $code). Try again later.", "La descarga falló (HTTP $code). Vuelve a intentarlo más tarde."))
        val md = MessageDigest.getInstance("SHA-256")
        if (have > 0) tmp.inputStream().use { input ->
            val buf = ByteArray(256 * 1024)
            while (true) { val n = input.read(buf); if (n < 0) break; md.update(buf, 0, n) }
        }
        c.inputStream.use { input ->
            java.io.FileOutputStream(tmp, have > 0).use { out ->
                val buf = ByteArray(256 * 1024)
                var got = have
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    got += n
                    if (got > f.size) throw Exception(tr("The download is not what was expected", "La descarga no es lo que se esperaba"))
                    md.update(buf, 0, n)
                    out.write(buf, 0, n)
                    report(got)
                }
            }
        }
        val sha = md.digest().joinToString("") { "%02x".format(it) }
        if (tmp.length() != f.size || sha != f.sha256) {
            tmp.delete()
            throw Exception(tr("The download was damaged. Try again.", "La descarga llegó dañada. Vuelve a intentarlo."))
        }
    }

    // ------------------------------------------------------------------ network (meme sounds)

    /** Answers a pending JS request: WAAS.net._done(id, ok, payload). */
    private fun netReply(id: String, ok: Boolean, payload: String) {
        runOnUiThread {
            web.evaluateJavascript("window.WAAS && WAAS.net && WAAS.net._done(${JSONObject.quote(id)}, $ok, ${JSONObject.quote(payload)})", null)
        }
    }

    private fun httpOpen(url: String): HttpURLConnection {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 15000
        c.readTimeout = 20000
        c.instanceFollowRedirects = true
        c.setRequestProperty("User-Agent", "AudioStickers/${appVersion()} (Android)")
        c.setRequestProperty("Accept", "text/html, application/json;q=0.9, audio/*;q=0.9, */*;q=0.5")
        if (c.responseCode !in 200..299) throw Exception("HTTP ${c.responseCode}")
        return c
    }

    /** A page of sounds as text; "" when the site has none (it answers 404 for no results and past the last page). */
    private fun fetchPage(id: String, url: String) {
        if (!SOUNDS_PAGE.matches(url)) return netReply(id, false, "URL not allowed")
        net.execute {
            try {
                val c = httpOpen(url)
                if ((c.contentLengthLong) > MAX_PAGE_BYTES) throw Exception("Page too big")
                val text = c.inputStream.bufferedReader().use { r ->
                    val sb = StringBuilder()
                    val buf = CharArray(16 * 1024)
                    while (true) {
                        val n = r.read(buf)
                        if (n < 0) break
                        sb.appendRange(buf, 0, n)
                        if (sb.length > MAX_PAGE_BYTES) throw Exception("Page too big")
                    }
                    sb.toString()
                }
                netReply(id, true, text)
            } catch (e: Exception) {
                if (e.message == "HTTP 404") netReply(id, true, "") else netReply(id, false, e.message ?: e.toString())
            }
        }
    }

    private fun downloadSound(id: String, url: String) {
        if (!url.startsWith(SOUNDS_MEDIA)) return netReply(id, false, "URL not allowed")
        net.execute {
            try {
                val dir = File(cacheDir, "sounds").apply { mkdirs() }
                val hash = MessageDigest.getInstance("SHA-256").digest(url.toByteArray()).joinToString("") { "%02x".format(it) }.take(24)
                val ext = url.substringAfterLast('.', "mp3").take(5).lowercase()
                val f = File(dir, "$hash.$ext")
                var type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "audio/mpeg"
                if (!f.exists() || f.length() == 0L) {
                    val c = httpOpen(url)
                    c.contentType?.substringBefore(';')?.takeIf { it.startsWith("audio/") }?.let { type = it }
                    val tmp = File(dir, "$hash.part")
                    c.inputStream.use { input ->
                        tmp.outputStream().use { out ->
                            val buf = ByteArray(64 * 1024)
                            var total = 0
                            while (true) {
                                val n = input.read(buf)
                                if (n < 0) break
                                total += n
                                if (total > MAX_SOUND_BYTES) throw Exception(tr("Sound file is too big", "El archivo de sonido es demasiado grande"))
                                out.write(buf, 0, n)
                            }
                        }
                    }
                    tmp.renameTo(f)
                }
                val key = UUID.randomUUID().toString()
                sharedUris[key] = Uri.fromFile(f)
                sharedTypes[key] = type
                netReply(id, true, JSONObject().put("url", SHARED_PREFIX + key).put("type", type).put("size", f.length()).toString())
            } catch (e: Exception) {
                netReply(id, false, e.message ?: e.toString())
            }
        }
    }

    // ------------------------------------------------------------------ YouTube sounds (youtube.js)

    private fun readMax(input: java.io.InputStream, max: Int): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buf = ByteArray(64 * 1024)
        while (true) {
            val n = input.read(buf)
            if (n < 0) return out.toByteArray()
            out.write(buf, 0, n)
            if (out.size() > max) throw Exception("Answer too big")
        }
    }

    /** One of YouTube's own answers: json = {api, headers, body}. */
    private fun youtubeAsk(id: String, json: String) = net.execute {
        try {
            val o = JSONObject(json)
            val api = o.getString("api")
            if (api !in YT_APIS) throw Exception("Not allowed")
            val c = URL("https://www.youtube.com/youtubei/v1/$api?prettyPrint=false").openConnection() as HttpURLConnection
            c.connectTimeout = 15000
            c.readTimeout = 20000
            c.requestMethod = "POST"
            c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json")
            o.optJSONObject("headers")?.let { h -> for (k in h.keys()) if (k in YT_HEADERS) c.setRequestProperty(k, h.getString(k)) }
            c.outputStream.use { it.write(o.getString("body").toByteArray()) }
            if (c.responseCode != 200) throw Exception("HTTP ${c.responseCode}")
            netReply(id, true, String(c.inputStream.use { readMax(it, MAX_YT_JSON) }, Charsets.UTF_8))
        } catch (e: Exception) {
            netReply(id, false, netProblem(e))
        }
    }

    /** Bytes from..to of a YouTube sound file: json = {url, from, to, ua}; answers {url} (a file the page fetches). */
    private fun youtubePiece(id: String, json: String) = net.execute {
        try {
            val o = JSONObject(json)
            val url = URL(o.getString("url"))
            val from = o.getLong("from")
            val to = o.getLong("to")
            if (url.protocol != "https" || !url.host.endsWith(".googlevideo.com") || from < 0 || to < from || to - from >= MAX_YT_PIECE) throw Exception("Not allowed")
            val c = url.openConnection() as HttpURLConnection
            c.connectTimeout = 15000
            c.readTimeout = 20000
            c.setRequestProperty("User-Agent", o.getString("ua"))
            c.setRequestProperty("Range", "bytes=$from-$to")
            if (c.responseCode != 206) throw Exception("HTTP ${c.responseCode}")
            val data = c.inputStream.use { readMax(it, MAX_YT_PIECE.toInt()) }
            val dir = File(cacheDir, "youtube").apply { mkdirs() }
            dir.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 600_000 }?.forEach { it.delete() }
            val key = UUID.randomUUID().toString()
            val f = File(dir, key)
            f.writeBytes(data)
            sharedUris[key] = Uri.fromFile(f)
            sharedTypes[key] = "application/octet-stream"
            netReply(id, true, JSONObject().put("url", SHARED_PREFIX + key).toString())
        } catch (e: Exception) {
            netReply(id, false, netProblem(e))
        }
    }

    private fun netProblem(e: Exception): String = when (e) {
        is java.net.UnknownHostException, is java.net.ConnectException -> tr("No internet connection. Try again when you are online.", "No hay conexión a internet. Vuelve a intentarlo cuando la tengas.")
        is java.net.SocketTimeoutException -> tr("The connection is too slow. Try again.", "La conexión va demasiado lenta. Vuelve a intentarlo.")
        else -> e.message ?: e.toString()
    }

    /** A video's picture for the list of results. */
    private fun youtubeThumb(name: String): WebResourceResponse {
        val v = name.removeSuffix(".jpg")
        if (YT_ID.matches(v)) try {
            val c = URL("https://i.ytimg.com/vi/$v/mqdefault.jpg").openConnection() as HttpURLConnection
            c.connectTimeout = 8000
            c.readTimeout = 8000
            if (c.responseCode == 200) {
                val b = c.inputStream.use { readMax(it, 1024 * 1024) }
                return WebResourceResponse("image/jpeg", null, 200, "OK", mapOf("Cache-Control" to "max-age=86400"), b.inputStream())
            }
        } catch (e: Exception) { /* no picture */ }
        return WebResourceResponse("text/plain", "utf-8", 404, "Not found", mapOf(), null)
    }

    // ------------------------------------------------------------------ cut-out (background removal)

    /** Progress of a pending JS request: WAAS.net._progress(id, text). */
    private fun netProgress(id: String, text: String) {
        runOnUiThread {
            web.evaluateJavascript("window.WAAS && WAAS.net && WAAS.net._progress && WAAS.net._progress(${JSONObject.quote(id)}, ${JSONObject.quote(text)})", null)
        }
    }

    /**
     * Keeps the person, pet or thing in front and makes the rest transparent (ML Kit subject segmentation,
     * on the phone). The picture comes in as base64 (already rotated and scaled by the page); the answer is
     * {url, width, height}: a PNG served on WhatsApp's origin like the meme sounds.
     */
    private fun cutout(id: String, base64: String) {
        cutter.execute {
            try {
                val bytes = Base64.decode(base64, Base64.DEFAULT)
                val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: throw Exception(tr("Could not read the picture", "No se pudo leer la imagen"))
                ensureSegmenter(id)
                netProgress(id, tr("Finding what is in front…", "Buscando lo que hay en primer plano…"))
                val res = try {
                    Tasks.await(segmenter.process(InputImage.fromBitmap(bmp, 0)), 90, TimeUnit.SECONDS)
                } catch (e: java.util.concurrent.ExecutionException) {
                    throw (e.cause as? Exception) ?: e
                }
                val fg = res.foregroundBitmap ?: throw Exception(tr("Nothing stands out in this picture", "Nada destaca en esta imagen"))
                val dir = File(cacheDir, "cutouts").apply { mkdirs() }
                dir.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 3600_000 }?.forEach { it.delete() }
                val f = File(dir, UUID.randomUUID().toString() + ".png")
                f.outputStream().use { fg.compress(Bitmap.CompressFormat.PNG, 100, it) }
                val key = UUID.randomUUID().toString()
                sharedUris[key] = Uri.fromFile(f)
                sharedTypes[key] = "image/png"
                netReply(id, true, JSONObject().put("url", SHARED_PREFIX + key).put("width", fg.width).put("height", fg.height).toString())
                bmp.recycle()
                fg.recycle()
            } catch (e: Exception) {
                Log.w("AudioStickers", "cutout", e)
                val msg = when {
                    e is MlKitException && e.errorCode == MlKitException.UNAVAILABLE ->
                        tr("The background remover is still being downloaded by Google Play services. Try again in a minute.", "Los servicios de Google Play aún están descargando el quitafondos. Vuelve a intentarlo en un minuto.")
                    e is java.util.concurrent.TimeoutException -> tr("It took too long. Try again, or with a smaller picture.", "Tardó demasiado. Vuelve a intentarlo, o con una imagen más pequeña.")
                    else -> e.message ?: e.toString()
                }
                netReply(id, false, msg)
            }
        }
    }

    /**
     * Masks for a few frames of a GIF or video (the page sends them as base64 JPEGs of the same size, in a JSON
     * array). The answer is {url, w, h, n}: a file of n masks of w×h bytes (0 = background, 255 = in front),
     * served on WhatsApp's origin. A frame where nothing stands out gets an empty mask.
     */
    private fun cutoutMasks(id: String, json: String) {
        cutter.execute {
            try {
                val t0 = SystemClock.elapsedRealtime()
                val arr = org.json.JSONArray(json)
                if (!maskSegmenterReady) { ensureSegmenter(id, maskSegmenter); maskSegmenterReady = true }
                val tReady = SystemClock.elapsedRealtime()
                val dir = File(cacheDir, "cutouts").apply { mkdirs() }
                dir.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 3600_000 }?.forEach { it.delete() }
                // All frames of the batch go to the remover at once (it may work on several together).
                val bmps = (0 until arr.length()).map { i ->
                    val bytes = Base64.decode(arr.getString(i), Base64.DEFAULT)
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: throw Exception(tr("Could not read frame ${i + 1}", "No se pudo leer el fotograma ${i + 1}"))
                }
                val w = bmps.firstOrNull()?.width ?: 0
                val h = bmps.firstOrNull()?.height ?: 0
                if (bmps.any { it.width != w || it.height != h }) throw Exception(tr("Frames of different sizes", "Fotogramas de distintos tamaños"))
                val tDecoded = SystemClock.elapsedRealtime()
                val tasks = bmps.map { maskSegmenter.process(InputImage.fromBitmap(it, 0)) }
                val results = try {
                    tasks.map { Tasks.await(it, 60, TimeUnit.SECONDS) }
                } catch (e: java.util.concurrent.ExecutionException) {
                    throw (e.cause as? Exception) ?: e
                } finally {
                    bmps.forEach { it.recycle() }
                }
                val tModel = SystemClock.elapsedRealtime()
                val f = File(dir, UUID.randomUUID().toString() + ".mask")
                f.outputStream().buffered().use { out ->
                    val row = ByteArray(w * h)
                    for (res in results) {
                        java.util.Arrays.fill(row, 0)
                        val m = res.foregroundConfidenceMask
                        if (m != null) {
                            m.rewind()
                            val n = minOf(m.remaining(), w * h)
                            for (k in 0 until n) row[k] = (m.get() * 255f + 0.5f).toInt().coerceIn(0, 255).toByte()
                        }
                        out.write(row)
                    }
                }
                val key = UUID.randomUUID().toString()
                sharedUris[key] = Uri.fromFile(f)
                sharedTypes[key] = "application/octet-stream"
                val t1 = SystemClock.elapsedRealtime()
                // Where the time went (ms): getting the remover ready, reading the frames, the remover, writing.
                val ms = JSONObject().put("ready", tReady - t0).put("read", tDecoded - tReady).put("model", tModel - tDecoded).put("write", t1 - tModel)
                netReply(id, true, JSONObject().put("url", SHARED_PREFIX + key).put("w", w).put("h", h).put("n", arr.length()).put("ms", ms).toString())
            } catch (e: Exception) {
                Log.w("AudioStickers", "cutoutMasks", e)
                val msg = when {
                    e is MlKitException && e.errorCode == MlKitException.UNAVAILABLE ->
                        tr("The background remover is still being downloaded by Google Play services. Try again in a minute.", "Los servicios de Google Play aún están descargando el quitafondos. Vuelve a intentarlo en un minuto.")
                    e is java.util.concurrent.TimeoutException -> tr("It took too long. Try again.", "Tardó demasiado. Vuelve a intentarlo.")
                    else -> e.message ?: e.toString()
                }
                netReply(id, false, msg)
            }
        }
    }

    /** The first time, Google Play services downloads the model (a few MB): wait for it, telling the panel. */
    private fun ensureSegmenter(id: String, client: SubjectSegmenter = segmenter) {
        val mi = ModuleInstall.getClient(this)
        if (Tasks.await(mi.areModulesAvailable(client), 30, TimeUnit.SECONDS).areModulesAvailable()) return
        netProgress(id, tr("Getting the background remover ready (first time only)…", "Preparando el quitafondos (solo la primera vez)…"))
        val done = java.util.concurrent.CountDownLatch(1)
        var failed: String? = null
        val listener = com.google.android.gms.common.moduleinstall.InstallStatusListener { u ->
            val p = u.progressInfo
            if (p != null && p.totalBytesToDownload > 0) netProgress(id, tr("Downloading the background remover… ${100 * p.bytesDownloaded / p.totalBytesToDownload}%", "Descargando el quitafondos… ${100 * p.bytesDownloaded / p.totalBytesToDownload} %"))
            when (u.installState) {
                ModuleInstallStatusUpdate.InstallState.STATE_COMPLETED -> done.countDown()
                ModuleInstallStatusUpdate.InstallState.STATE_FAILED, ModuleInstallStatusUpdate.InstallState.STATE_CANCELED -> { failed = tr("Google Play services could not download the background remover", "Los servicios de Google Play no pudieron descargar el quitafondos"); done.countDown() }
            }
        }
        try {
            val r = Tasks.await(mi.installModules(ModuleInstallRequest.newBuilder().addApi(client).setListener(listener).build()), 60, TimeUnit.SECONDS)
            if (r.areModulesAlreadyInstalled()) return
            if (!done.await(3, TimeUnit.MINUTES)) throw java.util.concurrent.TimeoutException()
            failed?.let { throw Exception(it) }
        } finally {
            mi.unregisterListener(listener)
        }
    }

    // ------------------------------------------------------------------ sticker packs (into WhatsApp itself)

    /** Whether each installed WhatsApp has the pack: {"com.whatsapp": true|false|null, …}. */
    private fun packAddedJson(packId: String): JSONObject {
        val o = JSONObject()
        val sup = PackStore.support(this).getJSONArray("apps")
        for (i in 0 until sup.length()) {
            val pkg = sup.getJSONObject(i).getString("pkg")
            o.put(pkg, PackStore.added(this, pkg, packId) ?: JSONObject.NULL)
        }
        return o
    }

    private fun packError(kind: String, what: String = ""): String = when (kind) {
        "max" -> tr("You can have up to ${PackStore.MAX_PACKS} packs. Delete one to make another.", "Puedes tener hasta ${PackStore.MAX_PACKS} paquetes. Borra uno para hacer otro.")
        "full" -> tr("A pack holds up to ${PackStore.MAX_STICKERS} stickers.", "Un paquete admite hasta ${PackStore.MAX_STICKERS} stickers.")
        "gone" -> tr("This pack is no longer here.", "Este paquete ya no está.")
        "count" -> tr("WhatsApp takes packs of ${PackStore.MIN_STICKERS} to ${PackStore.MAX_STICKERS} stickers (this one has $what).", "WhatsApp acepta paquetes de ${PackStore.MIN_STICKERS} a ${PackStore.MAX_STICKERS} stickers (este tiene $what).")
        "missing" -> tr("A file of the pack is missing ($what). Try again.", "Falta un archivo del paquete ($what). Vuelve a intentarlo.")
        "big" -> tr("A sticker is too big for WhatsApp ($what).", "Un sticker es demasiado grande para WhatsApp ($what).")
        "tray" -> tr("The pack's icon is too big ($what).", "El icono del paquete es demasiado grande ($what).")
        "sound" -> tr("WhatsApp would not take a sound ($what).", "WhatsApp no aceptaría un sonido ($what).")
        else -> tr("WhatsApp would not take a sticker ($what).", "WhatsApp no aceptaría un sticker ($what).")
    }

    /** Opens WhatsApp's own «Add sticker pack» dialog; the answer goes to the panel (request id). */
    private fun addPackToWhatsApp(reqId: String, packId: String) {
        runOnUiThread {
            val p = PackStore.get(this, packId)
            val apps = PackStore.support(this).getJSONArray("apps")
            if (p == null || p.optJSONObject("pub") == null) return@runOnUiThread netReply(reqId, false, packError("gone"))
            if (apps.length() == 0) return@runOnUiThread netReply(reqId, false, tr("WhatsApp is not installed on this phone", "WhatsApp no está instalado en este móvil"))
            val intent = Intent("com.whatsapp.intent.action.ENABLE_STICKER_PACK")
                .putExtra("sticker_pack_id", packId)
                .putExtra("sticker_pack_authority", PackStore.authority(this))
                .putExtra("sticker_pack_name", p.optJSONObject("pub")?.optString("name") ?: p.optString("name"))
            // With WhatsApp and WhatsApp Business both installed: straight to the one without the pack, or let the
            // person choose (WhatsApp's own advice).
            val missing = (0 until apps.length()).map { apps.getJSONObject(it).getString("pkg") }.filter { PackStore.added(this, it, packId) != true }
            val launch = when {
                missing.size == 1 -> intent.setPackage(missing[0])
                apps.length() == 1 -> intent.setPackage(apps.getJSONObject(0).getString("pkg"))
                else -> Intent.createChooser(intent, tr("Add to WhatsApp", "Añadir a WhatsApp"))
            }
            try {
                pendingAdd?.let { netReply(it.first, false, tr("Cancelled", "Cancelado")) }
                pendingAdd = reqId to packId
                addPackDialog.launch(launch)
            } catch (e: ActivityNotFoundException) {
                pendingAdd = null
                netReply(reqId, false, tr("This WhatsApp can't take sticker packs. Update WhatsApp and try again.", "Este WhatsApp no acepta paquetes de stickers. Actualiza WhatsApp y vuelve a intentarlo."))
            }
        }
    }

    // ------------------------------------------------------------------ JS bridge

    inner class Bridge {
        /** Async GET of a myinstants.com page of sounds; the answer (the page, or "" for none) arrives through WAAS.net._done(id, ok, text). */
        @JavascriptInterface
        fun soundsPage(id: String, url: String) = fetchPage(id, url)

        /** Async download of a MyInstants sound; answers with {url, type, size} (url is same-origin for the page). */
        @JavascriptInterface
        fun soundDownload(id: String, url: String) = downloadSound(id, url)

        /** YouTube's search and player answers, and pieces of a video's sound (see youtube.js). */
        @JavascriptInterface
        fun youtube(id: String, json: String) = youtubeAsk(id, json)

        @JavascriptInterface
        fun youtubeBytes(id: String, json: String) = youtubePiece(id, json)

        /** Async background removal of a picture (base64 JPEG/PNG); answers with {url, width, height}. */
        @JavascriptInterface
        fun cutout(id: String, base64: String) = this@MainActivity.cutout(id, base64)

        /** Masks for frames of a GIF or video; the answer arrives through WAAS.net._done(id, ok, text). */
        @JavascriptInterface
        fun cutoutMasks(id: String, json: String) = this@MainActivity.cutoutMasks(id, json)

        /** Smart select model: action "status", "get" (download, with progress) or "remove". */
        @JavascriptInterface
        fun smartModel(id: String, action: String) = this@MainActivity.smartModel(id, action)

        @JavascriptInterface
        fun takeShared(): String = synchronized(pendingShared) {
            val arr = JSONArray()
            pendingShared.forEach { arr.put(it) }
            pendingShared.clear()
            arr.toString()
        }

        /** Saves a file (base64) to Downloads/AudioStickers. Returns "" on success or an error message. */
        @JavascriptInterface
        fun saveFile(name: String, mime: String, base64: String): String = try {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, name)
                put(MediaStore.Downloads.MIME_TYPE, mime)
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/AudioStickers")
            }
            val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: throw Exception(tr("MediaStore refused the file", "Android rechazó el archivo"))
            contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: throw Exception(tr("Could not open the file", "No se pudo abrir el archivo"))
            ""
        } catch (e: Exception) {
            e.message ?: e.toString()
        }

        /** Opens the Android share sheet with a text file (used for the debug log). */
        @JavascriptInterface
        fun shareText(name: String, text: String) {
            runOnUiThread {
                try {
                    val dir = File(cacheDir, "shared").apply { mkdirs() }
                    val f = File(dir, name.replace(Regex("[^A-Za-z0-9._-]"), "_"))
                    f.writeText(text)
                    val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.files", f)
                    val send = Intent(Intent.ACTION_SEND)
                        .setType("text/plain")
                        .putExtra(Intent.EXTRA_STREAM, uri)
                        .putExtra(Intent.EXTRA_SUBJECT, name)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    startActivity(Intent.createChooser(send, tr("Share debug log", "Compartir registro de depuración")))
                } catch (e: Exception) {
                    Toast.makeText(this@MainActivity, tr("Could not share: ", "No se pudo compartir: ") + e.message, Toast.LENGTH_LONG).show()
                }
            }
        }

        /** Theme chosen in the panel or the menu: {mode: auto|light|dark, systemDark}. */
        @JavascriptInterface
        fun getTheme(): String = JSONObject().put("mode", themeMode()).put("systemDark", systemDark()).toString()

        @JavascriptInterface
        fun setTheme(mode: String) {
            runOnUiThread { setThemeMode(mode, false) }
        }

        /** «Check for updates» in the panel's menu. */
        @JavascriptInterface
        fun checkUpdates() {
            runOnUiThread { updater.check(manual = true) }
        }

        @JavascriptInterface
        fun appVersion(): String = this@MainActivity.appVersion()

        @JavascriptInterface
        fun toast(text: String) {
            runOnUiThread { Toast.makeText(this@MainActivity, text, Toast.LENGTH_SHORT).show() }
        }

        /** The linking guide hides the green button while its card is open (it would cover the card's buttons). */
        @JavascriptInterface
        fun fabHidden(hidden: Boolean) {
            runOnUiThread { if (!panelOpen) fab.visibility = if (hidden) View.GONE else View.VISIBLE }
        }

        /** Linking WhatsApp: keep the app awake in the background meanwhile (see LinkKeeper), or stop doing so. */
        @JavascriptInterface
        fun linking(on: Boolean) {
            runOnUiThread {
                val i = Intent(this@MainActivity, LinkKeeper::class.java)
                if (!on) { stopService(i); return@runOnUiThread }
                i.putExtra(LinkKeeper.EXTRA_CHANNEL, tr("Linking WhatsApp", "Vincular WhatsApp"))
                    .putExtra(LinkKeeper.EXTRA_TITLE, tr("Linking WhatsApp…", "Vinculando WhatsApp…"))
                    .putExtra(LinkKeeper.EXTRA_TEXT, tr("Audio Stickers stays awake until WhatsApp is linked, so linking can finish. Come back to the app after typing the code.",
                        "Audio Stickers sigue activa hasta que WhatsApp esté vinculado, para que la vinculación termine. Vuelve a la app después de escribir el código."))
                try { startForegroundService(i) } catch (e: Exception) { Log.w("WAAS", "linking service: ${e.message}") }
            }
        }

        /** Copies text (the linking code) to the clipboard. */
        @JavascriptInterface
        fun copyText(text: String) {
            runOnUiThread {
                val cm = getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager
                cm.setPrimaryClip(android.content.ClipData.newPlainText("WhatsApp code", text))
            }
        }

        /** Opens WhatsApp (or WhatsApp Business) to type the linking code. Returns "" or what went wrong. */
        @JavascriptInterface
        fun openWhatsApp(): String {
            for (pkg in listOf("com.whatsapp", "com.whatsapp.w4b")) {
                val i = packageManager.getLaunchIntentForPackage(pkg) ?: continue
                return try { runOnUiThread { startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }; "" } catch (e: Exception) { e.message ?: "error" }
            }
            return tr("WhatsApp is not installed on this phone", "WhatsApp no está instalado en este móvil")
        }

        /** Language chosen in the panel or the menu: {mode: auto|en|es, system: the phone's language}. */
        @JavascriptInterface
        fun getLanguage(): String = JSONObject().put("mode", langMode()).put("system", java.util.Locale.getDefault().toLanguageTag()).toString()

        @JavascriptInterface
        fun setLanguage(mode: String) {
            if (mode in LANGS) getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_LANG, mode).apply()
        }

        /** Things the panel's Settings page asks the app to do: "pageWidth" (the width chooser) or "reload" (WhatsApp). */
        @JavascriptInterface
        fun appAction(name: String) {
            runOnUiThread {
                when (name) {
                    "pageWidth" -> chooseLayout()
                    "reload" -> web.reload()
                }
            }
        }

        /** A short vibration that confirms a touch: "tick" (a choice), "success", "error" or "tap".
         *  It follows the phone's own touch-feedback setting. */
        @JavascriptInterface
        fun haptic(kind: String) {
            val c = when (kind) {
                "success" -> HapticFeedbackConstants.CONFIRM
                "error" -> HapticFeedbackConstants.REJECT
                "tick" -> HapticFeedbackConstants.CLOCK_TICK
                else -> HapticFeedbackConstants.KEYBOARD_TAP
            }
            runOnUiThread { web.performHapticFeedback(c) }
        }

        /** Sticker packs: which WhatsApps are installed and whether they take packs with sounds. */
        @JavascriptInterface
        fun packSupport(): String = PackStore.support(this@MainActivity).toString()

        /** All packs (what they hold and what WhatsApp has), each with whether WhatsApp has it ("where"). */
        @JavascriptInterface
        fun packList(): String {
            val ctx = this@MainActivity
            val index = PackStore.load(ctx)
            val arr = index.getJSONArray("packs")
            for (i in 0 until arr.length()) {
                val p = arr.getJSONObject(i)
                if (p.optJSONObject("pub") != null) p.put("where", packAddedJson(p.getString("id")))
            }
            return index.put("support", PackStore.support(ctx)).toString()
        }

        /** Creates a pack, or changes its name, stickers, emoji or icon: {id?, name, publisher, items, tray}. */
        @JavascriptInterface
        fun packSave(json: String): String = try {
            JSONObject().put("pack", PackStore.saveDraft(this@MainActivity, JSONObject(json)) { packError(it) }).toString()
        } catch (e: Exception) {
            JSONObject().put("error", e.message ?: e.toString()).toString()
        }

        @JavascriptInterface
        fun packDelete(id: String): String = try {
            PackStore.delete(this@MainActivity, id)
            PackStore.notifyChanged(this@MainActivity, id)
            ""
        } catch (e: Exception) { e.message ?: e.toString() }

        /** The files already made for a pack (so stickers that did not change are not made again). */
        @JavascriptInterface
        fun packHave(id: String): String = PackStore.have(this@MainActivity, id).toString()

        /** One file of a pack (base64). Returns "" or what went wrong. */
        @JavascriptInterface
        fun packPut(id: String, name: String, base64: String): String = try {
            PackStore.put(this@MainActivity, id, name, Base64.decode(base64, Base64.DEFAULT))
            ""
        } catch (e: Exception) { e.message ?: e.toString() }

        /** Makes {animated, tray, stickers} what WhatsApp gets for the pack: {pub} or {error}. */
        @JavascriptInterface
        fun packPublish(id: String, json: String): String = try {
            val pub = PackStore.publish(this@MainActivity, id, JSONObject(json)) { k, w -> packError(k, w) }
            PackStore.notifyChanged(this@MainActivity, id)
            JSONObject().put("pub", pub).put("where", packAddedJson(id)).toString()
        } catch (e: Exception) {
            Log.w("AudioStickers", "packPublish", e)
            JSONObject().put("error", e.message ?: e.toString()).toString()
        }

        /** Opens WhatsApp's «Add sticker pack» dialog; answers {added, code, error, where} through WAAS.net._done. */
        @JavascriptInterface
        fun packAdd(id: String, packId: String) = addPackToWhatsApp(id, packId)

        /** Opens WhatsApp's page in the Play Store (to update it). */
        @JavascriptInterface
        fun openStore(pkg: String) {
            if (pkg !in PackStore.WHATSAPPS) return
            runOnUiThread {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } catch (e: ActivityNotFoundException) {
                    try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$pkg"))) } catch (e2: Exception) { /* ignore */ }
                }
            }
        }

        /** Hides the floating button while the panel is open (it would cover the panel's buttons). */
        @JavascriptInterface
        fun panelVisible(visible: Boolean) {
            runOnUiThread { showPanel(visible) }
        }
    }
}
