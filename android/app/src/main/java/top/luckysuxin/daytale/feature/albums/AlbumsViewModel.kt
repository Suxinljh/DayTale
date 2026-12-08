package top.luckysuxin.daytale.feature.albums

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.builtins.ListSerializer
import top.luckysuxin.daytale.core.library.LibraryService
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.core.networking.ApiException
import top.luckysuxin.daytale.core.support.OfflineCache

/**
 * Album list state with the offline rule from `TimelineView`:
 * a cached payload is always preferable to an error page, and it is labelled as
 * stale rather than presented as fresh.
 */
class AlbumsViewModel(
    private val library: LibraryService,
    private val offline: OfflineCache,
) : ViewModel() {

    data class State(
        val albums: List<AlbumSummary> = emptyList(),
        val loading: Boolean = true,
        val refreshing: Boolean = false,
        val stale: Boolean = false,
        val error: String? = null,
        val nextCursor: String? = null,
        val loadingMore: Boolean = false,
    )

    private val _state = MutableStateFlow(State())
    val state: StateFlow<State> = _state.asStateFlow()

    /** True once the cache has been consulted; the network pass runs afterwards. */
    private var restored = false

    init {
        restore()
        refresh()
    }

    private fun restore() {
        val snapshot = offline.load(CACHE_KEY, ListSerializer(AlbumSummary.serializer())) ?: return
        restored = true
        _state.update {
            it.copy(albums = snapshot.value, loading = false, stale = true)
        }
    }

    fun refresh() {
        if (_state.value.refreshing) return
        _state.update { it.copy(refreshing = true, error = null) }
        viewModelScope.launch {
            runCatching { library.albums() }
                .onSuccess { page ->
                    offline.save(CACHE_KEY, page.items, ListSerializer(AlbumSummary.serializer()))
                    _state.update {
                        it.copy(
                            albums = page.items,
                            nextCursor = page.nextCursor,
                            loading = false,
                            refreshing = false,
                            stale = false,
                            error = null,
                        )
                    }
                }
                .onFailure { error ->
                    _state.update {
                        it.copy(
                            loading = false,
                            refreshing = false,
                            // Keep the cached page if we have one; only a cold
                            // start with no cache may show the error state.
                            error = if (it.albums.isEmpty()) error.message() else null,
                            stale = it.albums.isNotEmpty(),
                        )
                    }
                }
        }
    }

    fun loadMore() {
        val cursor = _state.value.nextCursor ?: return
        if (_state.value.loadingMore) return
        _state.update { it.copy(loadingMore = true) }
        viewModelScope.launch {
            runCatching { library.albums(cursor) }
                .onSuccess { page ->
                    _state.update {
                        it.copy(
                            albums = it.albums + page.items,
                            nextCursor = page.nextCursor,
                            loadingMore = false,
                        )
                    }
                }
                .onFailure { _state.update { it.copy(loadingMore = false, nextCursor = null) } }
        }
    }

    private fun Throwable.message(): String =
        if (this is ApiException) message.orEmpty() else "加载相册失败，请稍后重试。"

    private companion object {
        const val CACHE_KEY = "albums"
    }
}
