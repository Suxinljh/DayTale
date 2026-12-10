package top.luckysuxin.daytale.feature.timeline

import android.content.res.Configuration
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
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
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
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import top.luckysuxin.daytale.core.library.TimelineEntry
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.design.CoverImage
import top.luckysuxin.daytale.design.CoverStack
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.DayTaleMenu
import top.luckysuxin.daytale.design.DayTaleMenuDivider
import top.luckysuxin.daytale.design.LocalDockInset
import top.luckysuxin.daytale.design.DayTaleMenuItem
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.ErrorState
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.GlassGroup
import top.luckysuxin.daytale.design.GlassGroupAction
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.feature.common.appContainer
import top.luckysuxin.daytale.feature.common.containerViewModel

/**
 * One album's moments, newest date first. Two columns, exactly like the iOS
 * `TimelineView`: a square cover stack, then date, title and photo count under
 * it. Local and cloud rows share the silhouette; only the badge differs.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TimelineScreen(
    album: AlbumSummary,
    onBack: () -> Unit,
    onOpenLocal: (localId: String) -> Unit,
    onOpenCloud: (MomentSummary) -> Unit,
    onCreate: () -> Unit,
    onEditAlbum: () -> Unit,
    onAlbumDeleted: () -> Unit,
    reloadKey: Int,
    modifier: Modifier = Modifier,
) {
    val container = appContainer()
    val viewModel = containerViewModel("timeline-${album.id}") { c ->
        TimelineViewModel(album, c.library, c.moments, c.offline)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()
    var showingDrift by remember { mutableStateOf(false) }
    var albumMenuOpen by remember { mutableStateOf(false) }
    val landscape = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE
    val detail by viewModel.album.collectAsStateWithLifecycle()
    val backupStatus by container.autoBackup.status.collectAsStateWithLifecycle()
    val deleted by viewModel.deleted.collectAsStateWithLifecycle()

    // A sibling screen wrote (cloud moment edited or deleted); refetch both the
    // rows and the header instead of trusting the snapshot we opened with.
    LaunchedEffect(reloadKey) {
        if (reloadKey > 0) {
            viewModel.refresh()
            viewModel.refreshAlbum()
        }
    }

    // Cover thumbnails here are signed for minutes while this view model lives
    // for the process: re-enter or come back from the background and the page is
    // re-signed instead of drawing blank tiles.
    LaunchedEffect(Unit) { viewModel.refreshIfStale() }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { viewModel.refreshIfStale() }
    val actionError by viewModel.actionError.collectAsStateWithLifecycle()

    // Deleting the album invalidates every route stacked above it.
    LaunchedEffect(deleted) { if (deleted) onAlbumDeleted() }
    val gridState = rememberLazyGridState()
    // Title hand-off (`titleCollapsed`): the hero fades out over 36dp of scroll
    // while the compact top-bar title fades in.
    val collapseThreshold = with(LocalDensity.current) { 36.dp.toPx() }
    val collapsed by remember {
        derivedStateOf {
            // Without a grid there is no hero, so the bar keeps the only title.
            if (state.entries.isEmpty()) 1f
            else if (gridState.firstVisibleItemIndex > 0) 1f
            else (gridState.firstVisibleItemScrollOffset / collapseThreshold).coerceIn(0f, 1f)
        }
    }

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
            GlassDisc(onClick = onBack) {
                Icon(
                    imageVector = PhosphorIcons.CaretLeft,
                    contentDescription = null,
                    tint = DayTaleColors.Ink,
                    modifier = Modifier.size(20.dp),
                )
            }
            Text(
                text = detail.title,
                modifier = Modifier
                    .weight(1f)
                    .graphicsLayer { alpha = collapsed },
                style = MaterialTheme.typography.titleMedium,
                color = DayTaleColors.Ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            // Add and the album menu are peers, so they share one capsule — the
            // same pair the moment page wears for its 时间线 switch and menu. Two
            // separate discs on a bar this short read as two toolbars.
            Box {
                GlassGroup {
                    GlassGroupAction(onClick = onCreate) {
                        Icon(
                            imageVector = PhosphorIcons.Plus,
                            contentDescription = "添加瞬间",
                            tint = DayTaleColors.Ink,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                    GlassGroupAction(onClick = { albumMenuOpen = true }) {
                        Icon(
                            imageVector = PhosphorIcons.DotsThree,
                            contentDescription = "相册操作",
                            tint = DayTaleColors.Ink,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
                AlbumMenu(
                    expanded = albumMenuOpen,
                    onDismiss = { albumMenuOpen = false },
                    featured = detail.featured,
                    onEdit = onEditAlbum,
                    onToggleFeatured = viewModel::toggleFeatured,
                    onDelete = viewModel::deleteAlbum,
                )
            }
        }

        actionError?.let { message ->
            Text(
                text = message,
                modifier = Modifier.padding(horizontal = DayTaleDimens.screenPadding),
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Danger,
            )
            LaunchedEffect(message) { viewModel.clearActionError() }
        }

        if (state.driftIds.isNotEmpty()) {
            Text(
                text = "有 ${state.driftIds.size} 个瞬间的云端副本已被删除，本机照片仍然保留。处理 ›",
                modifier = Modifier
                    .padding(horizontal = DayTaleDimens.screenPadding, vertical = 2.dp)
                    .clickable { showingDrift = true },
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Accent,
            )
        }

        if (showingDrift) {
            DriftSheet(
                entries = state.entries.filterIsInstance<TimelineEntry.Local>()
                    .filter { it.record.localId in state.driftIds },
                onKeep = viewModel::keepDrift,
                onRemove = viewModel::removeDrift,
                onDismiss = { showingDrift = false },
            )
        }

        if (state.stale) {
            Text(
                text = "离线状态：显示上次同步的瞬间。新建的瞬间会保存在本机。",
                modifier = Modifier.padding(horizontal = DayTaleDimens.screenPadding),
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )
        }

        PullToRefreshBox(
            isRefreshing = state.refreshing,
            onRefresh = viewModel::refresh,
            modifier = Modifier.weight(1f),
        ) {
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
                columns = GridCells.Fixed(if (landscape) 4 else 2),
                contentPadding = PaddingValues(
                    start = DayTaleDimens.screenPadding,
                    end = DayTaleDimens.screenPadding,
                    // The dock floats over this grid too, so the last row has to
                    // clear it the same way the album wall does.
                    bottom = 28.dp + LocalDockInset.current,
                ),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(22.dp),
            ) {
                item(span = { GridItemSpan(maxLineSpan) }) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 4.dp)
                            .graphicsLayer { alpha = 1f - collapsed * 0.6f },
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            text = detail.title,
                            style = MaterialTheme.typography.headlineMedium,
                            color = DayTaleColors.Ink,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            // Local rows are not in the album summary the list
                            // handed over, so once one exists the counts follow
                            // what is actually shown.
                            text = if (state.localCount > 0) {
                                "${state.entries.size} 个瞬间 · ${state.entries.sumOf { it.photoCount }} 张照片"
                            } else {
                                "${detail.momentCount} 个瞬间 · ${detail.photoCount} 张照片"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = DayTaleColors.Muted,
                        )
                    }
                }
                items(state.entries, key = { entryKey(it) }) { entry ->
                    when (entry) {
                        is TimelineEntry.Local -> MomentCard(
                            sources = entry.covers,
                            eventDate = entry.record.eventDate,
                            title = entry.record.title,
                            photoCount = entry.photoCount,
                            badge = backupBadge(entry, backupStatus),
                            onClick = { onOpenLocal(entry.record.localId) },
                        )
                        is TimelineEntry.Cloud -> MomentCard(
                            sources = entry.moment.displayCovers.map { CoverImage.Remote(it) },
                            eventDate = entry.moment.eventDate,
                            title = entry.moment.title,
                            photoCount = entry.moment.photoCount,
                            badge = null,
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
}

/**
 * The card's badge, in the order the user needs it: what is happening now, what
 * went wrong, then whether anything has left the phone at all.
 */
private fun backupBadge(
    entry: TimelineEntry.Local,
    status: top.luckysuxin.daytale.core.backup.AutoBackupEngine.Status,
): String? = when {
    status is top.luckysuxin.daytale.core.backup.AutoBackupEngine.Status.Running &&
        status.localId == entry.record.localId -> "备份中"
    entry.failedCount > 0 -> "备份失败"
    entry.photoCount > 0 && entry.doneCount >= entry.photoCount -> null
    entry.doneCount > 0 -> "部分备份"
    else -> "仅本机"
}

private fun entryKey(entry: TimelineEntry): String = when (entry) {
    is TimelineEntry.Local -> "local:${entry.record.localId}"
    is TimelineEntry.Cloud -> "cloud:${entry.moment.id}"
}

/**
 * A moment tile. The cover is a stack on the paper background rather than a
 * filled card, so the grid reads as photos pinned to the page (`MomentCard` on
 * iOS).
 *
 * Two lines under the cover: the title, then the date and the count as one meta
 * line. The date used to be an eyebrow above the title, which made every tile
 * three lines tall and pushed the covers apart for information the timeline is
 * already sorted by.
 */
@Composable
private fun MomentCard(
    sources: List<CoverImage?>,
    eventDate: String,
    title: String,
    photoCount: Int,
    badge: String?,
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
            if (badge != null) {
                Text(
                    text = badge,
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
            text = title,
            modifier = Modifier.padding(top = 11.dp),
            fontSize = 17.sp,
            letterSpacing = (-0.2).sp,
            fontWeight = FontWeight.Medium,
            color = DayTaleColors.Ink,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            text = listOf(eventDate.replace("-", "."), "$photoCount 张照片")
                .joinToString(" · "),
            modifier = Modifier.padding(top = 5.dp),
            fontSize = 11.sp,
            color = DayTaleColors.Muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** The album's own actions, the same four the iOS toolbar menu offers. */
@Composable
private fun AlbumMenu(
    expanded: Boolean,
    onDismiss: () -> Unit,
    featured: Boolean,
    onEdit: () -> Unit,
    onToggleFeatured: () -> Unit,
    onDelete: () -> Unit,
) {
    var confirmingDelete by remember { mutableStateOf(false) }

    DayTaleMenu(expanded = expanded, onDismissRequest = onDismiss) {
        DayTaleMenuItem(text = "编辑相册", icon = PhosphorIcons.PencilSimple) {
            onDismiss()
            onEdit()
        }
        DayTaleMenuItem(
            text = if (featured) "取消精选" else "设为精选",
            icon = if (featured) PhosphorIcons.StarFill else PhosphorIcons.Star,
        ) {
            onDismiss()
            onToggleFeatured()
        }
        DayTaleMenuDivider()
        DayTaleMenuItem(text = "删除相册", icon = PhosphorIcons.Trash, danger = true) {
            onDismiss()
            confirmingDelete = true
        }
    }

    if (confirmingDelete) {
        AlertDialog(
            onDismissRequest = { confirmingDelete = false },
            containerColor = DayTaleColors.Raised,
            title = {
                Text(
                    text = "删除相册？",
                    style = MaterialTheme.typography.titleLarge,
                    color = DayTaleColors.Ink,
                )
            },
            text = {
                Text(
                    text = "相册和其中的瞬间、照片会进入回收站，保留 7 天。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmingDelete = false
                    onDelete()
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
