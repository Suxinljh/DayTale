package top.luckysuxin.daytale.feature.cloud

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
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import top.luckysuxin.daytale.core.library.Page
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.core.model.PhotoAsset
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.ErrorState
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.RemotePhoto
import top.luckysuxin.daytale.feature.common.appContainer
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.feature.moment.PhotoPager

/**
 * A moment that lives in the cloud: the grid and the pager plus the two writes
 * the API accepts without touching assets — title/date/description and delete.
 */
@Composable
fun CloudMomentScreen(
    moment: MomentSummary,
    onBack: () -> Unit,
    onChanged: () -> Unit,
    onDeleted: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val container = appContainer()
    val scope = rememberCoroutineScope()
    var detail by remember { mutableStateOf(moment) }
    val result by produceState<Result<Page<PhotoAsset>>?>(null, moment.id) {
        value = runCatching { container.library.momentAssets(moment.id) }
    }
    var viewing by remember { mutableStateOf<Int?>(null) }
    var editing by remember { mutableStateOf(false) }
    var confirmingDelete by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val assets = result?.getOrNull()?.items.orEmpty()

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
                    text = detail.eventDate,
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
                Text(
                    text = detail.title,
                    style = MaterialTheme.typography.headlineMedium,
                    color = DayTaleColors.Ink,
                )
                Text(
                    text = "${detail.photoCount} 张照片",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }
            MomentMenu(
                onEdit = { editing = true },
                onDelete = { confirmingDelete = true },
            )
        }

        detail.description?.takeIf { it.isNotBlank() }?.let { description ->
            Text(
                text = description,
                modifier = Modifier.padding(horizontal = DayTaleDimens.screenPadding),
                style = MaterialTheme.typography.bodyMedium,
                color = DayTaleColors.Muted,
            )
        }

        error?.let { message ->
            Text(
                text = message,
                modifier = Modifier.padding(horizontal = DayTaleDimens.screenPadding, vertical = 4.dp),
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Danger,
            )
        }

        when {
            result == null -> Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = DayTaleColors.Muted, strokeWidth = 2.dp)
            }
            result?.isFailure == true -> ErrorState(
                message = "照片加载失败，请检查网络。",
                onRetry = {},
            )
            assets.isEmpty() -> EmptyState(
                title = "这个瞬间没有照片",
                message = "云端记录还在，但照片可能已被清理。",
            )
            else -> LazyVerticalGrid(
                columns = GridCells.Fixed(3),
                contentPadding = PaddingValues(start = 3.dp, end = 3.dp, top = 12.dp, bottom = 24.dp),
                horizontalArrangement = Arrangement.spacedBy(3.dp),
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                itemsIndexed(assets, key = { _, asset -> asset.id }) { index, asset ->
                    RemotePhoto(
                        url = asset.thumbnailUrl,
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

    if (editing) {
        EditMomentDialog(
            moment = detail,
            onDismiss = { editing = false },
            onSaved = { updated ->
                editing = false
                detail = updated
                onChanged()
            },
        )
    }

    if (confirmingDelete) {
        AlertDialog(
            onDismissRequest = { confirmingDelete = false },
            containerColor = DayTaleColors.Raised,
            title = {
                Text(
                    text = "删除这个瞬间？",
                    style = MaterialTheme.typography.titleLarge,
                    color = DayTaleColors.Ink,
                )
            },
            text = {
                Text(
                    text = "瞬间和它的照片会进入回收站，保留 7 天。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmingDelete = false
                    scope.launch {
                        runCatching { container.library.deleteMoment(detail.id) }
                            .onSuccess {
                                onChanged()
                                onDeleted()
                            }
                            .onFailure { error = it.message ?: "删除失败，请重试。" }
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

    viewing?.let { start ->
        PhotoPager(
            count = assets.size,
            startIndex = start,
            onClose = { viewing = null },
        ) { index ->
            assets.getOrNull(index)?.let { asset ->
                RemotePhoto(
                    url = asset.originalUrl,
                    width = 1080.dp,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Fit,
                    background = DayTaleColors.Paper,
                )
            }
        }
    }
}
