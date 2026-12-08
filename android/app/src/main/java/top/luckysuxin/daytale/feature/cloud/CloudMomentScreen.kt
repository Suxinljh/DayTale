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
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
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
import top.luckysuxin.daytale.feature.moment.PhotoPager

/**
 * A moment that lives in the cloud. Read-only in this milestone: the grid and
 * the pager, nothing that would need an outbox.
 */
@Composable
fun CloudMomentScreen(
    moment: MomentSummary,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val container = appContainer()
    val result by produceState<Result<Page<PhotoAsset>>?>(null, moment.id) {
        value = runCatching { container.library.momentAssets(moment.id) }
    }
    var viewing by remember { mutableStateOf<Int?>(null) }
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
                    text = moment.eventDate,
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
                Text(
                    text = moment.title,
                    style = MaterialTheme.typography.headlineMedium,
                    color = DayTaleColors.Ink,
                )
                Text(
                    text = "${moment.photoCount} 张照片",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }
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
