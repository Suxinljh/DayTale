package top.luckysuxin.daytale.feature.timeline

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.serialization.builtins.ListSerializer
import top.luckysuxin.daytale.core.library.LibraryService
import top.luckysuxin.daytale.core.library.MomentStore
import top.luckysuxin.daytale.core.library.TimelineEntry
import top.luckysuxin.daytale.core.library.mergeTimeline
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.core.networking.ApiException
import top.luckysuxin.daytale.core.support.OfflineCache
import top.luckysuxin.daytale.design.CoverImage

/**
 * One album's timeline: local rows observed from Room, cloud rows paged from the
 * server, merged by [mergeTimeline]. Creating a moment never talks to the
 * network — the Room insert lands here through the flow and shows up instantly.
 */
class TimelineViewModel(
    album: AlbumSummary,
    private val library: LibraryService,
    private val moments: MomentStore,
    private val offline: OfflineCache,
) : ViewModel() {

    private val albumId: String = album.id

    /** The header's own copy: the list hands over a snapshot, the server has newer counts. */
    private val _album = MutableStateFlow(album)
    val album = _album.asStateFlow()

    /** Set once the album is gone, so the caller can pop instead of showing a dead page. */
    private val _deleted = MutableStateFlow(false)
    val deleted = _deleted.asStateFlow()

    private val _actionError = MutableStateFlow<String?>(null)
    val actionError = _actionError.asStateFlow()

    data class State(
        val entries: List<TimelineEntry> = emptyList(),
        val loading: Boolean = true,
        val error: String? = null,
        val stale: Boolean = false,
        val refreshing: Boolean = false,
        val nextCursor: String? = null,
        val loadingMore: Boolean = false,
        val localCount: Int = 0,
        val cloudCount: Int = 0,
        /** Local moments whose cloud twin answered 404 — shown, never auto-deleted. */
        val driftIds: Set<String> = emptySet(),
    )

    /** The cache is per album: two albums must never overwrite each other. */
    private val cacheKey = "moments_$albumId"

    private var inFlight = false

    /** When the cloud page was last read — its thumbnail signatures start ageing. */
    private var lastLoadedAt = 0L

    private val meta = MutableStateFlow(State())
    private val cloud = MutableStateFlow<List<MomentSummary>>(emptyList())

    val state = combine(moments.momentsInAlbum(albumId), cloud, meta) { local, cloudRows, base ->
        base.copy(
            entries = mergeTimeline(local.map { it.toEntry() }, cloudRows),
            localCount = local.size,
            cloudCount = cloudRows.size,
        )
    }.stateIn(
        scope = viewModelScope,
        started = kotlinx.coroutines.flow.SharingStarted.WhileSubscribed(5_000),
        initialValue = State(),
    )

    init {
        restore()
        refresh()
        refreshAlbum()
    }

    fun refreshAlbum() {
        viewModelScope.launch {
            runCatching { library.album(albumId) }.onSuccess { _album.value = it }
        }
    }

    /**
     * A backup can be deleted on the web while the phone keeps its photos. The
     * server answers 404 for a missing twin, and that is the only signal we act
     * on: any other failure is treated as "unknown" so a flaky network never
     * looks like data loss. Nothing is removed here (`PRD §4.5`).
     */
    private suspend fun auditDrift(cloudIds: Set<String>) {
        val local = moments.momentsInAlbum(albumId).first().map { it.record }
        val candidates = local.filter {
            it.remoteMomentId != null && it.remoteMomentId !in cloudIds
        }
        if (candidates.isEmpty()) {
            meta.update { it.copy(driftIds = emptySet()) }
            return
        }
        val gone = mutableSetOf<String>()
        for (record in candidates) {
            val remoteId = record.remoteMomentId ?: continue
            val failure = runCatching { library.moment(remoteId) }.exceptionOrNull()
            if (failure is ApiException.Server && failure.status == 404) gone += record.localId
        }
        meta.update { it.copy(driftIds = gone) }
    }

    /** "Keep it here": the photos stay and the row is no longer a cloud twin. */
    fun keepDrift(localId: String) {
        viewModelScope.launch {
            runCatching { moments.keepLocal(localId) }
                .onSuccess { meta.update { it.copy(driftIds = it.driftIds - localId) } }
                .onFailure { _actionError.value = it.message ?: "操作失败，请重试。" }
        }
    }

    /** "Remove the phone's copy": local rows and copied files only. */
    fun removeDrift(localId: String) {
        viewModelScope.launch {
            runCatching { moments.delete(localId) }
                .onSuccess { meta.update { it.copy(driftIds = it.driftIds - localId) } }
                .onFailure { _actionError.value = it.message ?: "删除失败，请重试。" }
        }
    }

    fun clearActionError() {
        _actionError.value = null
    }

    fun toggleFeatured() {
        val next = !_album.value.featured
        viewModelScope.launch {
            runCatching { library.setFeatured(albumId, next) }
                .onSuccess { _album.update { it.copy(featured = next) } }
                .onFailure { _actionError.value = it.message ?: "操作失败，请重试。" }
        }
    }

    fun deleteAlbum() {
        viewModelScope.launch {
            runCatching { library.deleteAlbum(albumId) }
                .onSuccess { _deleted.value = true }
                .onFailure { _actionError.value = it.message ?: "删除失败，请重试。" }
        }
    }

    fun refresh() {
        fetch(silent = false)
    }

    /**
     * Moment cards inside this album draw the same short-lived signed thumbnails
     * the wall does, and this view model is kept for the whole process, so the
     * list is re-read when its signatures are about to lapse.
     */
    fun refreshIfStale() {
        if (System.currentTimeMillis() - lastLoadedAt <= SIGNATURE_WINDOW_MILLIS) return
        fetch(silent = true)
    }

    private fun fetch(silent: Boolean) {
        if (inFlight) return
        inFlight = true
        if (!silent) meta.update { it.copy(refreshing = true) }
        viewModelScope.launch {
            runCatching { library.moments(albumId) }
                .onSuccess { page ->
                    inFlight = false
                    lastLoadedAt = System.currentTimeMillis()
                    auditDrift(page.items.map { it.id }.toSet())
                    cloud.value = page.items
                    offline.save(cacheKey, page.items, ListSerializer(MomentSummary.serializer()))
                    meta.update {
                        it.copy(
                            loading = false,
                            refreshing = false,
                            error = null,
                            stale = false,
                            nextCursor = page.nextCursor,
                        )
                    }
                }
                .onFailure { error ->
                    inFlight = false
                    lastLoadedAt = System.currentTimeMillis()
                    val hasRows = cloud.value.isNotEmpty()
                    meta.update {
                        it.copy(
                            loading = false,
                            refreshing = false,
                            error = if (hasRows) null else (error.message ?: "加载瞬间失败。"),
                            stale = hasRows,
                        )
                    }
                }
        }
    }

    fun loadMore() {
        val cursor = meta.value.nextCursor ?: return
        if (meta.value.loadingMore) return
        meta.update { it.copy(loadingMore = true) }
        viewModelScope.launch {
            runCatching { library.moments(albumId, cursor) }
                .onSuccess { page ->
                    cloud.update { it + page.items }
                    meta.update { it.copy(nextCursor = page.nextCursor, loadingMore = false) }
                }
                .onFailure { meta.update { it.copy(loadingMore = false, nextCursor = null) } }
        }
    }

    /** A cache hit still shows rows but keeps the "stale" label honest. */
    private fun restore() {
        val snapshot = offline.load(cacheKey, ListSerializer(MomentSummary.serializer())) ?: return
        cloud.value = snapshot.value
        meta.update { it.copy(loading = false, stale = true) }
    }

    private fun MomentStore.LocalMoment.toEntry() = TimelineEntry.Local(
        record = record,
        photoCount = photoCount,
        covers = covers.map { CoverImage.Local(uri = it.mediaUri, file = it.localFile) },
        doneCount = doneCount,
        failedCount = failedCount,
        coverWidth = covers.firstOrNull()?.pixelWidth,
        coverHeight = covers.firstOrNull()?.pixelHeight,
    )

    private companion object {
        /**
         * Half the shortest a signed image URL can live (`ACCESS_URL_TTL` 300 s
         * plus at most one 300 s bucket).
         */
        const val SIGNATURE_WINDOW_MILLIS = 150_000L
    }
}
