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
)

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
