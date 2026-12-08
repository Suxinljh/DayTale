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
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * Cloud images: memory decode cache + our own disk cache (`ImagePipeline.swift`).
 *
 * The cache key strips the signature on purpose — `{accountId}_{path with / → _}`
 * — so a re-signed URL for the same object is a hit, and signing lifetimes never
 * leak into identity (`Technical-Spec §10.2`). Anything larger than
 * [MAX_CACHED_BYTES] is shown but not written to disk.
 */
class ImagePipeline(private val client: OkHttpClient, private val cacheRoot: File) {

    private val bitmapCache = object : LruCache<String, Bitmap>(memoryBudgetKb()) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount / 1024
    }
    private val inFlight = ConcurrentHashMap<String, Mutex>()
    private var accountId: String? = null
    private var directory: File = cacheRoot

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
                runCatching { file.readBytes() }.getOrNull()
            } else {
                download(url)?.also { payload ->
                    if (payload.size <= MAX_CACHED_BYTES) {
                        runCatching {
                            directory.mkdirs()
                            file.writeBytes(payload)
                        }
                    }
                }
            } ?: return@withLock null
            decode(bytes, targetWidth)?.also { bitmap -> bitmapCache.put(key, bitmap) }
        }
    }

    private fun download(url: String): ByteArray? = runCatching {
        val request = Request.Builder().url(url).get().build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("HTTP ${response.code}")
            response.body?.bytes()
        }
    }.onFailure { error ->
        // Silent in release; a missing thumbnail is not worth a crash report.
        if (top.luckysuxin.daytale.BuildConfig.DEBUG) {
            android.util.Log.w("DayTaleImages", "download failed: $url", error)
        }
    }.getOrNull()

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
    }
}
