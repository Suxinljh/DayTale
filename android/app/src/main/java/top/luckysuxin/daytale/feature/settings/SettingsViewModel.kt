package top.luckysuxin.daytale.feature.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.core.library.LibraryService
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.core.model.SettingsPayload
import top.luckysuxin.daytale.core.networking.ApiException
import top.luckysuxin.daytale.core.support.OfflineCache
import top.luckysuxin.daytale.core.support.PhotoLayoutPreference

/**
 * Account-level preferences and the cloud storage figures (`SettingsView.swift`).
 * The payload is cached so the page can still show quota offline; every number
 * on it is the server's, never a client estimate.
 */
class SettingsViewModel(
    private val library: LibraryService,
    private val offline: OfflineCache,
    private val photoLayout: PhotoLayoutPreference,
) : ViewModel() {

    data class State(
        val settings: SettingsPayload? = null,
        val albums: List<AlbumSummary> = emptyList(),
        val loading: Boolean = true,
        val saving: Boolean = false,
        val error: String? = null,
    )

    private val _state = MutableStateFlow(State())
    val state: StateFlow<State> = _state.asStateFlow()

    init {
        restore()
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            var failure: Throwable? = null
            runCatching { library.settings() }
                .onSuccess { payload ->
                    offline.save(CACHE_KEY, payload, SettingsPayload.serializer())
                    _state.update { it.copy(settings = payload, error = null, loading = false) }
                }
                .onFailure { failure = it }

            runCatching { library.albums() }
                .onSuccess { page -> _state.update { it.copy(albums = page.items) } }
                .onFailure { if (failure == null) failure = it }

            if (failure != null) {
                _state.update {
                    it.copy(
                        loading = false,
                        // A cached payload and a failed refresh is not an error
                        // page; an empty page with no cache is.
                        error = if (it.settings == null) failure?.message() else null,
                    )
                }
            }
        }
    }

    /** `null` clears the preference, which the server stores as 「最新」. */
    fun chooseFeaturedAlbum(albumId: String?) {
        if (_state.value.saving) return
        _state.update { it.copy(saving = true) }
        viewModelScope.launch {
            runCatching { library.updateSettings(featuredAlbumId = albumId) }
                .onSuccess { payload ->
                    offline.save(CACHE_KEY, payload, SettingsPayload.serializer())
                    // The moment pages read this instead of calling again.
                    photoLayout.remember(
                        if (payload.photoLayout == "timeline") {
                            top.luckysuxin.daytale.design.PhotoLayout.FILM
                        } else {
                            top.luckysuxin.daytale.design.PhotoLayout.GRID
                        },
                    )
                    _state.update { it.copy(settings = payload, saving = false, error = null) }
                }
                .onFailure { error ->
                    _state.update { it.copy(saving = false, error = error.message()) }
                }
        }
    }

    fun setPhotoLayout(layout: String) {
        if (_state.value.saving) return
        _state.update { it.copy(saving = true) }
        viewModelScope.launch {
            runCatching { library.updateSettings(photoLayout = layout) }
                .onSuccess { payload ->
                    offline.save(CACHE_KEY, payload, SettingsPayload.serializer())
                    // The moment pages read this instead of calling again.
                    photoLayout.remember(
                        if (payload.photoLayout == "timeline") {
                            top.luckysuxin.daytale.design.PhotoLayout.FILM
                        } else {
                            top.luckysuxin.daytale.design.PhotoLayout.GRID
                        },
                    )
                    _state.update { it.copy(settings = payload, saving = false, error = null) }
                }
                .onFailure { error ->
                    _state.update { it.copy(saving = false, error = error.message()) }
                }
        }
    }

    fun clearError() {
        _state.update { it.copy(error = null) }
    }

    private fun restore() {
        val snapshot = offline.load(CACHE_KEY, SettingsPayload.serializer()) ?: return
        _state.update { it.copy(settings = snapshot.value, loading = false) }
    }

    private fun Throwable.message(): String =
        if (this is ApiException) message.orEmpty() else "保存失败，请稍后重试。"

    private companion object {
        const val CACHE_KEY = "settings"
    }
}
