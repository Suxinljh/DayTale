package top.luckysuxin.daytale.feature.moment

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import top.luckysuxin.daytale.core.support.Format
import top.luckysuxin.daytale.design.DayTaleColors

/**
 * The metadata sheet (`PhotoInfoSheet.swift`). `info` is nullable on purpose:
 * the sheet opens the instant the button is tapped, and a sheet whose content is
 * an empty branch renders as a blank page until the bytes land.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PhotoInfoSheet(
    info: PhotoInfo?,
    loading: Boolean,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = DayTaleColors.Paper,
        contentColor = DayTaleColors.Ink,
        dragHandle = {
            androidx.compose.material3.BottomSheetDefaults.DragHandle(color = DayTaleColors.Muted)
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "照片信息",
                    style = MaterialTheme.typography.titleLarge,
                    color = DayTaleColors.Ink,
                    modifier = Modifier.weight(1f),
                )
                TextButton(onClick = onDismiss) {
                    Text("关闭", color = DayTaleColors.Muted)
                }
            }

            if (info != null) {
                InfoRow("文件名", info.filename, monospaced = false)
                InfoRow("格式", info.format)
                InfoRow("大小", if (info.byteSize > 0) Format.bytes(info.byteSize) else "—")
                info.dimensions?.let { InfoRow("尺寸", it) }
                InfoRow("拍摄时间", info.capturedAt ?: "未记录")
                InfoRow("设备", info.device ?: "未记录")
                info.lens?.let { InfoRow("镜头", it) }
                info.location?.let { InfoRow("位置", it, monospaced = false) }
            } else {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    CircularProgressIndicator(
                        color = DayTaleColors.Muted,
                        strokeWidth = 2.dp,
                        modifier = Modifier.width(16.dp).height(16.dp),
                    )
                    Text(
                        "正在读取照片信息…",
                        style = MaterialTheme.typography.labelSmall,
                        color = DayTaleColors.Muted,
                    )
                }
            }

            if (loading && info != null) {
                Text(
                    "正在读取原始照片的信息…",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }
            Spacer(Modifier.height(4.dp))
        }
    }
}

@Composable
private fun InfoRow(label: String, value: String, monospaced: Boolean = true) {
    Row(verticalAlignment = Alignment.Top) {
        Text(
            label,
            modifier = Modifier.width(64.dp),
            style = MaterialTheme.typography.labelSmall,
            color = DayTaleColors.Muted,
        )
        Text(
            value,
            style = MaterialTheme.typography.bodySmall.copy(
                fontFamily = if (monospaced) {
                    FontFamily.Monospace
                } else {
                    MaterialTheme.typography.bodySmall.fontFamily
                },
            ),
            color = DayTaleColors.Ink,
        )
    }
}
