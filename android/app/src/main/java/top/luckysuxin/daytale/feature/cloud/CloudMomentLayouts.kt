package top.luckysuxin.daytale.feature.cloud

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.snapping.SnapLayoutInfoProvider
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import top.luckysuxin.daytale.core.model.PhotoAsset
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.PhotoSelectionMark
import top.luckysuxin.daytale.design.RemotePhoto
import top.luckysuxin.daytale.design.SpotlightReach
import top.luckysuxin.daytale.design.SpotlightScrimReach
import top.luckysuxin.daytale.design.spotlightOpacity
import top.luckysuxin.daytale.design.spotlightScale
import top.luckysuxin.daytale.design.spotlightScrim

/** The two silhouettes of a cloud moment: masonry grid and horizontal film. */
enum class CloudLayout { GRID, FILM }

/** Film height, matching the iOS strip: one row, whole frames, no crop. */
private val FilmHeight = 250.dp

/**
 * Pinch between layouts (`MomentLayoutPinch`): grid → film needs scale ≥ 1.15,
 * film → grid needs scale ≤ 0.85, and only the end of the gesture decides.
 */
fun Modifier.layoutPinch(
    layout: CloudLayout,
    onLayout: (CloudLayout) -> Unit,
): Modifier = pointerInput(layout) {
    awaitEachGesture {
        awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        var zoom = 1f
        var twoFingers = false
        do {
            val event = awaitPointerEvent(PointerEventPass.Initial)
            if (event.changes.count { it.pressed } >= 2) {
                twoFingers = true
                val step = event.calculateZoom()
                if (step != 1f) {
                    zoom *= step
                    event.changes.forEach { it.consume() }
                }
            }
        } while (event.changes.any { it.pressed })
        if (!twoFingers) return@awaitEachGesture
        if (layout == CloudLayout.GRID && zoom >= 1.15f) onLayout(CloudLayout.FILM)
        if (layout == CloudLayout.FILM && zoom <= 0.85f) onLayout(CloudLayout.GRID)
    }
}

/** Two staggered columns, natural aspect ratios, 2dp gaps (`masonry`). */
@Composable
fun CloudPhotoGrid(
    assets: List<PhotoAsset>,
    onOpen: (Int) -> Unit,
) {
    LazyVerticalStaggeredGrid(
        columns = StaggeredGridCells.Fixed(2),
        contentPadding = PaddingValues(start = 2.dp, end = 2.dp, top = 12.dp, bottom = 24.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalItemSpacing = 2.dp,
    ) {
        itemsIndexed(assets, key = { _, asset -> asset.id }) { index, asset ->
            RemotePhoto(
                url = asset.thumbnailUrl,
                width = 160.dp,
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(asset.aspect())
                    .clip(RoundedCornerShape(3.dp))
                    .clickable { onOpen(index) },
                contentScale = ContentScale.Crop,
            )
        }
    }
}

/**
 * One horizontal row of whole frames, the middle one in focus (`MomentView.strip`):
 * a frame is 70 % of the viewport wide at most, kept at its own ratio inside a
 * fixed strip height, and a flick always lands a frame dead-centre instead of
 * between two. The row is centred in whatever space the header leaves, which is
 * what fixed the "one small row pinned to the top of a black page" look.
 *
 * The focus treatment is the featured reel's, read off the same shared curve: the
 * centre frame is the subject, its neighbours shrink to 58 % and drop to 42 %
 * opacity, and a black scrim with a much shorter reach darkens everything off
 * centre. Without it the 时间线 was three equally lit photos and the row had no
 * subject at all.
 */
@Composable
fun CloudPhotoFilm(
    assets: List<PhotoAsset>,
    selecting: Boolean = false,
    selected: Set<String> = emptySet(),
    onOpen: (Int) -> Unit,
) {
    BoxWithConstraints(
        modifier = Modifier
            .fillMaxWidth()
            .height(FilmHeight),
        contentAlignment = Alignment.Center,
    ) {
        val viewport = maxWidth
        val density = LocalDensity.current
        val maxFrameWidth = viewport * 0.7f
        val edge = ((viewport - maxFrameWidth) / 2).coerceAtLeast(16.dp)
        val state = rememberLazyListState()
        val fling = rememberSnapFlingBehavior(
            SnapLayoutInfoProvider(state, SnapPosition.Center),
        )
        // Distance from the middle for the visible window only, so scale, opacity
        // and scrim take one number and cannot drift out of step.
        val distances by remember {
            derivedStateOf {
                val layout = state.layoutInfo
                val center = (layout.viewportStartOffset + layout.viewportEndOffset) / 2f
                layout.visibleItemsInfo.associate { info ->
                    info.key to abs(info.offset + info.size / 2f - center)
                }
            }
        }
        val reachPx = with(density) { SpotlightReach.toPx() }
        val scrimReachPx = with(density) { SpotlightScrimReach.toPx() }
        LazyRow(
            state = state,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = edge),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
            flingBehavior = fling,
        ) {
            itemsIndexed(assets, key = { _, asset -> asset.id }) { index, asset ->
                val ratio = asset.aspect()
                val width = (FilmHeight * ratio).coerceAtMost(maxFrameWidth)
                val height = (width / ratio).coerceAtMost(FilmHeight)
                val distance = distances[asset.id] ?: reachPx
                Box(
                    modifier = Modifier
                        .width(width)
                        .height(height)
                        .graphicsLayer {
                            val scale = spotlightScale(distance, reachPx)
                            scaleX = scale
                            scaleY = scale
                            alpha = spotlightOpacity(distance, reachPx)
                        }
                        .clip(RoundedCornerShape(12.dp))
                        .clickable { onOpen(index) },
                ) {
                    RemotePhoto(
                        url = asset.thumbnailUrl,
                        width = width,
                        modifier = Modifier.fillMaxSize(),
                        contentScale = ContentScale.Fit,
                        background = Color.Black,
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Color.Black.copy(
                                    alpha = spotlightScrim(distance, scrimReachPx),
                                ),
                            ),
                    )
                    if (selecting) {
                        PhotoSelectionMark(
                            picked = selected.contains(asset.id),
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                }
            }
        }
    }
}

/** Width over height, clamped so a panorama cannot take the whole row. */
internal fun PhotoAsset.aspect(): Float {
    val w = width ?: 0
    val h = height ?: 0
    if (w <= 0 || h <= 0) return 1f
    return (w.toFloat() / h.toFloat()).coerceIn(0.55f, 2.2f)
}
