package com.stickermaker.audiostickers

import android.content.ContentProvider
import android.content.ContentResolver
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.AssetFileDescriptor
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Sticker packs that go straight into WhatsApp's own sticker tray, sounds included, through WhatsApp's official
 * API for sticker apps (https://github.com/WhatsApp/stickers, "Sticker sounds": WhatsApp 2.26.48.10 or newer).
 *
 * The panel makes the files (512 px WebP, Ogg Opus sound, tray icon) and hands them over one by one; this keeps
 * them in filesDir/packs and StickerPackProvider serves them to WhatsApp, also while the app is closed.
 *
 * packs/packs.json: { "packs": [ { id, name, publisher, created, items, tray, pub } ] }
 *  - items: what the pack holds, as edited in the panel: [{ lib (My stickers id), emoji, key }].
 *  - pub: what WhatsApp gets (null until the pack is first added): { version, animated, tray, stickers: [{ file,
 *    sound, emoji }], at }. version is the pack's image_data_version: it goes up whenever the content changes, so
 *    WhatsApp fetches it again.
 * packs/<id>/: the files. They are named after their content, so a sticker that did not change is not made again.
 */
object PackStore {
    const val AUTHORITY_SUFFIX = ".stickercontentprovider"
    const val MAX_PACKS = 10
    const val MIN_STICKERS = 3
    const val MAX_STICKERS = 30
    // WhatsApp's limits (StickerPackValidator in WhatsApp's sample app).
    const val ANIMATED_MAX = 500 * 1024
    const val STATIC_MAX = 100 * 1024
    const val SOUND_MAX = 1_000_000
    const val SOUND_MAX_MS = 10_000
    const val TRAY_MAX = 50 * 1024
    const val NAME_MAX = 128
    // Sticker sounds arrived in this WhatsApp version; older ones add the pack without its sounds.
    const val SOUNDS_MIN_VERSION = "2.26.48.10"
    val WHATSAPPS = listOf("com.whatsapp", "com.whatsapp.w4b")
    private val ID_RE = Regex("[A-Za-z0-9_-]{1,64}")
    private val FILE_RE = Regex("[A-Za-z0-9_-]{1,100}\\.(webp|opus|png)")
    private val lock = Any()

    fun authority(ctx: Context) = ctx.packageName + AUTHORITY_SUFFIX
    fun validId(id: String?) = id != null && ID_RE.matches(id)
    fun validFile(name: String?) = name != null && FILE_RE.matches(name)
    private fun root(ctx: Context) = File(ctx.filesDir, "packs")
    private fun indexFile(ctx: Context) = File(root(ctx), "packs.json")
    fun packDir(ctx: Context, id: String) = File(root(ctx), id)

    fun load(ctx: Context): JSONObject = synchronized(lock) {
        try {
            val f = indexFile(ctx)
            if (f.exists()) JSONObject(f.readText()).also { if (!it.has("packs")) it.put("packs", JSONArray()) }
            else JSONObject().put("packs", JSONArray())
        } catch (e: Exception) {
            Log.w("AudioStickers", "packs.json", e)
            JSONObject().put("packs", JSONArray())
        }
    }

    private fun save(ctx: Context, index: JSONObject) {
        val dir = root(ctx).apply { mkdirs() }
        val tmp = File(dir, "packs.json.tmp")
        tmp.writeText(index.toString())
        if (!tmp.renameTo(indexFile(ctx))) throw Exception("Could not save the packs")
    }

    private fun packs(index: JSONObject): JSONArray = index.optJSONArray("packs") ?: JSONArray().also { index.put("packs", it) }

    private fun find(index: JSONObject, id: String): JSONObject? {
        val arr = packs(index)
        for (i in 0 until arr.length()) if (arr.getJSONObject(i).optString("id") == id) return arr.getJSONObject(i)
        return null
    }

    fun get(ctx: Context, id: String): JSONObject? = find(load(ctx), id)

    /** Packs WhatsApp can see: published, with enough stickers. */
    fun published(ctx: Context): List<JSONObject> {
        val arr = packs(load(ctx))
        return (0 until arr.length()).map { arr.getJSONObject(it) }.filter { p ->
            val pub = p.optJSONObject("pub")
            pub != null && (pub.optJSONArray("stickers")?.length() ?: 0) >= MIN_STICKERS
        }
    }

    /** Creates a pack or changes what it holds (its name, stickers, emoji, icon). Returns the pack. */
    fun saveDraft(ctx: Context, d: JSONObject, error: (String) -> String): JSONObject = synchronized(lock) {
        val index = load(ctx)
        var id = d.optString("id", "")
        var p = if (id.isNotEmpty()) find(index, id) else null
        if (p == null) {
            if (id.isNotEmpty() && !validId(id)) throw Exception("Bad pack id")
            if (packs(index).length() >= MAX_PACKS) throw Exception(error("max"))
            if (id.isEmpty()) id = "p" + System.currentTimeMillis().toString(36) + (100..999).random()
            p = JSONObject().put("id", id).put("created", System.currentTimeMillis()).put("items", JSONArray()).put("pub", JSONObject.NULL)
            packs(index).put(p)
        }
        if (d.has("name")) p.put("name", d.getString("name").trim().take(NAME_MAX).ifEmpty { "Sound stickers" })
        if (d.has("publisher")) p.put("publisher", d.getString("publisher").trim().take(NAME_MAX).ifEmpty { "Audio Stickers" })
        if (d.has("items")) {
            val items = d.getJSONArray("items")
            if (items.length() > MAX_STICKERS) throw Exception(error("full"))
            p.put("items", items)
        }
        if (d.has("tray")) p.put("tray", d.opt("tray"))
        if (!p.has("name")) p.put("name", "Sound stickers")
        if (!p.has("publisher")) p.put("publisher", "Audio Stickers")
        save(ctx, index)
        p
    }

    fun delete(ctx: Context, id: String) = synchronized(lock) {
        val index = load(ctx)
        val arr = packs(index)
        val keep = JSONArray()
        for (i in 0 until arr.length()) if (arr.getJSONObject(i).optString("id") != id) keep.put(arr.getJSONObject(i))
        index.put("packs", keep)
        save(ctx, index)
        if (validId(id)) packDir(ctx, id).deleteRecursively()
    }

    fun have(ctx: Context, id: String): JSONArray {
        val out = JSONArray()
        if (!validId(id)) return out
        packDir(ctx, id).listFiles()?.filter { validFile(it.name) }?.sortedBy { it.name }?.forEach { out.put(it.name) }
        return out
    }

    fun put(ctx: Context, id: String, name: String, bytes: ByteArray) {
        if (!validId(id) || !validFile(name)) throw Exception("Bad file name")
        val dir = packDir(ctx, id).apply { mkdirs() }
        val tmp = File(dir, "$name.tmp")
        tmp.writeBytes(bytes)
        if (!tmp.renameTo(File(dir, name))) throw Exception("Could not save $name")
    }

    /**
     * Makes {animated, tray, stickers} what WhatsApp gets for the pack, after checking every file the way WhatsApp
     * does. The version goes up if anything changed. Files nothing uses any more are deleted.
     */
    fun publish(ctx: Context, id: String, spec: JSONObject, error: (String, String) -> String): JSONObject = synchronized(lock) {
        val index = load(ctx)
        val p = find(index, id) ?: throw Exception(error("gone", ""))
        val dir = packDir(ctx, id)
        val animated = spec.optBoolean("animated")
        val list = spec.getJSONArray("stickers")
        if (list.length() < MIN_STICKERS || list.length() > MAX_STICKERS) throw Exception(error("count", list.length().toString()))
        val tray = spec.getString("tray")
        fun file(name: String): File {
            if (!validFile(name)) throw Exception("Bad file name: $name")
            val f = File(dir, name)
            if (!f.isFile) throw Exception(error("missing", name))
            return f
        }
        if (file(tray).length() > TRAY_MAX) throw Exception(error("tray", tray))
        val stickers = JSONArray()
        for (i in 0 until list.length()) {
            val s = list.getJSONObject(i)
            val img = file(s.getString("file"))
            if (!img.name.endsWith(".webp")) throw Exception("Bad file name: ${img.name}")
            if (img.length() > (if (animated) ANIMATED_MAX else STATIC_MAX)) throw Exception(error("big", img.name))
            checkWebp(img.readBytes(), animated)?.let { throw Exception(error("webp", "${img.name}: $it")) }
            val sound = s.optString("sound", "")
            if (sound.isNotEmpty()) {
                val f = file(sound)
                if (!sound.endsWith(".opus")) throw Exception("Bad file name: $sound")
                checkOpus(f.readBytes())?.let { throw Exception(error("sound", "$sound: $it")) }
            }
            val emoji = s.optString("emoji", "").ifEmpty { "😀" }
            stickers.put(JSONObject().put("file", img.name).put("sound", sound).put("emoji", emoji))
        }
        val old = p.optJSONObject("pub")
        val same = old != null && old.optBoolean("animated") == animated && old.optString("tray") == tray &&
            old.optJSONArray("stickers")?.toString() == stickers.toString() &&
            old.optString("name") == p.optString("name") && old.optString("publisher") == p.optString("publisher")
        val version = (old?.optInt("version", 0) ?: 0) + (if (same) 0 else 1)
        val pub = JSONObject().put("version", version).put("animated", animated).put("tray", tray).put("stickers", stickers)
            .put("name", p.optString("name")).put("publisher", p.optString("publisher"))
            .put("at", if (same) old!!.optLong("at") else System.currentTimeMillis())
        p.put("pub", pub)
        save(ctx, index)
        // Files no version uses any more.
        val used = mutableSetOf(tray)
        for (i in 0 until stickers.length()) {
            val s = stickers.getJSONObject(i)
            used.add(s.getString("file"))
            s.optString("sound").takeIf { it.isNotEmpty() }?.let { used.add(it) }
        }
        dir.listFiles()?.forEach { if (it.name !in used) it.delete() }
        pub
    }

    /** null if the WebP is what WhatsApp takes for the pack (512 x 512; animated or not, as the pack). */
    fun checkWebp(b: ByteArray, animated: Boolean): String? {
        if (b.size < 30 || String(b, 0, 4, Charsets.ISO_8859_1) != "RIFF" || String(b, 8, 4, Charsets.ISO_8859_1) != "WEBP") return "not a WebP"
        var anim = false
        var w = 0
        var h = 0
        var frames = 0
        var shortFrame = false
        var totalMs = 0L
        var i = 12
        while (i + 8 <= b.size) {
            val cc = String(b, i, 4, Charsets.ISO_8859_1)
            val size = u32le(b, i + 4).toInt()
            val d = i + 8
            if (size < 0 || d + size > b.size) break
            when (cc) {
                "VP8X" -> { anim = (b[d].toInt() and 0x02) != 0; w = 1 + u24le(b, d + 4); h = 1 + u24le(b, d + 7) }
                "ANMF" -> {
                    frames++
                    val ms = u24le(b, d + 12)
                    if (ms < 8) shortFrame = true
                    totalMs += ms
                }
                "VP8 ", "VP8L" -> if (w == 0) frames = 1
            }
            i = d + size + (size and 1)
        }
        if (w != 512 || h != 512) return "must be 512 x 512, is ${w} x ${h}"
        if (animated && (!anim || frames < 2)) return "must be animated"
        if (!animated && anim) return "must be still"
        if (animated && shortFrame) return "frames must last 8 ms or more"
        if (animated && totalMs > 10_000) return "must last 10 s or less"
        return null
    }

    /** null if the sound is what WhatsApp takes: Ogg Opus, at most 1 MB and 10 s. */
    fun checkOpus(b: ByteArray): String? {
        if (b.isEmpty()) return "empty"
        if (b.size > SOUND_MAX) return "bigger than 1 MB"
        if (b.size < 47 || String(b, 0, 4, Charsets.ISO_8859_1) != "OggS" || String(b, 28, 8, Charsets.ISO_8859_1) != "OpusHead") return "not Ogg Opus"
        val preSkip = (b[38].toInt() and 0xff) or ((b[39].toInt() and 0xff) shl 8)
        for (i in b.size - 27 downTo 0) {
            if (b[i] == 'O'.code.toByte() && b[i + 1] == 'g'.code.toByte() && b[i + 2] == 'g'.code.toByte() && b[i + 3] == 'S'.code.toByte()) {
                var g = 0L
                for (k in 7 downTo 0) g = (g shl 8) or (b[i + 6 + k].toLong() and 0xff)
                if (g <= preSkip) return "no length"
                val ms = (g - preSkip) * 1000 / 48000
                return if (ms > SOUND_MAX_MS) "longer than 10 s" else null
            }
        }
        return "no length"
    }

    private fun u32le(b: ByteArray, o: Int): Long = (b[o].toLong() and 0xff) or ((b[o + 1].toLong() and 0xff) shl 8) or ((b[o + 2].toLong() and 0xff) shl 16) or ((b[o + 3].toLong() and 0xff) shl 24)
    private fun u24le(b: ByteArray, o: Int): Int = (b[o].toInt() and 0xff) or ((b[o + 1].toInt() and 0xff) shl 8) or ((b[o + 2].toInt() and 0xff) shl 16)

    // ------------------------------------------------------------------ WhatsApp on this phone

    /** "2.26.48.10" ≥ "2.26.48.9" and so on (numbers part by part; anything after a number is ignored). */
    fun versionAtLeast(v: String, min: String): Boolean {
        val a = v.split('.').map { it.takeWhile(Char::isDigit).toIntOrNull() ?: 0 }
        val b = min.split('.').map { it.toInt() }
        for (i in 0 until maxOf(a.size, b.size)) {
            val x = a.getOrElse(i) { 0 }
            val y = b.getOrElse(i) { 0 }
            if (x != y) return x > y
        }
        return true
    }

    /** Which WhatsApps are installed, their versions and whether they take packs with sounds. */
    fun support(ctx: Context): JSONObject {
        val apps = JSONArray()
        var sounds = false
        for (pkg in WHATSAPPS) {
            try {
                val pi = ctx.packageManager.getPackageInfo(pkg, 0)
                if (pi.applicationInfo?.enabled == false) continue
                val v = pi.versionName ?: ""
                val ok = versionAtLeast(v, SOUNDS_MIN_VERSION)
                sounds = sounds || ok
                apps.put(JSONObject().put("pkg", pkg).put("business", pkg.endsWith("w4b")).put("version", v).put("sounds", ok))
            } catch (e: PackageManager.NameNotFoundException) { /* not installed */ }
        }
        return JSONObject().put("apps", apps).put("installed", apps.length() > 0).put("sounds", sounds).put("min", SOUNDS_MIN_VERSION)
    }

    /** Whether WhatsApp (pkg) has the pack: true, false, or null if it can't say (not installed, too old). */
    fun added(ctx: Context, pkg: String, id: String): Boolean? {
        return try {
            val auth = "$pkg.provider.sticker_whitelist_check"
            ctx.packageManager.resolveContentProvider(auth, 0) ?: return null
            val uri = Uri.Builder().scheme(ContentResolver.SCHEME_CONTENT).authority(auth).appendPath("is_whitelisted")
                .appendQueryParameter("authority", authority(ctx)).appendQueryParameter("identifier", id).build()
            ctx.contentResolver.query(uri, null, null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getInt(c.getColumnIndexOrThrow("result")) == 1 else null
            }
        } catch (e: Exception) {
            Log.w("AudioStickers", "whitelist check", e)
            null
        }
    }

    /** Tells WhatsApp (if it is watching) that the pack's content changed. */
    fun notifyChanged(ctx: Context, id: String) {
        val base = "content://" + authority(ctx)
        for (u in listOf("$base/metadata", "$base/metadata/$id", "$base/stickers/$id")) {
            try { ctx.contentResolver.notifyChange(Uri.parse(u), null) } catch (e: Exception) { /* ignore */ }
        }
    }
}

/**
 * What WhatsApp reads a pack from (the paths and column names are WhatsApp's; see its sample StickerContentProvider):
 *  metadata, metadata/<id>, stickers/<id> and stickers_asset/<id>/<file>. Only WhatsApp may read it
 *  (com.whatsapp.sticker.READ, in the manifest).
 */
class StickerPackProvider : ContentProvider() {
    private val packColumns = arrayOf(
        "sticker_pack_identifier", "sticker_pack_name", "sticker_pack_publisher", "sticker_pack_icon",
        "android_play_store_link", "ios_app_download_link", "sticker_pack_publisher_email", "sticker_pack_publisher_website",
        "sticker_pack_privacy_policy_website", "sticker_pack_license_agreement_website", "image_data_version",
        "whatsapp_will_not_cache_stickers", "animated_sticker_pack",
    )
    private val stickerColumns = arrayOf("sticker_file_name", "sticker_emoji", "sticker_accessibility_text", "sticker_sound_file_name")

    override fun onCreate(): Boolean = true

    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor {
        val ctx = context ?: throw IllegalStateException("no context")
        val seg = uri.pathSegments
        val packs = PackStore.published(ctx)
        return when {
            seg.size == 1 && seg[0] == "metadata" -> packCursor(uri, packs)
            seg.size == 2 && seg[0] == "metadata" -> packCursor(uri, packs.filter { it.optString("id") == seg[1] })
            seg.size == 2 && seg[0] == "stickers" -> {
                val c = MatrixCursor(stickerColumns)
                packs.find { it.optString("id") == seg[1] }?.optJSONObject("pub")?.optJSONArray("stickers")?.let { arr ->
                    for (i in 0 until arr.length()) {
                        val s = arr.getJSONObject(i)
                        c.addRow(arrayOf<Any?>(s.getString("file"), s.optString("emoji"), null, s.optString("sound").ifEmpty { null }))
                    }
                }
                c.setNotificationUri(ctx.contentResolver, uri)
                c
            }
            else -> throw IllegalArgumentException("Unknown URI: $uri")
        }
    }

    private fun packCursor(uri: Uri, packs: List<JSONObject>): Cursor {
        val c = MatrixCursor(packColumns)
        for (p in packs) {
            val pub = p.getJSONObject("pub")
            c.addRow(arrayOf<Any?>(
                p.getString("id"), pub.optString("name").ifEmpty { p.optString("name") }, pub.optString("publisher").ifEmpty { p.optString("publisher") },
                pub.getString("tray"), "", "", "", "", "", "", pub.optInt("version", 1).toString(), 0, if (pub.optBoolean("animated")) 1 else 0,
            ))
        }
        context?.let { c.setNotificationUri(it.contentResolver, uri) }
        return c
    }

    /** The file, if it belongs to what WhatsApp has for that pack. */
    private fun fileFor(uri: Uri): File? {
        val ctx = context ?: return null
        val seg = uri.pathSegments
        if (seg.size != 3 || seg[0] != "stickers_asset" || !PackStore.validId(seg[1]) || !PackStore.validFile(seg[2])) return null
        val pub = PackStore.published(ctx).find { it.optString("id") == seg[1] }?.optJSONObject("pub") ?: return null
        val name = seg[2]
        var ok = pub.optString("tray") == name
        val arr = pub.optJSONArray("stickers") ?: JSONArray()
        for (i in 0 until arr.length()) {
            val s = arr.getJSONObject(i)
            if (s.optString("file") == name || s.optString("sound") == name) ok = true
        }
        if (!ok) return null
        return File(PackStore.packDir(ctx, seg[1]), name).takeIf { it.isFile }
    }

    override fun openAssetFile(uri: Uri, mode: String): AssetFileDescriptor? {
        val f = fileFor(uri) ?: return null
        return AssetFileDescriptor(ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY), 0, f.length())
    }

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor? {
        val f = fileFor(uri) ?: return null
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    override fun getType(uri: Uri): String {
        val seg = uri.pathSegments
        val auth = context?.let { PackStore.authority(it) } ?: ""
        return when {
            seg.size == 1 && seg[0] == "metadata" -> "vnd.android.cursor.dir/vnd.$auth.metadata"
            seg.size == 2 && seg[0] == "metadata" -> "vnd.android.cursor.item/vnd.$auth.metadata"
            seg.size == 2 && seg[0] == "stickers" -> "vnd.android.cursor.dir/vnd.$auth.stickers"
            seg.size == 3 && seg[0] == "stickers_asset" -> when {
                seg[2].endsWith(".webp") -> "image/webp"
                seg[2].endsWith(".png") -> "image/png"
                seg[2].endsWith(".opus") -> "audio/ogg"
                else -> throw IllegalArgumentException("Unknown URI: $uri")
            }
            else -> throw IllegalArgumentException("Unknown URI: $uri")
        }
    }

    override fun insert(uri: Uri, values: ContentValues?): Uri? = throw UnsupportedOperationException("Not supported")
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = throw UnsupportedOperationException("Not supported")
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = throw UnsupportedOperationException("Not supported")
}
