package top.luckysuxin.daytale.feature.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.core.library.LibraryService
import top.luckysuxin.daytale.core.model.TrashItem
import top.luckysuxin.daytale.core.networking.ApiException

/**
 * `/api/trash` is cursor-paged and every action is server-authoritative
 * (`TrashView.swift`). Rows leave the list only after the server confirms; a
 * failed restore must not look like a successful one.
 */
class TrashViewModel(private val library: LibraryService) : ViewModel() {

    data class State(
        val items: List<TrashItem> = emptyList(),
        val loading: Boolean = true,
        val error: String? = null,
        val nextCursor: String? = null,
        val loadingMore: Boolean = false,
        val busyId: String? = null,
        val emptying: Boolean = false,
        val actionError: String? = null,
        val actionMessage: String? = null,
    )

    private val _state = MutableStateFlow(State())
    val state: StateFlow<State> = _state.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            runCatching { library.trash() }
                .onSuccess { page ->
                    _state.update {
                        it.copy(
                            items = page.items,
                            nextCursor = page.nextCursor,
                            loading = false,
                            error = null,
                        )
                    }
                }
                .onFailure { error ->
                    _state.update {
                        it.copy(
                            loading = false,
                            error = if (it.items.isEmpty()) error.message() else null,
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
            runCatching { library.trash(cursor) }
                .onSuccess { page ->
                    _state.update {
                        it.copy(
                            items = it.items + page.items,
                            nextCursor = page.nextCursor,
                            loadingMore = false,
                        )
                    }
                }
                .onFailure { _state.update { it.copy(loadingMore = false, nextCursor = null) } }
        }
    }

    fun restore(item: TrashItem) {
        action(item, "已恢复，可在相册中查看。") { library.restoreTrash(item) }
    }

    fun purge(item: TrashItem) {
        action(item, "已永久删除。") { library.purgeTrash(item) }
    }

    private fun action(
        item: TrashItem,
        successMessage: String,
        block: suspend () -> Any,
    ) {
        if (_state.value.busyId != null) return
        _state.update { it.copy(busyId = item.id, actionError = null, actionMessage = null) }
        viewModelScope.launch {
            runCatching { block() }
                .onSuccess {
                    _state.update {
                        it.copy(
                            items = it.items.filterNot { row -> row.id == item.id && row.type == item.type },
                            busyId = null,
                            actionMessage = successMessage,
                        )
                    }
                }
                .onFailure { error ->
                    _state.update {
                        it.copy(busyId = null, actionError = error.message())
                    }
                }
        }
    }

    /** One bounded batch per call; loop until the server says nothing is left. */
    fun emptyAll() {
        if (_state.value.emptying) return
        _state.update { it.copy(emptying = true, actionError = null, actionMessage = null) }
        viewModelScope.launch {
            var passes = 0
            var purged = 0
            var failure: String? = null
            while (passes < 20) {
                val result = runCatching { library.emptyTrash() }
                    .onFailure { failure = it.message() }
                    .getOrNull() ?: break
                purged += result.purged
                passes++
                if (result.remaining <= 0) break
            }
            if (failure != null) {
                _state.update { it.copy(emptying = false, actionError = failure) }
            } else {
                _state.update {
                    it.copy(
                        emptying = false,
                        actionMessage = if (purged > 0) "已永久删除 $purged 项。" else "回收站已经是空的。",
                    )
                }
                refresh()
            }
        }
    }

    fun clearFeedback() {
        _state.update { it.copy(actionError = null, actionMessage = null) }
    }

    private fun Throwable.message(): String =
        if (this is ApiException) message.orEmpty() else "操作失败，请稍后重试。"
}
