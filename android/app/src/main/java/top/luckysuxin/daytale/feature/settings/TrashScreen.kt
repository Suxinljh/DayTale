package top.luckysuxin.daytale.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.delay
import top.luckysuxin.daytale.core.model.TrashItem
import top.luckysuxin.daytale.core.support.Format
import top.luckysuxin.daytale.design.cardSurface
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.ErrorState
import top.luckysuxin.daytale.design.RemotePhoto
import top.luckysuxin.daytale.feature.common.appContainer
import top.luckysuxin.daytale.feature.common.containerViewModel

/**
 * The trash (`TrashView.swift`): deletion roots with their cascade counts, a
 * restore that puts a moment back under its album, and a purge that is final.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TrashScreen(onBack: () -> Unit, modifier: Modifier = Modifier) {
    val container = appContainer()
    val vm = containerViewModel<TrashViewModel> { TrashViewModel(it.library) }
    val state by vm.state.collectAsStateWithLifecycle()
    val listState = rememberLazyListState()
    var purgeTarget by remember { mutableStateOf<TrashItem?>(null) }
    var confirmEmpty by remember { mutableStateOf(false) }

    // Paging must be re-checked on every new page: a short first page may already
    // end on screen, where a "size changed" key would never fire again.
    val atEnd by remember {
        derivedStateOf {
            val last = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: return@derivedStateOf false
            last >= listState.layoutInfo.totalItemsCount - 2
        }
    }
    LaunchedEffect(atEnd, state.nextCursor) {
        if (atEnd && state.nextCursor != null) vm.loadMore()
    }
    LaunchedEffect(state.actionMessage, state.actionError) {
        if (state.actionMessage != null || state.actionError != null) {
            delay(3_000)
            vm.clearFeedback()
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(DayTaleColors.Paper),
    ) {
        SettingsTopBar(
            title = "回收站",
            onBack = onBack,
            trailing = {
                if (state.items.isNotEmpty()) {
                    Text(
                        text = "清空",
                        modifier = Modifier
                            .clickable(enabled = !state.emptying) { confirmEmpty = true }
                            .padding(horizontal = 8.dp, vertical = 8.dp),
                        style = MaterialTheme.typography.labelLarge,
                        color = DayTaleColors.Danger,
                    )
                }
            },
        )

        PullToRefreshBox(
            isRefreshing = state.loading && state.items.isNotEmpty(),
            onRefresh = vm::refresh,
            modifier = Modifier.weight(1f),
        ) {
        when {
            state.loading && state.items.isEmpty() -> Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center,
            ) {
                CircularProgressIndicator(
                    color = DayTaleColors.Muted,
                    strokeWidth = 2.dp,
                    modifier = Modifier.size(22.dp),
                )
            }
            state.error != null && state.items.isEmpty() -> ErrorState(
                message = state.error.orEmpty(),
                onRetry = vm::refresh,
            )
            state.items.isEmpty() -> Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 20.dp),
                verticalArrangement = Arrangement.Center,
            ) {
                EmptyState(
                    title = "回收站是空的",
                    message = "删除的相册、瞬间和照片会在这里保留 7 天，期间可以恢复。",
                )
            }
            else -> LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(
                    horizontal = 20.dp,
                    vertical = 12.dp,
                ),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                item {
                    Text(
                        text = "删除的内容保留 7 天；到期后由服务器清理，回收站期间仍占用配额。",
                        style = MaterialTheme.typography.labelSmall,
                        color = DayTaleColors.Muted,
                        modifier = Modifier.padding(bottom = 4.dp),
                    )
                }
                items(state.items, key = { "${it.type}:${it.id}" }) { item ->
                    TrashRow(
                        item = item,
                        busy = state.busyId == item.id || state.emptying,
                        onRestore = { vm.restore(item) },
                        onPurge = { purgeTarget = item },
                    )
                }
                if (state.loadingMore) {
                    item {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            CircularProgressIndicator(
                                color = DayTaleColors.Muted,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }
                if (state.actionMessage != null || state.actionError != null) {
                    item {
                        Text(
                            text = state.actionMessage ?: state.actionError.orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            color = if (state.actionError != null) DayTaleColors.Danger else DayTaleColors.Muted,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }
                }
            }
        }
        }
    }

    purgeTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { purgeTarget = null },
            containerColor = DayTaleColors.Raised,
            title = {
                Text("永久删除？", style = MaterialTheme.typography.titleLarge, color = DayTaleColors.Ink)
            },
            text = {
                Text(
                    "「${target.title.ifBlank { target.typeLabel }}」会被立即清除，无法恢复。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    vm.purge(target)
                    purgeTarget = null
                }) { Text("永久删除", color = DayTaleColors.Danger) }
            },
            dismissButton = {
                TextButton(onClick = { purgeTarget = null }) {
                    Text("取消", color = DayTaleColors.Muted)
                }
            },
        )
    }

    if (confirmEmpty) {
        AlertDialog(
            onDismissRequest = { confirmEmpty = false },
            containerColor = DayTaleColors.Raised,
            title = {
                Text("清空回收站？", style = MaterialTheme.typography.titleLarge, color = DayTaleColors.Ink)
            },
            text = {
                Text(
                    "回收站里的 ${state.items.size} 项内容会被永久删除，无法恢复。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmEmpty = false
                    vm.emptyAll()
                }) { Text("清空", color = DayTaleColors.Danger) }
            },
            dismissButton = {
                TextButton(onClick = { confirmEmpty = false }) {
                    Text("取消", color = DayTaleColors.Muted)
                }
            },
        )
    }
}

@Composable
private fun TrashRow(
    item: TrashItem,
    busy: Boolean,
    onRestore: () -> Unit,
    onPurge: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .cardSurface(edge = false)
            .padding(12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        RemotePhoto(
            url = item.thumbnailUrl,
            width = 56.dp,
            modifier = Modifier
                .size(56.dp)
                .clip(RoundedCornerShape(10.dp)),
        )
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    item.typeLabel,
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Accent,
                )
                Text(
                    text = item.title.ifBlank { "未命名" },
                    style = MaterialTheme.typography.bodyMedium,
                    color = DayTaleColors.Ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Text(
                metaLine(item),
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )
            Text(
                expiryLine(item),
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TrashAction(text = "恢复", enabled = !busy, onClick = onRestore)
                TrashAction(text = "删除", enabled = !busy, danger = true, onClick = onPurge)
            }
        }
    }
}

@Composable
private fun TrashAction(
    text: String,
    enabled: Boolean,
    danger: Boolean = false,
    onClick: () -> Unit,
) {
    Text(
        text = text,
        modifier = Modifier
            .clip(DayTaleShapes.control)
            .border(1.dp, DayTaleColors.Line, DayTaleShapes.control)
            .clickable(enabled = enabled, onClick = onClick)
            .width(64.dp)
            .padding(vertical = 6.dp),
        style = MaterialTheme.typography.labelSmall,
        color = if (danger) DayTaleColors.Danger else DayTaleColors.Ink,
        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
    )
}

private fun metaLine(item: TrashItem): String {
    val parts = mutableListOf<String>()
    if (item.momentCount > 0) parts += "${item.momentCount} 个瞬间"
    if (item.photoCount > 0) parts += "${item.photoCount} 张照片"
    if (item.bytes > 0) parts += Format.bytes(item.bytes)
    return if (parts.isEmpty()) item.typeLabel else parts.joinToString(" · ")
}

private fun expiryLine(item: TrashItem): String {
    val now = System.currentTimeMillis()
    val days = ((item.expiresAt - now) / (24 * 3600 * 1000L)).coerceAtLeast(0)
    return "剩余 $days 天 · 删除于 ${Format.relative(item.deletedAt)}"
}
