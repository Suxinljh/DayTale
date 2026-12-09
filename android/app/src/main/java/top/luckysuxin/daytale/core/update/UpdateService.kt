package top.luckysuxin.daytale.core.update

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import top.luckysuxin.daytale.BuildConfig
import top.luckysuxin.daytale.core.networking.ApiClient

/** `GET /app/latest`; nullable because the server answers `{ data: null }` when nothing is published. */
class UpdateService(private val client: ApiClient) {
    suspend fun latest(): AppRelease? = client.get<AppRelease?>("/app/latest")
}

/**
 * The one place that knows whether a newer build exists.
 *
 * The settings row and the update sheet read the same [latest] flow, so a silent
 * check at launch (one request per process) also lights up the row without the
 * page having to ask again. Only a build strictly newer than this APK is kept —
 * a server pinned to an older version must never offer a downgrade.
 */
class UpdateCenter(private val service: UpdateService) {

    private val mutex = Mutex()

    private val _latest = MutableStateFlow<AppRelease?>(null)
    val latest: StateFlow<AppRelease?> = _latest.asStateFlow()

    /** Throws whatever the request threw; callers decide whether to show it. */
    suspend fun refresh(): AppRelease? = mutex.withLock {
        val release = service.latest()?.takeIf { it.versionCode > BuildConfig.VERSION_CODE }
        _latest.value = release
        release
    }
}
