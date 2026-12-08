package top.luckysuxin.daytale.feature.featured

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import top.luckysuxin.daytale.core.backup.AutoBackupEngine
import top.luckysuxin.daytale.core.library.MomentStore
import top.luckysuxin.daytale.core.support.Format
import top.luckysuxin.daytale.design.BackupSwitchRow
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.FilledButton
import top.luckysuxin.daytale.design.StatCard

/**
 * The backup sheet: what the badge means, how far along it is, and the two
 * switches that decide whether it may happen at all (`BackupSheetView.swift`).
 * Everything here is a fact from the store, never a cached "last status".
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BackupSheet(
    summary: MomentStore.BackupSummary,
    status: AutoBackupEngine.Status,
    lastError: String?,
    autoEnabled: Boolean,
    wifiOnly: Boolean,
    lastBackupAt: Long,
    onToggleAuto: (Boolean) -> Unit,
    onToggleWifi: (Boolean) -> Unit,
    onBackupNow: () -> Unit,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = DayTaleColors.Paper,
        contentColor = DayTaleColors.Ink,
        dragHandle = { androidx.compose.material3.BottomSheetDefaults.DragHandle(color = DayTaleColors.Muted) },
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
                    "备份",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                )
                TextButton(onClick = onDismiss) {
                    Text("关闭", color = DayTaleColors.Muted)
                }
            }

            Text(
                text = statusSentence(summary, status, lastError, autoEnabled),
                style = MaterialTheme.typography.bodyMedium,
                color = DayTaleColors.Ink,
            )

            if (summary.totalMoments > 0) {
                val ratio = summary.backedUpMoments.toFloat() / summary.totalMoments
                LinearProgressIndicator(
                    progress = { ratio.coerceIn(0f, 1f) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(DayTaleShapes.control),
                    color = DayTaleColors.Accent,
                    trackColor = DayTaleColors.Raised,
                )
                Text(
                    "已备份 ${summary.backedUpMoments} / ${summary.totalMoments} 个瞬间" +
                        if (summary.pendingPhotos > 0) " · 待传 ${summary.pendingPhotos} 张照片" else "",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatCard(
                    label = "已在云端",
                    value = "${summary.backedUpMoments}",
                    note = "个瞬间",
                    modifier = Modifier.weight(1f),
                )
                StatCard(
                    label = "待备份",
                    value = "${summary.pendingMoments}",
                    note = "个瞬间",
                    modifier = Modifier.weight(1f),
                )
                StatCard(
                    label = "待传照片",
                    value = "${summary.pendingPhotos}",
                    note = "张",
                    modifier = Modifier.weight(1f),
                )
            }

            Text(
                if (lastBackupAt > 0) "上次备份 ${Format.relative(lastBackupAt)}" else "还没有完成过一次备份",
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )

            if (!autoEnabled) {
                Text(
                    "自动备份已关闭，只有你点「立即备份」时才会上传。",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(DayTaleShapes.card)
                    .background(DayTaleColors.Raised),
            ) {
                BackupSwitchRow(
                    title = "自动备份",
                    subtitle = "新瞬间在后台自动上传，默认开启",
                    checked = autoEnabled,
                    onChange = onToggleAuto,
                )
                BoxDivider()
                BackupSwitchRow(
                    title = "仅 Wi-Fi 上传",
                    subtitle = "关闭后会使用移动数据，可能产生流量费用",
                    checked = wifiOnly,
                    onChange = onToggleWifi,
                )
            }

            FilledButton(
                text = if (summary.pendingPhotos > 0) "立即备份" else "没有待备份的照片",
                onClick = onBackupNow,
                enabled = summary.pendingPhotos > 0,
            )

            Text(
                "照片以加密连接上传到云端，腾出本机空间后仍然可看。关闭自动备份不会删除已经上传的照片。",
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )
            Spacer(Modifier.height(2.dp))
        }
    }
}

@Composable
private fun BoxDivider() {
    androidx.compose.foundation.layout.Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 16.dp)
            .height(1.dp)
            .background(DayTaleColors.Line),
    )
}

private fun statusSentence(
    summary: MomentStore.BackupSummary,
    status: AutoBackupEngine.Status,
    lastError: String?,
    autoEnabled: Boolean,
): String = when {
    summary.totalMoments == 0 -> "还没有需要备份的瞬间。"
    !autoEnabled && summary.pendingPhotos == 0 -> "全部 ${summary.totalMoments} 个瞬间已在云端。"
    status is AutoBackupEngine.Status.Running -> "正在备份…"
    lastError != null && summary.pendingMoments > 0 -> lastError
    status is AutoBackupEngine.Status.Waiting ->
        if (summary.pendingMoments == 0) "全部 ${summary.totalMoments} 个瞬间已在云端。" else status.reason
    summary.pendingMoments == 0 -> "全部 ${summary.totalMoments} 个瞬间已在云端。"
    else -> "还有 ${summary.pendingMoments} 个瞬间等待备份。"
}
