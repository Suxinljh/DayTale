package top.luckysuxin.daytale.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import top.luckysuxin.daytale.core.backup.AutoBackupEngine
import top.luckysuxin.daytale.core.library.MomentStore
import top.luckysuxin.daytale.core.support.Format
import top.luckysuxin.daytale.design.cardSurface
import top.luckysuxin.daytale.design.BackupSwitchRow
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.FilledButton
import top.luckysuxin.daytale.design.SectionHeader
import top.luckysuxin.daytale.design.StatCard
import top.luckysuxin.daytale.feature.common.appContainer

/**
 * The backup page behind the settings row and the badge sheet
 * (`BackupSettingsView.swift`): the same facts, with room for the explanation
 * the sheet cannot hold.
 */
@Composable
fun BackupSettingsScreen(onBack: () -> Unit, modifier: Modifier = Modifier) {
    val container = appContainer()
    val scope = rememberCoroutineScope()
    val summary by container.moments.backupSummary
        .collectAsStateWithLifecycle(initialValue = MomentStore.BackupSummary(0, 0, 0))
    val status by container.autoBackup.status.collectAsStateWithLifecycle()
    val lastError by container.autoBackup.lastError.collectAsStateWithLifecycle()
    val autoEnabled by container.backupSettings.autoBackupEnabled
        .collectAsStateWithLifecycle(initialValue = true)
    val wifiOnly by container.backupSettings.wifiOnly
        .collectAsStateWithLifecycle(initialValue = true)
    val lastBackupAt by container.backupSettings.lastBackupAt
        .collectAsStateWithLifecycle(initialValue = 0L)
    var localBytes by remember { mutableLongStateOf(0L) }

    LaunchedEffect(Unit) {
        localBytes = withContext(Dispatchers.IO) { container.localCopyBytes() }
        container.autoBackup.pump()
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(DayTaleColors.Paper),
    ) {
        SettingsTopBar(title = "备份", onBack = onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 40.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = statusSentence(summary, status, lastError, autoEnabled),
                style = MaterialTheme.typography.bodyLarge,
                color = DayTaleColors.Ink,
            )
            Text(
                if (lastBackupAt > 0) {
                    "上次完成备份 ${Format.relative(lastBackupAt)}"
                } else {
                    "这台手机还没有完成过一次备份。"
                },
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )

            if (summary.totalMoments > 0) {
                LinearProgressIndicator(
                    progress = {
                        (summary.backedUpMoments.toFloat() / summary.totalMoments)
                            .coerceIn(0f, 1f)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(DayTaleShapes.control),
                    color = DayTaleColors.Accent,
                    trackColor = DayTaleColors.Raised,
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatCard(
                    edge = false,
                    label = "已在云端",
                    value = "${summary.backedUpMoments}",
                    note = "个瞬间",
                    modifier = Modifier.weight(1f),
                )
                StatCard(
                    edge = false,
                    label = "待备份",
                    value = "${summary.pendingMoments}",
                    note = "个瞬间",
                    modifier = Modifier.weight(1f),
                )
                StatCard(
                    edge = false,
                    label = "待传照片",
                    value = "${summary.pendingPhotos}",
                    note = "张",
                    modifier = Modifier.weight(1f),
                )
            }

            SectionHeader(title = "上传规则", modifier = Modifier.padding(top = 8.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .cardSurface(edge = false),
            ) {
                BackupSwitchRow(
                    title = "自动备份",
                    subtitle = "新瞬间在后台自动上传，默认开启",
                    checked = autoEnabled,
                    onChange = { enabled ->
                        scope.launch {
                            container.backupSettings.setAutoBackupEnabled(enabled)
                            if (enabled) container.autoBackup.pump()
                        }
                    },
                )
                androidx.compose.foundation.layout.Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 16.dp)
                        .height(1.dp)
                        .background(DayTaleColors.Line),
                )
                BackupSwitchRow(
                    title = "仅 Wi-Fi 上传",
                    subtitle = "关闭后会使用移动数据，可能产生流量费用",
                    checked = wifiOnly,
                    onChange = { value ->
                        scope.launch {
                            container.backupSettings.setWifiOnly(value)
                            container.autoBackup.pump()
                        }
                    },
                )
            }

            if (!autoEnabled) {
                Text(
                    "自动备份已关闭：只有点「立即备份」时才会上传，下拉刷新不会触发。",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }
            if (status is AutoBackupEngine.Status.Waiting && summary.pendingMoments > 0) {
                Text(
                    "当前状态：${(status as AutoBackupEngine.Status.Waiting).reason}",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }

            FilledButton(
                text = if (summary.pendingPhotos > 0) "立即备份" else "没有待备份的照片",
                onClick = { container.autoBackup.pump(manual = true) },
                enabled = summary.pendingPhotos > 0,
            )

            Text(
                "本机副本 ${Format.bytes(localBytes)} · 包含下载到本机的照片和上传暂存文件",
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )
            Text(
                "备份会把原图与缩略图上传到云端。关闭自动备份或退出登录都不会删除已经上传的照片。",
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )
            Spacer(Modifier.height(8.dp))
        }
    }
}

internal fun statusSentence(
    summary: MomentStore.BackupSummary,
    status: AutoBackupEngine.Status,
    lastError: String?,
    autoEnabled: Boolean,
): String = when {
    summary.totalMoments == 0 -> "还没有需要备份的瞬间。"
    !autoEnabled && summary.pendingPhotos == 0 -> "全部 ${summary.totalMoments} 个瞬间已在云端。"
    status is AutoBackupEngine.Status.Running -> "正在备份…"
    lastError != null && summary.pendingMoments > 0 -> lastError
    summary.pendingMoments == 0 -> "全部 ${summary.totalMoments} 个瞬间已在云端。"
    else -> "还有 ${summary.pendingMoments} 个瞬间等待备份。"
}
