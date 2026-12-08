package top.luckysuxin.daytale.core.library

import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import top.luckysuxin.daytale.core.model.AlbumDraft
import top.luckysuxin.daytale.core.model.AlbumPatch
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.core.model.DeletedRef
import top.luckysuxin.daytale.core.model.EmptyTrashResult
import top.luckysuxin.daytale.core.model.MomentPatch
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.core.model.PhotoAsset
import top.luckysuxin.daytale.core.model.PurgeResult
import top.luckysuxin.daytale.core.model.RestoreResult
import top.luckysuxin.daytale.core.model.SettingsPayload
import top.luckysuxin.daytale.core.model.TrashItem
import top.luckysuxin.daytale.core.networking.ApiClient

/** One page of a cursor list plus the cursor that follows it. */
data class Page<T>(val items: List<T>, val nextCursor: String?)

/**
 * Reads of the cloud library, straight onto the existing Worker endpoints —
 * nothing here has an Android-only variant.
 */
class LibraryService(private val client: ApiClient) {

    suspend fun albums(cursor: String? = null): Page<AlbumSummary> {
        val query = buildList {
            add("limit" to ALBUM_PAGE.toString())
            cursor?.let { add("cursor" to it) }
        }
        val envelope = client.getEnvelope<List<AlbumSummary>>("/api/albums", query)
        return Page(envelope.data, envelope.meta?.nextCursor)
    }

    /** One album with fresh counts, exactly as the iOS page header refetches it. */
    suspend fun album(albumId: String): AlbumSummary =
        client.get("/api/albums/$albumId")

    /** One moment; a deleted one answers 404, which the timeline reports as drift. */
    suspend fun moment(momentId: String): MomentSummary =
        client.get("/api/moments/$momentId")

    suspend fun moments(albumId: String, cursor: String? = null): Page<MomentSummary> {
        val query = buildList {
            add("limit" to MOMENT_PAGE.toString())
            cursor?.let { add("cursor" to it) }
        }
        val envelope = client.getEnvelope<List<MomentSummary>>(
            "/api/albums/$albumId/moments",
            query,
        )
        return Page(envelope.data, envelope.meta?.nextCursor)
    }

    /**
     * Writes. Nothing is cached here: the caller owns the result and both list
     * screens refetch, which is cheaper than keeping a second copy in sync.
     */
    suspend fun createAlbum(title: String, description: String?): AlbumSummary =
        client.post<AlbumDraft, AlbumSummary>(
            "/api/albums",
            AlbumDraft(title = title, description = description?.takeIf { it.isNotBlank() }),
        )

    suspend fun updateAlbum(
        albumId: String,
        title: String,
        description: String?,
    ): AlbumSummary = client.patch<AlbumPatch, AlbumSummary>(
        "/api/albums/$albumId",
        AlbumPatch(title = title, description = description?.takeIf { it.isNotBlank() }),
    )

    suspend fun deleteAlbum(albumId: String): DeletedRef =
        client.delete("/api/albums/$albumId")

    suspend fun setFeatured(albumId: String, featured: Boolean): Boolean {
        if (featured) {
            client.post<Unit, SettingsPayload>("/api/albums/$albumId/feature", Unit)
        } else {
            client.delete<SettingsPayload>("/api/albums/$albumId/feature")
        }
        return featured
    }

    suspend fun updateMoment(
        momentId: String,
        title: String,
        eventDate: String,
        description: String?,
    ): MomentSummary = client.patch<MomentPatch, MomentSummary>(
        "/api/moments/$momentId",
        MomentPatch(
            title = title,
            eventDate = eventDate,
            description = description?.takeIf { it.isNotBlank() },
        ),
    )

    suspend fun deleteMoment(momentId: String): DeletedRef =
        client.delete("/api/moments/$momentId")

    suspend fun momentAssets(momentId: String, cursor: String? = null): Page<PhotoAsset> {
        val query = buildList {
            add("limit" to ASSET_PAGE.toString())
            cursor?.let { add("cursor" to it) }
        }
        val envelope = client.getEnvelope<List<PhotoAsset>>(
            "/api/moments/$momentId/assets",
            query,
        )
        return Page(envelope.data, envelope.meta?.nextCursor)
    }

    /**
     * Settings. `storage` travels inside this payload on the server
     * (`SettingsPayload`), so the settings page needs exactly one call.
     */
    suspend fun settings(): SettingsPayload = client.get("/api/settings")

    /**
     * PATCH only the field that changed. `featuredAlbumId` is triply optional:
     * an outer null means "leave it", an inner null means "clear it" (the
     * server stores 「最新」 as absence), a value picks an album.
     */
    suspend fun updateSettings(
        featuredAlbumId: String?? = null,
        photoLayout: String? = null,
    ): SettingsPayload {
        val body = buildJsonObject {
            if (featuredAlbumId != null) {
                val value = featuredAlbumId
                if (value == null) put("featuredAlbumId", JsonNull) else put("featuredAlbumId", value)
            }
            photoLayout?.let { put("photoLayout", it) }
        }
        return client.patch<JsonObject, SettingsPayload>("/api/settings", body)
    }

    // MARK: - Trash

    suspend fun trash(cursor: String? = null): Page<TrashItem> {
        val query = buildList {
            add("limit" to TRASH_PAGE.toString())
            cursor?.let { add("cursor" to it) }
        }
        val envelope = client.getEnvelope<List<TrashItem>>("/api/trash", query)
        return Page(envelope.data, envelope.meta?.nextCursor)
    }

    suspend fun restoreTrash(item: TrashItem): RestoreResult =
        client.post<Unit, RestoreResult>("/api/trash/${item.type}/${item.id}/restore", Unit)

    suspend fun purgeTrash(item: TrashItem): PurgeResult =
        client.delete("/api/trash/${item.type}/${item.id}")

    /** Purges one bounded batch per call; keep calling while `remaining > 0`. */
    suspend fun emptyTrash(): EmptyTrashResult =
        client.post<Unit, EmptyTrashResult>("/api/trash/empty", Unit)

    suspend fun deleteAsset(assetId: String): DeletedRef =
        client.delete("/api/assets/$assetId")

    private companion object {
        /** Page sizes mirror iOS: albums 50, timeline 40 (`Technical-Spec §5.2`). */
        const val ALBUM_PAGE = 50
        const val MOMENT_PAGE = 40
        const val ASSET_PAGE = 60
        const val TRASH_PAGE = 30
    }
}
