package top.luckysuxin.daytale.core.backup

import kotlinx.serialization.Serializable
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.core.networking.ApiClient
import java.io.File
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody

@Serializable
data class DraftBody(val title: String, val eventDate: String, val description: String? = null)

@Serializable
data class DraftCreated(val momentId: String, val status: String = "draft")

@Serializable
data class ThumbSpec(
    val mimeType: String,
    val size: Long,
    val width: Int,
    val height: Int,
)

@Serializable
data class UploadFileSpec(
    val clientId: String,
    val filename: String,
    val mimeType: String,
    val size: Long,
    val width: Int? = null,
    val height: Int? = null,
    val thumbnail: ThumbSpec? = null,
)

@Serializable
data class IntentsBody(val files: List<UploadFileSpec>)

/** Answer of `POST /api/moments/:id/assets/upload-intents`. */
@Serializable
data class UploadIntent(
    val clientId: String,
    val assetId: String,
    val originalUploadUrl: String,
    val thumbnailUploadUrl: String? = null,
    val expiresAt: Long? = null,
)

@Serializable
data class AssetResult(val id: String, val status: String = "pending")

/** `POST /api/moments/:id/publish` answers with the published moment. */
@Serializable
data class PublishResult(val id: String, val status: String = "ready")

/**
 * The four backup calls. The presigned PUT deliberately goes through its own
 * bare client: the URL already carries the signature, and sending our bearer
 * token to the storage origin would leak it.
 */
class BackupService(private val client: ApiClient) {

    private val putClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .writeTimeout(120, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    suspend fun createDraft(albumId: String, title: String, eventDate: String, description: String?): String =
        client.post<DraftBody, DraftCreated>(
            "/api/albums/$albumId/moments/drafts",
            DraftBody(title, eventDate, description),
        ).momentId

    suspend fun uploadIntents(momentId: String, files: List<UploadFileSpec>): List<UploadIntent> =
        client.post<IntentsBody, List<UploadIntent>>(
            "/api/moments/$momentId/assets/upload-intents",
            IntentsBody(files),
        )

    /** Presigned PUT — no auth header, so it uses the plain client. */
    private fun putDirect(url: String, file: File, mimeType: String) {
        val request = Request.Builder()
            .url(url)
            .put(file.asRequestBody(mimeType.toMediaType()))
            .build()
        putClient.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                error("上传失败（HTTP ${response.code}）")
            }
        }
    }

    /**
     * Uploads one asset's bytes, direct first.
     *
     * The presigned URL points at `*.r2.cloudflarestorage.com`, which mainland
     * China networks refuse at the TLS handshake — there the direct PUT can
     * never succeed, so a failure falls back to the Worker relay on the API
     * hostname. Every other failure (expired signature, 5xx) is retried the
     * same way, which costs one request and cannot make things worse.
     */
    suspend fun put(
        assetId: String,
        variant: String,
        url: String?,
        file: File,
        mimeType: String,
    ) {
        val direct = url?.takeIf { it.isNotEmpty() }?.let { target ->
            runCatching { withContext(Dispatchers.IO) { putDirect(target, file, mimeType) } }
        }
        if (direct?.isSuccess == true) return

        client.putFile(
            "/api/assets/$assetId/content",
            file,
            mimeType,
            listOf("variant" to variant),
        )
    }

    suspend fun complete(assetId: String): AssetResult =
        client.post<Unit, AssetResult>("/api/assets/$assetId/complete", Unit)

    suspend fun publish(momentId: String): PublishResult =
        client.post<Unit, PublishResult>("/api/moments/$momentId/publish", Unit)

    /** Used by the queue to learn a moment's album — kept for symmetry with iOS. */
    suspend fun album(albumId: String): AlbumSummary = client.get("/api/albums/$albumId")

    suspend fun moment(momentId: String): MomentSummary = client.get("/api/moments/$momentId")
}
