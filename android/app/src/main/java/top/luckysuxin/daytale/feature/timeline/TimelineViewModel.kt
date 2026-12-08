package top.luckysuxin.daytale.feature.timeline

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.builtins.ListSerializer
import top.luckysuxin.daytale.core.library.LibraryService
import top.luckysuxin.daytale.core.library.MomentStore
import top.luckysuxin.daytale.core.library.TimelineEntry
import top.luckysuxin.daytale.core.library.mergeTimeline
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.core.support.OfflineCache
import top.luckysuxin.daytale.design.CoverImage

/**
 * One album's timeline: local rows observed from Room, cloud rows paged from the
 * server, merged by [mergeTimeline]. Creating a moment never talks to the
 * network — the Room insert lands here through the flow and shows up instantly.
 */
class TimelineViewModel(
    private val albumId: String,
    private val library: LibraryService,
    private val moments: MomentStore,
    private val offline: OfflineCache,
) : ViewModel() {

    data class State(
        val entries: List<TimelineEntry> = emptyList(),
        val loading: Boolean = true,
        val error: String? = null,
        val stale: Boolean = false,
        val nextCursor: String? = null,
        val loadingMore: Boolean = false,
        val localCount: Int = 0,
        val cloudCount: Int = 0,
    )

    /** The cache is per album: two albums must never overwrite each other. */
    private val cacheKey = "moments_$albumId"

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
    }

    fun refresh() {
        viewModelScope.launch {
            runCatching { library.moments(albumId) }
                .onSuccess { page ->
                    cloud.value = page.items
                    offline.save(cacheKey, page.items, ListSerializer(MomentSummary.serializer()))
                    meta.update {
                        it.copy(
                            loading = false,
                            error = null,
                            stale = false,
                            nextCursor = page.nextCursor,
                        )
                    }
                }
                .onFailure { error ->
                    val hasRows = cloud.value.isNotEmpty()
                    meta.update {
                        it.copy(
                            loading = false,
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
    )
}
