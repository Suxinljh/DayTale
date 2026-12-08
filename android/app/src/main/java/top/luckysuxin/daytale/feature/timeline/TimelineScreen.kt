package top.luckysuxin.daytale.feature.timeline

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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import top.luckysuxin.daytale.core.library.TimelineEntry
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.design.CoverImage
import top.luckysuxin.daytale.design.CoverStack
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.ErrorState
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.feature.common.containerViewModel

/**
 * One album's moments, newest date first. Two columns, exactly like the iOS
 * `TimelineView`: a square cover stack, then date, title and photo count under
 * it. Local and cloud rows share the silhouette; only the badge differs.
 */
@Composable
fun TimelineScreen(
    album: AlbumSummary,
    onBack: () -> Unit,
    onOpenLocal: (localId: String) -> Unit,
    onOpenCloud: (MomentSummary) -> Unit,
    onCreate: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val viewModel = containerViewModel("timeline-${album.id}") { c ->
        TimelineViewModel(album.id, c.library, c.moments, c.offline)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()
    val gridState = rememberLazyGridState()

    val atEnd by remember {
        derivedStateOf {
            val last = gridState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            last >= gridState.layoutInfo.totalItemsCount - 3
        }
    }
    LaunchedEffect(atEnd, state.nextCursor) {
        if (atEnd && state.nextCursor != null) viewModel.loadMore()
    }

    Column(modifier = modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = DayTaleDimens.screenPadding)
                .padding(top = 10.dp, bottom = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            GlassDisc(onClick = onBack) { Text("‹", fontSize = 24.sp, color = DayTaleColors.Ink) }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = album.title,
                    style = MaterialTheme.typography.headlineMedium,
                    color = DayTaleColors.Ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    // Local rows are not in the album summary the list handed
                    // over, so once one exists the counts follow what is shown.
                    text = if (state.localCount > 0) {
                        "${state.entries.size} 个瞬间 · ${state.entries.sumOf { it.photoCount }} 张照片"
                    } else {
                        "${album.momentCount} 个瞬间 · ${album.photoCount} 张照片"
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }
            GlassDisc(onClick = onCreate) { Text("+", fontSize = 22.sp, color = DayTaleColors.Ink) }
        }

        if (state.stale) {
            Text(
                text = "离线状态：显示上次同步的瞬间。新建的瞬间会保存在本机。",
                modifier = Modifier.padding(horizontal = DayTaleDimens.screenPadding),
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )
        }

        when {
            state.loading && state.entries.isEmpty() -> Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center,
            ) {
                CircularProgressIndicator(color = DayTaleColors.Muted, strokeWidth = 2.dp)
            }
            state.error != null && state.entries.isEmpty() -> ErrorState(
                message = state.error!!,
                onRetry = viewModel::refresh,
            )
            state.entries.isEmpty() -> EmptyState(
                title = "这个相册还没有瞬间",
                message = "点右上角的 + ，用照片记录第一段故事。",
            )
            else -> LazyVerticalGrid(
                modifier = Modifier.fillMaxSize(),
                state = gridState,
                columns = GridCells.Fixed(2),
                contentPadding = PaddingValues(
                    start = DayTaleDimens.screenPadding,
                    end = DayTaleDimens.screenPadding,
                    bottom = 28.dp,
                ),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(22.dp),
            ) {
                items(state.entries, key = { entryKey(it) }) { entry ->
                    when (entry) {
                        is TimelineEntry.Local -> MomentCard(
                            sources = entry.covers,
                            eventDate = entry.record.eventDate,
                            title = entry.record.title,
                            photoCount = entry.photoCount,
                            localOnly = !entry.record.isBackedUp,
                            onClick = { onOpenLocal(entry.record.localId) },
                        )
                        is TimelineEntry.Cloud -> MomentCard(
                            sources = entry.moment.displayCovers.map { CoverImage.Remote(it) },
                            eventDate = entry.moment.eventDate,
                            title = entry.moment.title,
                            photoCount = entry.moment.photoCount,
                            localOnly = false,
                            onClick = { onOpenCloud(entry.moment) },
                        )
                    }
                }
                if (state.loadingMore) {
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 12.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(20.dp),
                                color = DayTaleColors.Muted,
                                strokeWidth = 2.dp,
                            )
                        }
                    }
                }
            }
        }
    }
}

private fun entryKey(entry: TimelineEntry): String = when (entry) {
    is TimelineEntry.Local -> "local:${entry.record.localId}"
    is TimelineEntry.Cloud -> "cloud:${entry.moment.id}"
}

/**
 * A moment tile. The cover is a stack on the paper background rather than a
 * filled card, so the grid reads as photos pinned to the page (`MomentCard` on
 * iOS). The date is the eyebrow and the primary sort key, so it sits first.
 */
@Composable
private fun MomentCard(
    sources: List<CoverImage?>,
    eventDate: String,
    title: String,
    photoCount: Int,
    localOnly: Boolean,
    onClick: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1f),
        ) {
            CoverStack(sources = sources, modifier = Modifier.fillMaxSize())
            if (localOnly) {
                Text(
                    text = "仅本机",
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .padding(8.dp)
                        .clip(CircleShape)
                        .background(Color.Black.copy(alpha = 0.45f))
                        .padding(horizontal = 7.dp, vertical = 4.dp),
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Ink,
                )
            }
        }
        Text(
            text = eventDate,
            modifier = Modifier.padding(top = 11.dp),
            fontSize = 10.sp,
            letterSpacing = 1.4.sp,
            color = DayTaleColors.Muted,
            maxLines = 1,
        )
        Text(
            text = title,
            modifier = Modifier.padding(top = 5.dp),
            fontSize = 17.sp,
            letterSpacing = (-0.2).sp,
            fontWeight = FontWeight.Medium,
            color = DayTaleColors.Ink,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            text = "$photoCount 张照片",
            modifier = Modifier.padding(top = 6.dp),
            fontSize = 11.sp,
            color = DayTaleColors.Muted,
        )
    }
}
