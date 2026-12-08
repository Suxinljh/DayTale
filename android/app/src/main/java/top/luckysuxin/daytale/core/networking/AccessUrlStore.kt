package top.luckysuxin.daytale.core.networking

import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

enum class ImageVariant(val wire: String) {
    THUMBNAIL("thumbnail"),
    ORIGINAL("original"),
}

/**
 * Batched `/img` URL signing (`AccessURLStore.swift`).
 *
 * List responses already carry signed URLs, but their lifetime is minutes, so a
 * screen left open outlives them. Instead of treating those URLs as identities,
 * this keeps a per-`assetId|variant` cache, reuses the list URL until it is close
 * to expiry, and otherwise asks `POST /api/assets/access-urls` for up to 200 at
 * once. A failure is silent: the caller keeps the fallback URL.
 */
class AccessUrlStore(private val client: ApiClient) {

    private val urls = ConcurrentHashMap<String, String>()
    private val signing = ConcurrentHashMap.newKeySet<String>()
    private val mutex = Mutex()

    /** Set at sign-in, cleared on sign-out: a signed URL is a bearer for one object. */
    @Volatile
    private var enabled = false
    private var accountId: String? = null

    fun reset(accountId: String?) {
        this.accountId = accountId
        enabled = accountId != null
        urls.clear()
        signing.clear()
    }

    /** Synchronous lookup for composables; falls back to the list URL. */
    fun url(assetId: String, variant: ImageVariant, fallback: String?): String? {
        val cached = urls[key(assetId, variant)]
        if (cached != null && !expiring(cached)) return cached
        if (fallback != null && !expiring(fallback)) {
            urls[key(assetId, variant)] = fallback
            return fallback
        }
        return fallback
    }

    suspend fun warm(assetIds: List<String>, variant: ImageVariant) {
        if (!enabled || assetIds.isEmpty()) return
        val missing = assetIds.filter { id ->
            val cached = urls[key(id, variant)]
            cached == null || expiring(cached)
        }
        if (missing.isEmpty()) return
        sign(missing, variant)
    }

    /** One re-sign, used after an image request failed with a stale signature. */
    suspend fun refresh(assetId: String, variant: ImageVariant): String? {
        urls.remove(key(assetId, variant))
        sign(listOf(assetId), variant)
        return urls[key(assetId, variant)]
    }

    private suspend fun sign(assetIds: List<String>, variant: ImageVariant) = mutex.withLock {
        val unique = assetIds.filter { signing.add(key(it, variant)) }
        if (unique.isEmpty()) return@withLock
        try {
            unique.chunked(MAX_PER_CALL).forEach { chunk ->
                val signed = runCatching {
                    client.post<SignRequest, ApiEnvelope<Map<String, String>>>(
                        "/api/assets/access-urls",
                        SignRequest(assetIds = chunk, variant = variant.wire),
                    ).data
                }.getOrNull() ?: return@forEach
                signed.forEach { (assetId, raw) -> urls[key(assetId, variant)] = raw }
            }
        } finally {
            unique.forEach { signing.remove(key(it, variant)) }
        }
    }

    private fun key(assetId: String, variant: ImageVariant) = "$assetId|${variant.wire}"

    /** `exp` is a Unix second timestamp (`worker/storage/image-url.ts`). */
    private fun expiring(url: String): Boolean {
        val raw = url.substringAfter("exp=", "").substringBefore('&').toLongOrNull() ?: return false
        return raw - System.currentTimeMillis() / 1000 <= REFRESH_MARGIN_SECONDS
    }

    @kotlinx.serialization.Serializable
    private data class SignRequest(val assetIds: List<String>, val variant: String)

    private companion object {
        const val MAX_PER_CALL = 200
        const val REFRESH_MARGIN_SECONDS = 60L
    }
}
