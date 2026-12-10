package top.luckysuxin.daytale.core.update

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import top.luckysuxin.daytale.BuildConfig
import top.luckysuxin.daytale.core.networking.ApiClient

/**
 * `GET /app/latest`; nullable because the server answers `{ data: null }` when
 * nothing is published on that channel.
 */
class UpdateService(private val client: ApiClient) {
    suspend fun latest(channel: String = STABLE_CHANNEL): AppRelease? =
        client.get<AppRelease?>("/app/latest?channel=$channel")
}

const val STABLE_CHANNEL = "stable"
const val BETA_CHANNEL = "beta"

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

    /**
     * Asks both channels and keeps the newest build this APK may take.
     *
     * Beta is included only while this install is already ahead of stable: a
     * side-loaded beta would otherwise be a build that can never be updated —
     * the stable feed stays pinned to the last stable version code, so every
     * beta release is invisible to it. The reverse can't happen: a stable
     * install never sees a beta, because stable is still the newest thing it
     * was promised.
     *
     * Throws whatever the stable request threw; a beta that fails to answer is
     * simply not part of the comparison, so a bad channel can't break the check.
     */
    suspend fun refresh(): AppRelease? = mutex.withLock {
        val stable = service.latest(STABLE_CHANNEL)
        val beta = runCatching { service.latest(BETA_CHANNEL) }.getOrNull()
        val onBetaLane = stable == null || BuildConfig.VERSION_CODE > stable.versionCode

        // Stable first, so a build published to both channels is not badged beta.
        val release = listOfNotNull(
            stable?.let { it to false },
            beta.takeIf { onBetaLane }?.let { it to true },
        )
            .filter { (candidate, _) -> candidate.versionCode > BuildConfig.VERSION_CODE }
            .maxByOrNull { (candidate, _) -> candidate.versionCode }
            ?.let { (candidate, fromBeta) -> if (fromBeta) candidate.copy(isBeta = true) else candidate }
        _latest.value = release
        release
    }
}
