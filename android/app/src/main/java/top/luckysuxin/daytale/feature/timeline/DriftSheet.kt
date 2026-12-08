package top.luckysuxin.daytale.feature.timeline

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import top.luckysuxin.daytale.core.library.TimelineEntry
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.DayTaleShapes

/**
 * What to do about moments deleted on another device (`DriftSheet.swift`).
 *
 * Two honest choices and no default: remove the phone's copy, or keep it here.
 * Deleting without asking would destroy photos the user never asked to lose.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DriftSheet(
    entries: List<TimelineEntry.Local>,
    onKeep: (String) -> Unit,
    onRemove: (String) -> Unit,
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
                .navigationBarsPadding()
                .padding(bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = DayTaleDimens.screenPadding),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "已在云端删除",
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.titleLarge,
                    color = DayTaleColors.Ink,
                )
                TextButton(onClick = onDismiss) {
                    Text("完成", color = DayTaleColors.Accent)
                }
            }
            Text(
                text = "这些瞬间在网页或其他设备上被删除了。照片文件仍在这台手机上，云端已经没有副本。",
                modifier = Modifier.padding(horizontal = DayTaleDimens.screenPadding),
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Muted,
            )

            if (entries.isEmpty()) {
                Text(
                    text = "没有需要处理的瞬间，云端和本机已经一致。",
                    modifier = Modifier.padding(
                        horizontal = DayTaleDimens.screenPadding,
                        vertical = 16.dp,
                    ),
                    style = MaterialTheme.typography.bodyMedium,
                    color = DayTaleColors.Muted,
                )
            } else {
                LazyColumn(
                    contentPadding = PaddingValues(horizontal = DayTaleDimens.screenPadding),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(entries, key = { it.record.localId }) { entry ->
                        DriftRow(
                            entry = entry,
                            onKeep = { onKeep(entry.record.localId) },
                            onRemove = { onRemove(entry.record.localId) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun DriftRow(
    entry: TimelineEntry.Local,
    onKeep: () -> Unit,
    onRemove: () -> Unit,
) {
    val record = entry.record
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(DayTaleShapes.card)
            .background(DayTaleColors.Raised)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                text = record.title.ifBlank { "未命名瞬间" },
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium,
                color = DayTaleColors.Ink,
            )
            Text(
                text = "${record.eventDate} · ${entry.photoCount} 张照片",
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            DriftChoice(text = "保留在这里", color = DayTaleColors.Ink, onClick = onKeep)
            DriftChoice(text = "移除本机副本", color = DayTaleColors.Danger, onClick = onRemove)
        }
    }
}

@Composable
private fun DriftChoice(text: String, color: Color, onClick: () -> Unit) {
    Text(
        text = text,
        modifier = Modifier
            .clip(CircleShape)
            .background(DayTaleColors.Paper)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 6.dp),
        style = MaterialTheme.typography.labelSmall,
        color = color,
    )
}
