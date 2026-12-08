package top.luckysuxin.daytale.feature.moment

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.core.db.MomentRecord
import top.luckysuxin.daytale.core.db.PhotoRef
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.LocalPhoto
import top.luckysuxin.daytale.feature.common.appContainer

/**
 * A moment that lives on this phone: three-column film, tap to view, remove a
 * photo or the whole moment. Removing a photo only drops the reference; the
 * original in the system gallery is never touched (`PRD §4.3-3`).
 */
@Composable
fun LocalMomentScreen(
    localId: String,
    onBack: () -> Unit,
    onDeleted: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val container = appContainer()
    val scope = rememberCoroutineScope()
    val refs by container.moments.refs(localId).collectAsStateWithLifecycle(emptyList())
    val record by produceState<MomentRecord?>(null, localId) {
        value = container.moments.moment(localId)
    }
    var viewing by remember { mutableStateOf<Int?>(null) }
    var confirmingDelete by remember { mutableStateOf(false) }

    Column(modifier = modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = DayTaleDimens.screenPadding)
                .padding(top = 10.dp, bottom = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            GlassDisc(onClick = onBack) { Text("‹", fontSize = 24.sp, color = DayTaleColors.Ink) }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = record?.eventDate ?: "—",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
                Text(
                    text = record?.title.orEmpty(),
                    style = MaterialTheme.typography.headlineMedium,
                    color = DayTaleColors.Ink,
                )
                Text(
                    text = "${refs.size} 张照片 · 未备份",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }
            GlassDisc(onClick = { confirmingDelete = true }) {
                Text("⋯", fontSize = 18.sp, color = DayTaleColors.Ink)
            }
        }

        record?.details?.takeIf { it.isNotBlank() }?.let { details ->
            Text(
                text = details,
                modifier = Modifier.padding(horizontal = DayTaleDimens.screenPadding),
                style = MaterialTheme.typography.bodyMedium,
                color = DayTaleColors.Muted,
            )
        }

        if (refs.isEmpty()) {
            EmptyState(
                title = "这个瞬间还没有照片",
                message = "在时间线里为它添加照片。",
            )
        } else {
            LazyVerticalGrid(
                columns = GridCells.Fixed(3),
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    start = 3.dp,
                    end = 3.dp,
                    top = 12.dp,
                    bottom = 24.dp,
                ),
                horizontalArrangement = Arrangement.spacedBy(3.dp),
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                itemsIndexed(refs, key = { _, ref -> ref.refId }) { index, ref ->
                    LocalPhoto(
                        uri = ref.mediaUri,
                        localFile = ref.localFile,
                        width = 120.dp,
                        modifier = Modifier
                            .aspectRatio(1f)
                            .clip(RoundedCornerShape(3.dp))
                            .clickable { viewing = index },
                        contentScale = ContentScale.Crop,
                    )
                }
            }
        }
    }

    viewing?.let { start ->
        PhotoPager(
            count = refs.size,
            startIndex = start,
            onClose = { viewing = null },
            trailing = {
                TextButton(onClick = {
                    val ref = refs.getOrNull(start) ?: return@TextButton
                    scope.launch {
                        container.moments.removeRef(ref)
                        viewing = null
                    }
                }) {
                    Text("移除", color = DayTaleColors.Danger)
                }
            },
        ) { index ->
            val ref: PhotoRef = refs.getOrNull(index) ?: return@PhotoPager
            LocalPhoto(
                uri = ref.mediaUri,
                localFile = ref.localFile,
                width = 1080.dp,
                modifier = Modifier.fillMaxSize(),
                contentScale = ContentScale.Fit,
                background = DayTaleColors.Paper,
            )
        }
    }

    if (confirmingDelete) {
        AlertDialog(
            onDismissRequest = { confirmingDelete = false },
            containerColor = DayTaleColors.Raised,
            title = {
                Text("删除这个瞬间？", style = MaterialTheme.typography.titleLarge, color = DayTaleColors.Ink)
            },
            text = {
                Text(
                    "只删除 DayTale 里的记录与引用，系统相册里的照片不会动。已备份的内容需要到网页端删除。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmingDelete = false
                    scope.launch {
                        container.moments.delete(localId)
                        onDeleted()
                    }
                }) { Text("删除", color = DayTaleColors.Danger) }
            },
            dismissButton = {
                TextButton(onClick = { confirmingDelete = false }) {
                    Text("取消", color = DayTaleColors.Muted)
                }
            },
        )
    }
}
