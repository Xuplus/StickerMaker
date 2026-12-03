package com.stickermaker.audiostickers

import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ExecutorService

/**
 * Checks the GitHub release the app is published from and installs a newer version.
 * The app is not on a store, so this is how it learns about updates.
 *
 * Automatic check: at most every 12 hours, and each new version is offered once (the menu's
 * «Check for updates» always shows the result).
 */
class Updater(
    private val act: MainActivity,
    private val net: ExecutorService,
    private val dialog: () -> AlertDialog.Builder,
) {
    companion object {
        const val RELEASE_API = "https://api.github.com/repos/Xuplus/StickerMaker/releases/tags/app-latest"
        const val RELEASE_PAGE = "https://github.com/Xuplus/StickerMaker/releases/latest"
        const val KEY_LAST_CHECK = "updateLastCheck"
        const val KEY_OFFERED = "updateOffered"
        const val CHECK_EVERY_MS = 12 * 3600 * 1000L
    }

    data class Release(val build: Long, val name: String, val notes: String, val apkUrl: String, val size: Long)

    private val token = BuildConfig.UPDATE_TOKEN

    /** GET with the token when there is one. GitHub's file download redirects to another server that must
     *  not get the token, so redirects are followed here, without it. */
    private fun open(url: String, accept: String): HttpURLConnection {
        var u = url
        var auth = token.isNotEmpty()
        repeat(5) {
            val c = URL(u).openConnection() as HttpURLConnection
            c.connectTimeout = 15000
            c.readTimeout = 30000
            c.instanceFollowRedirects = false
            c.setRequestProperty("Accept", accept)
            c.setRequestProperty("User-Agent", "AudioStickers/${installedName()} (Android)")
            if (auth) c.setRequestProperty("Authorization", "Bearer $token")
            val code = c.responseCode
            if (code in 300..399) {
                val next = c.getHeaderField("Location") ?: throw Exception("GitHub answered HTTP $code without a location")
                val nu = URL(URL(u), next)
                if (nu.host != URL(u).host) auth = false
                u = nu.toString()
                c.disconnect()
                return@repeat
            }
            if (code == 404 && token.isEmpty())
                throw Exception(act.tr("GitHub answered HTTP 404. The app's GitHub repository is private, so the app can't see new versions by itself (see «Updates» in the README to fix it).", "GitHub respondió HTTP 404. El repositorio de la app en GitHub es privado, así que la app no puede ver las versiones nuevas por sí sola (mira «Updates» en el README para arreglarlo)."))
            if ((code == 401 || code == 403) && token.isNotEmpty())
                throw Exception(act.tr("GitHub refused the app's update token (HTTP $code): it may have expired.", "GitHub rechazó el token de actualización de la app (HTTP $code): puede que haya caducado."))
            if (code !in 200..299) throw Exception("GitHub answered HTTP $code")
            return c
        }
        throw Exception("Too many redirects")
    }

    private val prefs get() = act.getSharedPreferences(MainActivity.PREFS, android.content.Context.MODE_PRIVATE)
    private var pendingInstall: File? = null
    private var busy = false

    private fun installedBuild(): Long = try {
        act.packageManager.getPackageInfo(act.packageName, 0).longVersionCode
    } catch (e: Exception) { 0L }

    private fun installedName(): String = try {
        act.packageManager.getPackageInfo(act.packageName, 0).versionName ?: "?"
    } catch (e: Exception) { "?" }

    /** Called when the app starts. */
    fun autoCheck() {
        val now = System.currentTimeMillis()
        if (now - prefs.getLong(KEY_LAST_CHECK, 0) < CHECK_EVERY_MS) return
        check(manual = false)
    }

    fun check(manual: Boolean) {
        if (busy) return
        busy = true
        if (manual) toast(act.tr("Checking for updates…", "Buscando actualizaciones…"))
        net.execute {
            val result = runCatching { fetchRelease() }
            act.runOnUiThread {
                busy = false
                if (act.isFinishing || act.isDestroyed) return@runOnUiThread
                result.onSuccess { r ->
                    prefs.edit().putLong(KEY_LAST_CHECK, System.currentTimeMillis()).apply()
                    when {
                        r.build <= installedBuild() -> if (manual) dialog()
                            .setTitle(act.tr("You're up to date", "Tienes la última versión"))
                            .setMessage(act.tr("Audio Stickers ${installedName()} is the latest version.", "Audio Stickers ${installedName()} es la versión más reciente."))
                            .setPositiveButton("OK", null)
                            .show()
                        !manual && prefs.getLong(KEY_OFFERED, 0) >= r.build -> Unit
                        else -> offer(r)
                    }
                }.onFailure { e ->
                    if (manual) dialog()
                        .setTitle(act.tr("Could not check for updates", "No se pudo buscar actualizaciones"))
                        .setMessage((e.message ?: e.toString()) + act.tr("\n\nYou can also download the latest version from the release page.", "\n\nTambién puedes descargar la última versión desde la página de versiones."))
                        .setPositiveButton(act.tr("Open release page", "Abrir la página")) { _, _ -> openPage() }
                        .setNegativeButton(act.tr("Close", "Cerrar"), null)
                        .show()
                }
            }
        }
    }

    private fun fetchRelease(): Release {
        val c = open(RELEASE_API, "application/vnd.github+json")
        val j = JSONObject(c.inputStream.bufferedReader().use { it.readText() })
        val name = j.optString("name")
        // «Audio Stickers 1.0.42» → build 42 (the CI run number, also the installed versionCode).
        val build = Regex("""(\d+)\.(\d+)\.(\d+)""").find(name)?.groupValues?.get(3)?.toLongOrNull()
            ?: throw Exception("Unexpected release name: $name")
        val assets = j.optJSONArray("assets")
        var apk: JSONObject? = null
        if (assets != null) for (i in 0 until assets.length()) {
            val a = assets.getJSONObject(i)
            if (a.optString("name").endsWith(".apk")) { apk = a; break }
        }
        if (apk == null) throw Exception("The release has no APK")
        // The notes end with install instructions after a «---» line: the dialog only shows what's new.
        // They are in English, then in Spanish after a «**Español**» line: show the app's language.
        val both = j.optString("body").replace("\r", "").split("\n---").first().trim()
        val halves = both.split(Regex("""(?m)^\*\*Español\*\*\s*$"""), 2)
        val notes = (if (act.spanish() && halves.size > 1) halves[1] else halves[0]).trim()
            .replace(Regex("""(?m)^\s*[-*] """), "• ").replace("**", "").replace("*", "")
        return Release(build, name.removePrefix("Audio Stickers ").trim(), notes, if (token.isNotEmpty()) apk.getString("url") else apk.getString("browser_download_url"), apk.optLong("size"))
    }

    private fun offer(r: Release) {
        prefs.edit().putLong(KEY_OFFERED, r.build).apply()
        val notes = r.notes.ifEmpty { act.tr("Improvements and fixes.", "Mejoras y correcciones.") }
        dialog()
            .setTitle(act.tr("Update available: ${r.name}", "Actualización disponible: ${r.name}"))
            .setMessage(act.tr("You have ${installedName()}.\n\nWhat's new:\n$notes\n\nYour stickers in the library are kept. Anything open in the panel and not created yet is lost.",
                "Tienes la ${installedName()}.\n\nNovedades:\n$notes\n\nTus stickers de la biblioteca se conservan. Lo que esté abierto en el panel y aún no se haya creado se pierde."))
            .setPositiveButton(act.tr("Update", "Actualizar")) { _, _ -> download(r) }
            .setNegativeButton(act.tr("Later", "Más tarde"), null)
            .show()
    }

    private fun download(r: Release) {
        val bar = ProgressBar(act, null, android.R.attr.progressBarStyleHorizontal).apply { max = 100; isIndeterminate = r.size <= 0 }
        val label = TextView(act).apply { text = act.tr("Downloading ${r.name}…", "Descargando ${r.name}…") }
        val pad = (20 * act.resources.displayMetrics.density).toInt()
        val box = LinearLayout(act).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad / 2)
            addView(label)
            addView(bar)
        }
        val cancelled = java.util.concurrent.atomic.AtomicBoolean(false)
        val d = dialog().setTitle(act.tr("Updating", "Actualizando")).setView(box).setCancelable(false)
            .setNegativeButton(act.tr("Cancel", "Cancelar")) { _, _ -> cancelled.set(true) }
            .show()
        net.execute {
            val dir = File(act.cacheDir, "updates").apply { mkdirs(); listFiles()?.forEach { it.delete() } }
            val out = File(dir, "AudioStickers-${r.build}.apk")
            val res = runCatching {
                // With a token: the API's asset URL (the browser link needs a signed-in browser).
                val c = open(r.apkUrl, "application/octet-stream")
                val total = if (r.size > 0) r.size else c.contentLengthLong
                var got = 0L
                var lastPct = -1
                c.inputStream.use { inp ->
                    out.outputStream().use { o ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            if (cancelled.get()) throw InterruptedException("cancelled")
                            val n = inp.read(buf)
                            if (n < 0) break
                            o.write(buf, 0, n)
                            got += n
                            val pct = if (total > 0) (got * 100 / total).toInt() else -1
                            if (pct != lastPct) { lastPct = pct; act.runOnUiThread { bar.isIndeterminate = pct < 0; if (pct >= 0) bar.progress = pct } }
                        }
                    }
                }
                if (total > 0 && got != total) throw Exception(act.tr("Download incomplete ($got of $total bytes)", "Descarga incompleta ($got de $total bytes)"))
                out
            }
            act.runOnUiThread {
                runCatching { d.dismiss() }
                res.onSuccess { install(it) }.onFailure { e ->
                    out.delete()
                    if (e is InterruptedException) return@onFailure
                    dialog().setTitle(act.tr("Update failed", "La actualización falló"))
                        .setMessage((e.message ?: e.toString()) + act.tr("\n\nYou can download it from the release page instead.", "\n\nPuedes descargarla desde la página de versiones."))
                        .setPositiveButton(act.tr("Open release page", "Abrir la página")) { _, _ -> openPage() }
                        .setNegativeButton(act.tr("Close", "Cerrar"), null)
                        .show()
                }
            }
        }
    }

    /** Opens Android's installer. The first time, Android asks to allow installs from this app. */
    fun install(apk: File) {
        if (!act.packageManager.canRequestPackageInstalls()) {
            pendingInstall = apk
            dialog().setTitle(act.tr("One more step", "Un paso más"))
                .setMessage(act.tr("Android needs your permission for this app to install its own updates. On the next screen, turn on «Allow from this source», then come back.",
                    "Android necesita tu permiso para que esta app instale sus propias actualizaciones. En la siguiente pantalla, activa «Permitir desde esta fuente» y vuelve."))
                .setPositiveButton(act.tr("Continue", "Continuar")) { _, _ ->
                    try {
                        act.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${act.packageName}")))
                    } catch (e: Exception) {
                        toast(act.tr("Could not open the setting: ", "No se pudo abrir el ajuste: ") + e.message)
                    }
                }
                .setNegativeButton(act.tr("Cancel", "Cancelar")) { _, _ -> pendingInstall = null }
                .show()
            return
        }
        pendingInstall = null
        try {
            val uri = FileProvider.getUriForFile(act, "${act.packageName}.files", apk)
            act.startActivity(
                Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        } catch (e: Exception) {
            toast(act.tr("Could not open the installer: ", "No se pudo abrir el instalador: ") + e.message)
            openPage()
        }
    }

    /** Back from the «install unknown apps» setting: carry on if it was allowed. */
    fun onResume() {
        val apk = pendingInstall ?: return
        if (act.packageManager.canRequestPackageInstalls() && apk.exists()) install(apk)
    }

    private fun openPage() {
        try { act.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(RELEASE_PAGE))) } catch (e: Exception) { toast(act.tr("No browser found", "No hay ningún navegador")) }
    }

    private fun toast(t: String) = Toast.makeText(act, t, Toast.LENGTH_SHORT).show()
}
