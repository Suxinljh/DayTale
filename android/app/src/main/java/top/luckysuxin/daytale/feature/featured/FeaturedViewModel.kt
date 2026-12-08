package top.luckysuxin.daytale.feature.featured

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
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
 * The featured page's data (`FeaturedView.swift`): albums, which one is featured,
 * and that album's strip. The strip merges Room and the cloud page with the same
 * rules as the timeline, so a moment created offline appears immediately while a
 * cloud-only moment still gets its cover.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class FeaturedViewModel(
    private val library: LibraryService,
    private val moments: MomentStore,
    private val offline: OfflineCache,
) : ViewModel() {

    @Serializable
    data class Snapshot(
        val albums: List<AlbumSummary> = emptyList(),
        val featuredAlbumId: String? = null,
        val moments: List<MomentSummary> = emptyList(),
    )

    data class State(
        val albums: List<AlbumSummary> = emptyList(),
        val activeAlbum: AlbumSummary? = null,
        val entries: List<TimelineEntry> = emptyList(),
        val loading: Boolean = true,
        val refreshing: Boolean = false,
        val error: String? = null,
        val stale: Boolean = false,
        val staleAt: Long = 0,
        val nextCursor: String? = null,
        val loadingMore: Boolean = false,
    )

    private data class Meta(
        val loading: Boolean = true,
        val refreshing: Boolean = false,
        val error: String? = null,
        val stale: Boolean = false,
        val staleAt: Long = 0L,
        val nextCursor: String? = null,
        val loadingMore: Boolean = false,
    )

    private val albums = MutableStateFlow<List<AlbumSummary>>(emptyList())
    private val featuredId = MutableStateFlow<String?>(null)
    private val activeId = MutableStateFlow<String?>(null)
    private val cloud = MutableStateFlow<List<MomentSummary>>(emptyList())
    private val meta = MutableStateFlow(Meta())

    private val local = activeId.flatMapLatest { id ->
        if (id == null) flowOf(emptyList()) else moments.momentsInAlbum(id)
    }

    private val _actionError = MutableStateFlow<String?>(null)
    val actionError: StateFlow<String?> = _actionError.asStateFlow()

    val state: StateFlow<State> = combine(
        local,
        cloud,
        albums,
        activeId,
        meta,
    ) { localRows, cloudRows, albumList, id, base ->
        State(
            albums = albumList,
            activeAlbum = albumList.firstOrNull { it.id == id },
            entries = mergeTimeline(localRows.map { it.toEntry() }, cloudRows),
            loading = base.loading,
            refreshing = base.refreshing,
            error = base.error,
            stale = base.stale,
            staleAt = base.staleAt,
            nextCursor = base.nextCursor,
            loadingMore = base.loadingMore,
        )
    }.stateIn(
        scope = viewModelScope,
        started = kotlinx.coroutines.flow.SharingStarted.WhileSubscribed(5_000),
        initialValue = State(),
    )

    init {
        restore()
        refresh()
    }

    /** The album the page follows: the featured setting, else the newest album. */
    private fun resolvedAlbumId(): String? {
        val list = albums.value
        val chosen = list.firstOrNull { it.id == featuredId.value }
            ?: list.firstOrNull { it.featured }
            ?: list.firstOrNull()
        return chosen?.id
    }

    private fun syncActive(): Boolean {
        val id = resolvedAlbumId()
        if (id == activeId.value) return false
        activeId.value = id
        cloud.value = emptyList()
        if (id != null) {
            // The timeline may already have cached this album's first page; use it
            // so switching the featured album is instant and then revalidated.
            offline.load("moments_$id", kotlinx.serialization.builtins.ListSerializer(MomentSummary.serializer()))
                ?.let { cloud.value = it.value }
            return true
        }
        return false
    }

    fun refresh() {
        if (meta.value.refreshing) return
        meta.update { it.copy(refreshing = true, error = null) }
        viewModelScope.launch {
            val albumsResult = runCatching { library.albums() }
            var failure: Throwable? = null
            albumsResult
                .onSuccess { albums.value = it.items }
                .onFailure { failure = it }

            runCatching { library.settings() }
                .onSuccess { featuredId.value = it.featuredAlbumId }
                .onFailure { if (failure == null) failure = it }

            // A switch only restores the cached first page; the network copy is
            // still pending, so the fetch runs on both paths. Skipping it here
            // left `loading` (and the spinner) true forever on first open.
            syncActive()
            val id = activeId.value
            if (id != null) {
                fetch(id)
            } else {
                meta.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        error = if (albums.value.isEmpty()) failure?.message() else null,
                        stale = albums.value.isNotEmpty(),
                    )
                }
            }
        }
    }

    private suspend fun fetch(id: String) {
        runCatching { library.moments(id) }
            .onSuccess { page ->
                if (activeId.value != id) return@onSuccess
                cloud.value = page.items
                meta.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        error = null,
                        stale = false,
                        staleAt = 0,
                        nextCursor = page.nextCursor,
                    )
                }
                saveSnapshot()
            }
            .onFailure { error ->
                if (activeId.value != id) return@onFailure
                val hasRows = cloud.value.isNotEmpty()
                meta.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        error = if (hasRows) null else error.message(),
                        stale = hasRows,
                    )
                }
            }
    }

    fun loadMore() {
        val cursor = meta.value.nextCursor ?: return
        val id = activeId.value ?: return
        if (meta.value.loadingMore) return
        meta.update { it.copy(loadingMore = true) }
        viewModelScope.launch {
            runCatching { library.moments(id, cursor) }
                .onSuccess { page ->
                    if (activeId.value != id) return@onSuccess
                    cloud.update { it + page.items }
                    meta.update { it.copy(nextCursor = page.nextCursor, loadingMore = false) }
                    saveSnapshot()
                }
                .onFailure { meta.update { it.copy(loadingMore = false, nextCursor = null) } }
        }
    }

    /** Choosing a featured album is a preference write, not a local-only switch. */
    fun selectAlbum(id: String) {
        if (featuredId.value == id && activeId.value == id) return
        featuredId.value = id
        activeId.value = id
        cloud.value = emptyList()
        offline.load("moments_$id", kotlinx.serialization.builtins.ListSerializer(MomentSummary.serializer()))
            ?.let { cloud.value = it.value }
        viewModelScope.launch {
            fetch(id)
            runCatching { library.updateSettings(featuredAlbumId = id) }
                .onFailure {
                    _actionError.value = it.message() ?: "精选相册未能保存，请稍后重试。"
                }
                .onSuccess { saveSnapshot() }
        }
    }

    fun clearActionError() {
        _actionError.value = null
    }

    fun forgetSnapshot() {
        offline.save(CACHE_KEY, Snapshot(), Snapshot.serializer())
    }

    private fun restore() {
        val snapshot = offline.load(CACHE_KEY, Snapshot.serializer()) ?: return
        if (snapshot.value.albums.isEmpty()) return
        albums.value = snapshot.value.albums
        featuredId.value = snapshot.value.featuredAlbumId
        activeId.value = resolvedAlbumId()
        cloud.value = snapshot.value.moments
        meta.update {
            it.copy(loading = false, stale = true, staleAt = snapshot.savedAt)
        }
    }

    private fun saveSnapshot() {
        offline.save(
            CACHE_KEY,
            Snapshot(albums.value, featuredId.value, cloud.value),
            Snapshot.serializer(),
        )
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

    private fun Throwable.message(): String =
        if (this is ApiException) message.orEmpty() else "加载精选失败，请稍后重试。"

    private companion object {
        const val CACHE_KEY = "featured"
    }
}
