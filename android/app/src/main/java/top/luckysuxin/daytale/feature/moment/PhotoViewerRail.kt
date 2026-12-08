package top.luckysuxin.daytale.feature.moment

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.GlassDisc

/**
 * The four viewer actions, shared by cloud and local photos
 * (`PhotoViewerView.swift`). Same size, same scrim, same order on both pages:
 * share, save, info, delete. Delete is last because it is the only one that
 * cannot be undone; the confirmation sits in front of it.
 */
@Composable
fun PhotoViewerRail(
    message: String?,
    enabled: Boolean,
    onShare: () -> Unit,
    onSave: () -> Unit,
    onInfo: () -> Unit,
    onDelete: () -> Unit,
    deleteLabel: String = "删除",
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        message?.let {
            Text(
                text = it,
                modifier = Modifier
                    .clip(RoundedCornerShape(20.dp))
                    .background(Color.Black.copy(alpha = 0.6f))
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Ink,
                textAlign = TextAlign.Center,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
            ViewerAction("分享", Icons.Filled.Share, enabled, onShare)
            ViewerAction("保存", Icons.Filled.KeyboardArrowDown, enabled, onSave)
            ViewerAction("信息", Icons.Filled.Info, enabled, onInfo)
            ViewerAction(deleteLabel, Icons.Filled.Delete, enabled, onDelete, danger = true)
        }
    }
}

@Composable
private fun ViewerAction(
    label: String,
    icon: ImageVector,
    enabled: Boolean,
    onClick: () -> Unit,
    danger: Boolean = false,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        GlassDisc(
            size = 46.dp,
            onClick = if (enabled) onClick else null,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = label,
                modifier = Modifier.size(19.dp),
                tint = when {
                    !enabled -> DayTaleColors.Muted
                    danger -> DayTaleColors.Danger
                    else -> DayTaleColors.Ink
                },
            )
        }
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
            color = DayTaleColors.Muted,
        )
    }
}
