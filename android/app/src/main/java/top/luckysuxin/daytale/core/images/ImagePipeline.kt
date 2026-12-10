package top.luckysuxin.daytale.core.images

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import java.io.File
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * Cloud images: memory decode cache + our own disk cache (`ImagePipeline.swift`).
 *
 * The cache key strips the signature on purpose — `{accountId}_{path with / → _}`
 * — so a re-signed URL for the same object is a hit, and signing lifetimes never
 * leak into identity (`Technical-Spec §10.2`). Anything larger than
 * [MAX_CACHED_BYTES] is shown but not written to disk.
 *
 * Disk budgets are two-level like the iOS pipeline: thumbnails 200 MB, originals
 * 300 MB, 500 MB combined, LRU by mtime. Enforcement is throttled to one pass
 * every five seconds so a grid of thirty thumbnails costs one directory walk.
 */
class ImagePipeline(
    private val client: OkHttpClient,
    private val cacheRoot: File,
    // The API host, kept as a second address for the same object.
    //
    // `/img/*` is served by the same Worker on both hostnames — the signature
    // covers the object key and the expiry, never the host — so a network where
    // the image hostname is unreachable (mainland carriers do this to R2 and to
    // some subdomains) can still read every image from the API host. It is only
    // tried after the image host fails, so the normal path costs nothing.
    private val fallbackHost: String? = null,
) {

    data class DiskUsage(val thumbnails: Long, val originals: Long) {
        val total: Long get() = thumbnails + originals
    }

    private val bitmapCache = object : LruCache<String, Bitmap>(memoryBudgetKb()) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount / 1024
    }
    private val inFlight = ConcurrentHashMap<String, Mutex>()
    private var accountId: String? = null
    private var directory: File = cacheRoot
    private var lastBudgetPass = 0L

    fun setAccount(accountId: String?) {
        this.accountId = accountId
        directory = File(cacheRoot, accountId ?: "anonymous")
    }

    /** Drops memory and disk, called on sign-out (`PRD §8.5`). */
    fun reset() {
        bitmapCache.evictAll()
        runCatching { directory.deleteRecursively() }
    }

    suspend fun load(url: String, targetWidth: Int): Bitmap? = withContext(Dispatchers.IO) {
        val key = cacheKey(url)
        bitmapCache.get(key)?.let { return@withContext it }
        val lock = inFlight.getOrPut(key) { Mutex() }
        lock.withLock {
            bitmapCache.get(key)?.let { return@withLock it }
            val file = File(directory, key)
            val bytes = if (file.exists()) {
                // Reading is a touch: LRU order is mtime.
                file.setLastModified(System.currentTimeMillis())
                runCatching { file.readBytes() }.getOrNull()
            } else {
                download(url)?.also { payload ->
                    if (payload.size <= MAX_CACHED_BYTES) {
                        runCatching {
                            directory.mkdirs()
                            file.writeBytes(payload)
                        }
                        maybeEnforceBudgets()
                    }
                }
            } ?: return@withLock null
            decode(bytes, targetWidth)?.also { bitmap -> bitmapCache.put(key, bitmap) }
        }
    }

    /**
     * Raw bytes for export — share, save to gallery, EXIF panel. Deliberately
     * bypasses the disk cache in both directions (`PRD §8.3-4`): a one-off read
     * must not evict something the grid is about to need.
     */
    suspend fun data(url: String): ByteArray? = withContext(Dispatchers.IO) { download(url) }

    fun diskUsage(): DiskUsage {
        val files = runCatching { directory.listFiles()?.filter { it.isFile } ?: emptyList() }
            .getOrDefault(emptyList())
        var thumbs = 0L
        var originals = 0L
        files.forEach { file ->
            if (isThumbnailKey(file.name)) thumbs += file.length() else originals += file.length()
        }
        return DiskUsage(thumbnails = thumbs, originals = originals)
    }

    /** Cache screen only: clears this account's copies, never the cloud objects. */
    fun clearDisk() {
        bitmapCache.evictAll()
        runCatching {
            directory.listFiles()?.forEach { it.deleteRecursively() }
        }
    }

    /**
     * A deleted asset/moment/album makes every cached copy stale. Keys carry the
     * object path, so a substring match is the whole rule (`invalidateAsset`… on
     * iOS). The fragment is an id, never a signed parameter.
     */
    fun invalidate(fragment: String) {
        if (fragment.isEmpty()) return
        bitmapCache.snapshot().keys
            .filter { it.contains(fragment) }
            .forEach { bitmapCache.remove(it) }
        runCatching {
            directory.listFiles()
                ?.filter { it.isFile && it.name.contains(fragment) }
                ?.forEach { it.delete() }
        }
    }

    private fun maybeEnforceBudgets() {
        val now = System.currentTimeMillis()
        if (now - lastBudgetPass < BUDGET_INTERVAL_MILLIS) return
        lastBudgetPass = now
        enforceBudgets()
    }

    /** Thumbnails first to their own ceiling, then originals, then combined. */
    private fun enforceBudgets() {
        val files = runCatching { directory.listFiles()?.filter { it.isFile } ?: emptyList() }
            .getOrDefault(emptyList())
        if (files.isEmpty()) return
        val byAge = files.sortedBy { it.lastModified() }
        val thumbnails = byAge.filter { isThumbnailKey(it.name) }.toMutableList()
        val originals = byAge.filterNot { isThumbnailKey(it.name) }.toMutableList()

        fun total() = thumbnails.sumOf { it.length() } + originals.sumOf { it.length() }
        fun evict(list: MutableList<File>) {
            val file = list.removeFirstOrNull() ?: return
            file.delete()
        }

        var guard = 0
        while (originals.sumOf { it.length() } > ORIGINAL_BUDGET && guard++ < 500) {
            evict(originals)
        }
        while (total() > COMBINED_BUDGET && originals.isNotEmpty() && guard++ < 1000) {
            evict(originals)
        }
        while (thumbnails.sumOf { it.length() } > THUMBNAIL_BUDGET && guard++ < 1500) {
            evict(thumbnails)
        }
        while (total() > COMBINED_BUDGET && thumbnails.isNotEmpty() && guard++ < 2000) {
            evict(thumbnails)
        }
    }

    private fun isThumbnailKey(name: String): Boolean = name.contains("thumbnails")

    private fun download(url: String): ByteArray? = fetch(url) ?: fetchOnApiHost(url)

    private fun fetch(url: String): ByteArray? = runCatching {
        val request = Request.Builder().url(url).get().build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("HTTP ${response.code}")
            response.body?.bytes()
        }
    }.onFailure { error ->
        // Silent in release; a missing thumbnail is not worth a crash report.
        if (top.luckysuxin.daytale.BuildConfig.DEBUG) {
            android.util.Log.w("DayTaleImages", "download failed: ${error.message}")
        }
    }.getOrNull()

    /** The same signed URL, re-addressed to the API host; null when it cannot differ. */
    private fun fetchOnApiHost(url: String): ByteArray? {
        val host = fallbackHost ?: return null
        val parsed = url.toHttpUrlOrNull() ?: return null
        if (parsed.host == host) return null
        val alternate = parsed.newBuilder().host(host).build()
        return fetch(alternate.toString())
    }

    private fun decode(bytes: ByteArray, targetWidth: Int): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        val options = BitmapFactory.Options().apply {
            inSampleSize = sampleSize(bounds.outWidth, targetWidth)
        }
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
    }

    /** `{accountId}_{path}` with separators folded, so `exp`/`sig` never matter. */
    fun cacheKey(url: String): String {
        val path = url.substringAfter("://", url).substringAfter('/', "").substringBefore('?')
        val flattened = path.replace('/', '_').ifEmpty { "root" }
        return "${accountId ?: "anonymous"}_$flattened"
    }

    private fun memoryBudgetKb(): Int {
        val max = Runtime.getRuntime().maxMemory() / 1024
        return (max / 8).toInt()
    }

    private fun sampleSize(width: Int, target: Int): Int {
        if (width <= 0 || target <= 0) return 1
        var sample = 1
        while (width / (sample * 2) >= target) sample *= 2
        return sample
    }

    private companion object {
        const val MAX_CACHED_BYTES = 25 * 1024 * 1024
        const val THUMBNAIL_BUDGET = 200L * 1024 * 1024
        const val ORIGINAL_BUDGET = 300L * 1024 * 1024
        const val COMBINED_BUDGET = 500L * 1024 * 1024
        const val BUDGET_INTERVAL_MILLIS = 5_000L
    }
}
