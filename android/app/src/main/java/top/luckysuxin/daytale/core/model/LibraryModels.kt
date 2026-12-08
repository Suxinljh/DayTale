package top.luckysuxin.daytale.core.model

import kotlinx.serialization.Serializable

/**
 * The read-only library DTOs, field-for-field with `Models.swift`. Names are
 * decoded verbatim from the Worker envelope; the Zod contract stays the single
 * source of truth, so nothing here may rename a field.
 */
@Serializable
data class AlbumSummary(
    val id: String,
    val title: String,
    val description: String? = null,
    val coverAssetId: String? = null,
    val coverUrl: String? = null,
    val coverImages: List<String> = emptyList(),
    val momentCount: Int = 0,
    val photoCount: Int = 0,
    val createdAt: Long = 0,
    val updatedAt: Long = 0,
    val featured: Boolean = false,
) {
    /** `coverUrl` is only signed for an explicit cover; otherwise the server
     * hands back the first photo of each earliest moment, which is the stack. */
    val displayCovers: List<String>
        get() = coverUrl?.takeIf { it.isNotEmpty() }?.let { listOf(it) } ?: coverImages
}

@Serializable
data class MomentSummary(
    val id: String,
    val albumId: String,
    val title: String,
    val description: String? = null,
    /** `YYYY-MM-DD`, the timeline sort key. */
    val eventDate: String,
    val coverAssetId: String? = null,
    val coverUrl: String? = null,
    val coverImages: List<String> = emptyList(),
    val coverWidth: Int? = null,
    val coverHeight: Int? = null,
    val photoCount: Int = 0,
    val status: String = "published",
    val createdAt: Long = 0,
    val updatedAt: Long = 0,
) {
    val displayCoverUrl: String?
        get() = coverUrl?.takeIf { it.isNotEmpty() } ?: coverImages.firstOrNull()

    /** The stack the cards fan: three thumbnails, or the explicit cover alone. */
    val displayCovers: List<String>
        get() = coverImages.ifEmpty {
            listOfNotNull(coverUrl?.takeIf { it.isNotEmpty() })
        }
}

@Serializable
data class PhotoAsset(
    val id: String,
    val momentId: String,
    val filename: String,
    val mimeType: String,
    val size: Long = 0,
    val width: Int? = null,
    val height: Int? = null,
    val takenAt: Long? = null,
    val thumbnailUrl: String? = null,
    val originalUrl: String? = null,
)

@Serializable
data class SettingsPayload(
    val featuredAlbumId: String? = null,
    val photoLayout: String = "grid",
    val storage: StorageStats = StorageStats(),
)

@Serializable
data class StorageStats(
    val photoCount: Int = 0,
    val bytesUsed: Long = 0,
    val bytesLimit: Long = 0,
    /** Bytes accepted but not yet published; the settings "上传中" card. */
    val pendingPhotoCount: Int = 0,
    val pendingBytes: Long = 0,
    val trashItemCount: Int = 0,
    val trashPhotoCount: Int = 0,
    val trashBytes: Long = 0,
)

/** One deletion root in `/api/trash`: an album, a moment or a single photo. */
@Serializable
data class TrashItem(
    val type: String,
    val id: String,
    val title: String = "",
    val thumbnailUrl: String? = null,
    /** Moments cascade-deleted inside an album root; 0 for other types. */
    val momentCount: Int = 0,
    val photoCount: Int = 0,
    val bytes: Long = 0,
    val deletedAt: Long = 0,
    val expiresAt: Long = 0,
) {
    val typeLabel: String
        get() = when (type) {
            "album" -> "相册"
            "moment" -> "瞬间"
            else -> "照片"
        }
}

@Serializable
data class RestoreResult(val id: String, val restored: Boolean = false)

@Serializable
data class PurgeResult(val id: String, val purged: Boolean = false)

@Serializable
data class EmptyTrashResult(val purged: Int = 0, val remaining: Int = 0)

@Serializable
data class AccountDeletionBody(val confirmation: String, val password: String)

@Serializable
data class AccountDeletionAck(val requestedAt: Long = 0, val status: String = "")

/**
 * Write bodies. `null` means "clear the field" on a PATCH, so the optional
 * properties are explicitly nullable rather than defaulted (`shared/schemas`).
 */
@Serializable
data class AlbumDraft(
    val title: String,
    val description: String? = null,
)

@Serializable
data class AlbumPatch(
    val title: String? = null,
    val description: String? = null,
)

@Serializable
data class MomentPatch(
    val title: String? = null,
    val eventDate: String? = null,
    val description: String? = null,
)

/** `DELETE /api/albums/:id` and `DELETE /api/moments/:id` both answer with this. */
@Serializable
data class DeletedRef(
    val id: String,
    val deleted: Boolean = false,
)
