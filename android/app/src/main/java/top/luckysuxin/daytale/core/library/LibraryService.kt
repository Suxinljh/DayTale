package top.luckysuxin.daytale.core.library

import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.core.model.PhotoAsset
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

    private companion object {
        /** Page sizes mirror iOS: albums 50, timeline 40 (`Technical-Spec §5.2`). */
        const val ALBUM_PAGE = 50
        const val MOMENT_PAGE = 40
        const val ASSET_PAGE = 60
    }
}
