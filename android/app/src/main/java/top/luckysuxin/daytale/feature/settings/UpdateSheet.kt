package top.luckysuxin.daytale.feature.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import top.luckysuxin.daytale.BuildConfig
import top.luckysuxin.daytale.core.support.Format
import top.luckysuxin.daytale.core.update.ApkDownloader
import top.luckysuxin.daytale.core.update.ApkInstaller
import top.luckysuxin.daytale.core.update.AppRelease
import top.luckysuxin.daytale.core.update.UpdateCenter
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.FilledButton
import top.luckysuxin.daytale.design.MessageLine
import top.luckysuxin.daytale.feature.common.appContainer
import top.luckysuxin.daytale.feature.common.containerViewModel

/**
 * Check → download → hand off to the system installer.
 *
 * Every state here is derived from what actually happened: an error only exists
 * after a failed call, 已是最新 only after the server said so. Download progress
 * comes from the byte counter, never from a timer.
 */
class UpdateViewModel(
    private val center: UpdateCenter,
    private val downloads: ApkDownloader,
) : ViewModel() {

    data class State(
        val checking: Boolean = false,
        val release: AppRelease? = null,
        val downloaded: Boolean = false,
        val progress: Float? = null,
        val received: Long = 0L,
        val error: String? = null,
    )

    private val _state = MutableStateFlow(State())
    val state: StateFlow<State> = _state.asStateFlow()

    private var downloading = false

    fun check() {
        if (_state.value.checking) return
        _state.update { it.copy(checking = true, error = null) }
        viewModelScope.launch {
            runCatching { center.refresh() }
                .onSuccess { release ->
                    val cached = withContext(Dispatchers.IO) {
                        release?.let { downloads.cached(it) != null } ?: false
                    }
                    _state.update {
                        it.copy(checking = false, release = release, downloaded = cached)
                    }
                }
                .onFailure { error ->
                    _state.update { it.copy(checking = false, error = error.message()) }
                }
        }
    }

    fun download() {
        val release = _state.value.release ?: return
        if (downloading) return
        downloading = true
        _state.update { it.copy(progress = 0f, received = 0L, error = null) }
        viewModelScope.launch {
            runCatching {
                downloads.download(release) { done, total ->
                    val ratio = if (total > 0) done.toFloat() / total else null
                    _state.update { it.copy(progress = ratio?.coerceIn(0f, 1f), received = done) }
                }
            }
                .onSuccess {
                    _state.update { it.copy(progress = null, downloaded = true) }
                }
                .onFailure { error ->
                    _state.update { it.copy(progress = null, error = error.message()) }
                }
            downloading = false
        }
    }

    fun apk(release: AppRelease): File = downloads.apk(release.versionCode)

    private fun Throwable.message(): String =
        message?.takeIf { it.isNotBlank() } ?: "检查更新失败，请稍后重试。"
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun UpdateSheet(onDismiss: () -> Unit) {
    val context = LocalContext.current
    val container = appContainer()
    val vm = containerViewModel<UpdateViewModel> {
        UpdateViewModel(it.updateCenter, it.updateDownloads)
    }
    val state by vm.state.collectAsStateWithLifecycle()

    // The grant lives in system Settings, so the answer can change while this
    // sheet is already composed — re-read it every time we come back.
    var canInstall by remember { mutableStateOf(ApkInstaller.canInstall(context)) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        canInstall = ApkInstaller.canInstall(context)
    }

    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    LaunchedEffect(Unit) { vm.check() }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = DayTaleColors.Paper,
        contentColor = DayTaleColors.Ink,
        dragHandle = { BottomSheetDefaults.DragHandle(color = DayTaleColors.Muted) },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "应用更新",
                    style = MaterialTheme.typography.headlineSmall,
                    modifier = Modifier.weight(1f),
                )
                TextButton(onClick = onDismiss) {
                    Text("关闭", color = DayTaleColors.Muted)
                }
            }

            Text(
                text = "当前版本 ${BuildConfig.VERSION_NAME}（${BuildConfig.VERSION_CODE}）",
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Muted,
            )

            val release = state.release
            when {
                state.checking -> Text(
                    "正在检查…",
                    style = MaterialTheme.typography.bodyMedium,
                    color = DayTaleColors.Muted,
                )

                release == null && state.error == null -> Text(
                    "已是最新版本。",
                    style = MaterialTheme.typography.bodyMedium,
                    color = DayTaleColors.Ink,
                )

                release != null -> {
                    Text(
                        text = buildString {
                            append("${release.versionName}（${release.versionCode}）")
                            if (release.isBeta) append(" · 测试版")
                            append(" · ${Format.bytes(release.size)}")
                        },
                        style = MaterialTheme.typography.titleMedium,
                        color = DayTaleColors.Ink,
                    )
                    release.notes?.takeIf { it.isNotBlank() }?.let { notes ->
                        Text(
                            text = notes,
                            style = MaterialTheme.typography.bodySmall,
                            color = DayTaleColors.Muted,
                        )
                    }

                    val progress = state.progress
                    if (progress != null) {
                        LinearProgressIndicator(
                            progress = { progress },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(DayTaleShapes.control),
                            color = DayTaleColors.Accent,
                            trackColor = DayTaleColors.Raised,
                        )
                        Text(
                            "${(progress * 100).toInt()}% · ${Format.bytes(state.received)} / ${Format.bytes(release.size)}",
                            style = MaterialTheme.typography.labelSmall,
                            color = DayTaleColors.Muted,
                        )
                    }
                }
            }

            when {
                // A download in flight owns the button until it settles.
                state.progress != null -> FilledButton(
                    text = "下载中…",
                    onClick = {},
                    busy = true,
                )

                release == null && state.error != null -> FilledButton(
                    text = "重试",
                    onClick = { vm.check() },
                )

                release == null -> FilledButton(
                    text = "已是最新版本",
                    onClick = {},
                    enabled = false,
                )

                state.downloaded && !canInstall -> FilledButton(
                    text = "去开启安装权限",
                    onClick = { ApkInstaller.openInstallPermission(context) },
                )

                state.downloaded -> FilledButton(
                    text = "安装更新",
                    onClick = { ApkInstaller.install(context, vm.apk(release)) },
                )

                else -> FilledButton(
                    text = "下载并安装",
                    onClick = { vm.download() },
                )
            }

            if (state.downloaded && !canInstall) {
                Text(
                    "系统需要你允许 DayTale 安装应用，开启后回到这里点「安装更新」。",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }

            state.error?.let { MessageLine(text = it, isError = true) }
        }
    }
}
