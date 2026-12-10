package top.luckysuxin.daytale.feature.albums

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
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.design.cardSurface
import top.luckysuxin.daytale.design.CoverImage
import top.luckysuxin.daytale.design.CoverStack
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.LocalDockInset
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.ErrorState
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.feature.common.containerViewModel

/**
 * The album wall. Two columns, cover stack first, counts under the title — the
 * iOS `AlbumsView` layout, which the Web grid also uses in spirit.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AlbumsScreen(
    onOpenAlbum: (AlbumSummary) -> Unit,
    onCreateAlbum: () -> Unit,
    reloadKey: Int,
    modifier: Modifier = Modifier,
) {
    val viewModel = containerViewModel("albums") { c ->
        AlbumsViewModel(c.library, c.offline)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()
    val gridState = rememberLazyGridState()

    val atEnd by remember {
        derivedStateOf {
            val last = gridState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            last >= gridState.layoutInfo.totalItemsCount - 3
        }
    }
    LaunchedEffect(reloadKey) { if (reloadKey > 0) viewModel.refresh() }

    // The wall outlives its covers' signatures: entering the tab again, or
    // coming back from the background, re-signs them before a tile can 403.
    LaunchedEffect(Unit) { viewModel.refreshIfStale() }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { viewModel.refreshIfStale() }

    LaunchedEffect(atEnd, state.nextCursor) {
        if (atEnd && state.nextCursor != null) viewModel.loadMore()
    }

    val landscape = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE
    PullToRefreshBox(
        isRefreshing = state.refreshing,
        onRefresh = viewModel::refresh,
        modifier = modifier.fillMaxSize(),
    ) {
    LazyVerticalGrid(
        modifier = Modifier.fillMaxSize(),
        columns = GridCells.Fixed(if (landscape) 4 else 2),
        state = gridState,
        contentPadding = PaddingValues(
            start = DayTaleDimens.screenPadding,
            end = DayTaleDimens.screenPadding,
            top = 8.dp,
            // The grid runs under the floating dock; this keeps the last row clear.
            bottom = 28.dp + LocalDockInset.current,
        ),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item(span = { GridItemSpan(maxLineSpan) }) {
            Column(modifier = Modifier.padding(bottom = 8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        text = "我的相册",
                        modifier = Modifier.weight(1f),
                        style = MaterialTheme.typography.displayLarge,
                        color = DayTaleColors.Ink,
                    )
                    GlassDisc(onClick = onCreateAlbum) {
                        Icon(
                            imageVector = PhosphorIcons.Plus,
                            contentDescription = null,
                            tint = DayTaleColors.Ink,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
                if (state.stale) {
                    Text(
                        text = "显示上次同步的相册，联网后将自动更新。",
                        modifier = Modifier.padding(top = 6.dp),
                        style = MaterialTheme.typography.labelSmall,
                        color = DayTaleColors.Muted,
                    )
                }
            }
        }

        when {
            state.loading -> item(span = { GridItemSpan(maxLineSpan) }) {
                LoadingGrid()
            }
            state.error != null -> item(span = { GridItemSpan(maxLineSpan) }) {
                ErrorState(message = state.error!!, onRetry = viewModel::refresh)
            }
            state.albums.isEmpty() -> item(span = { GridItemSpan(maxLineSpan) }) {
                EmptyState(
                    title = "还没有相册",
                    message = "点右上角的 + 创建第一个相册，然后往里放照片。",
                )
            }
            else -> items(state.albums, key = { it.id }) { album ->
                AlbumCard(album = album, onClick = { onOpenAlbum(album) })
            }
        }
    }
    }
}

@Composable
private fun AlbumCard(album: AlbumSummary, onClick: () -> Unit) {
    Column(
        modifier = Modifier.clickable(onClick = onClick),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        CoverStack(
            sources = album.displayCovers.map { CoverImage.Remote(it) },
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1f),
        )
        Text(
            text = album.title,
            style = MaterialTheme.typography.bodyLarge,
            fontWeight = FontWeight.Medium,
            color = DayTaleColors.Ink,
        )
        Text(
            text = "${album.momentCount} 个瞬间 · ${album.photoCount} 张照片",
            style = MaterialTheme.typography.labelSmall,
            color = DayTaleColors.Muted,
        )
    }
}

@Composable
private fun LoadingGrid() {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        repeat(2) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                repeat(2) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .aspectRatio(1f)
                            .cardSurface(),
                    )
                }
            }
        }
    }
}

/** Kept for the empty-album case on the timeline screen. */
@Composable
internal fun AlbumsHeaderSpacer() {
    Column(modifier = Modifier.fillMaxWidth()) {}
}
