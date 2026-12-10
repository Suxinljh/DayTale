package top.luckysuxin.daytale.core.backup

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import top.luckysuxin.daytale.core.db.MomentDao

/**
 * The pump (`Technical-Spec §9.4`): one backup at a time, oldest moment first,
 * gated by the switch and the Wi-Fi preference. It is a foreground pump only —
 * WorkManager arrives with the P1 background pass.
 */
class AutoBackupEngine(
    context: Context,
    private val scope: CoroutineScope,
    private val dao: MomentDao,
    private val settings: BackupSettings,
    private val coordinator: BackupCoordinator,
) {

    sealed interface Status {
        data object Idle : Status
        data class Waiting(val reason: String) : Status
        data class Running(val localId: String, val done: Int, val total: Int) : Status
    }

    private val _status = MutableStateFlow<Status>(Status.Idle)
    val status: StateFlow<Status> = _status.asStateFlow()

    private val _lastError = MutableStateFlow<String?>(null)
    val lastError: StateFlow<String?> = _lastError.asStateFlow()

    private val mutex = Mutex()
    private var listening = false
    private val connectivity = context.getSystemService(ConnectivityManager::class.java)
    private val retryAfter = mutableMapOf<String, Long>()

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            pump()
        }
    }

    /**
     * Idempotent: the root composable re-binds the account whenever the session
     * phase changes, and a second callback registration would double every pump.
     */
    @Synchronized
    fun start() {
        if (listening) return
        listening = true
        runCatching { connectivity?.registerDefaultNetworkCallback(networkCallback) }
        pump()
    }

    @Synchronized
    fun stop() {
        if (!listening) return
        listening = false
        runCatching { connectivity?.unregisterNetworkCallback(networkCallback) }
    }

    /**
     * `manual` bypasses the 300 s per-moment backoff but never the Wi-Fi gate:
     * the user pressing "立即备份" on mobile data should still see why nothing
     * started.
     *
     * The queue is drained in one coroutine rather than by re-entering [pump]:
     * a moment that leaves nothing behind would otherwise be picked up again the
     * instant the mutex was released, and the status flip-flopped between
     * 正在备份 and idle fast enough to read as a broken progress bar.
     */
    fun pump(manual: Boolean = false) {
        scope.launch {
            if (!mutex.tryLock()) return@launch
            var firstPass = manual
            try {
                while (true) {
                    val enabled = settings.autoBackupEnabled.first()
                    if (!enabled && !firstPass) {
                        _status.value = Status.Waiting("自动备份已关闭")
                        return@launch
                    }
                    val wifiOnly = settings.wifiOnly.first()
                    if (!networkReady(wifiOnly)) {
                        _status.value = Status.Waiting(
                            if (wifiOnly) "等待 Wi-Fi" else "等待网络",
                        )
                        return@launch
                    }

                    val moments = dao.momentsWithPendingRefs()
                    if (moments.isEmpty()) {
                        _status.value = Status.Idle
                        return@launch
                    }

                    val now = System.currentTimeMillis()
                    val next = moments.firstOrNull { record ->
                        firstPass || (retryAfter[record.localId] ?: 0L) <= now
                    }
                    if (next == null) {
                        _status.value = Status.Waiting("稍后重试")
                        return@launch
                    }
                    firstPass = false

                    _status.value = Status.Running(next.localId, 0, 0)
                    val failed = coordinator.backup(next.localId)

                    // A moment is done only when it has stopped being pending *and*
                    // the run reported no failures. Anything else gets the backoff,
                    // even a run that failed before touching a single photo.
                    val stillPending = dao.momentsWithPendingRefs()
                        .any { it.localId == next.localId }
                    if (failed > 0 || stillPending) {
                        retryAfter[next.localId] = System.currentTimeMillis() + BACKOFF_MILLIS
                        _lastError.value = coordinator.lastError.value
                            ?: if (failed > 0) {
                                "有 $failed 张照片上传失败"
                            } else {
                                "这个瞬间还没备份成功，稍后重试"
                            }
                    } else {
                        retryAfter.remove(next.localId)
                        settings.recordBackupSuccess()
                        _lastError.value = null
                    }
                    _status.value = Status.Idle

                    // One breath between moments, so the next attempt is never a
                    // continuation of the previous one on a single frame.
                    delay(400)
                }
            } finally {
                mutex.unlock()
            }
        }
    }

    private fun networkReady(wifiOnly: Boolean): Boolean {
        val manager = connectivity ?: return true
        // With the Wi-Fi gate on we must see an unmetered network; with it off an
        // unknown transport is not a reason to refuse — the upload will tell.
        val network = manager.activeNetwork ?: return !wifiOnly
        val capabilities = manager.getNetworkCapabilities(network) ?: return !wifiOnly
        if (!capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) {
            return false
        }
        if (capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)) {
            return true
        }
        return !wifiOnly
    }

    private companion object {
        const val BACKOFF_MILLIS = 300_000L
    }
}
