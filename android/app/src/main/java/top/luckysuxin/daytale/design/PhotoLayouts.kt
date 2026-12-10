package top.luckysuxin.daytale.design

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
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridItemSpan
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
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.abs

/**
 * The two silhouettes a moment's photos can take, one implementation for the
 * cloud page and the phone-only page (`MomentView` grid ⇄ strip).
 *
 * Both live here rather than in either feature: the layout switch is a property
 * of "a moment's photos", not of where they are stored, and the two pages must
 * not drift into two different grids.
 */
enum class PhotoLayout { GRID, FILM }

/** Film height, matching the iOS strip: one row, whole frames, no crop. */
private val FilmHeight = 250.dp

/**
 * Pinch between layouts (`MomentLayoutPinch`): grid → film needs scale ≥ 1.15,
 * film → grid needs scale ≤ 0.85, and only the end of the gesture decides.
 */
fun Modifier.layoutPinch(
    layout: PhotoLayout,
    onLayout: (PhotoLayout) -> Unit,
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
        if (layout == PhotoLayout.GRID && zoom >= 1.15f) onLayout(PhotoLayout.FILM)
        if (layout == PhotoLayout.FILM && zoom <= 0.85f) onLayout(PhotoLayout.GRID)
    }
}

/**
 * Two staggered columns at each photo's own ratio (`masonry`). The header is an
 * optional full-width first row, so it scrolls away with the photos instead of
 * sitting in a fixed band above them.
 */
@Composable
fun PhotoMasonryGrid(
    count: Int,
    key: (Int) -> Any,
    aspect: (Int) -> Float,
    contentPadding: PaddingValues,
    modifier: Modifier = Modifier,
    horizontalSpacing: Dp = 4.dp,
    verticalSpacing: Dp = 4.dp,
    header: (@Composable () -> Unit)? = null,
    tile: @Composable (Int) -> Unit,
) {
    LazyVerticalStaggeredGrid(
        columns = StaggeredGridCells.Fixed(2),
        modifier = modifier.fillMaxSize(),
        contentPadding = contentPadding,
        horizontalArrangement = Arrangement.spacedBy(horizontalSpacing),
        verticalItemSpacing = verticalSpacing,
    ) {
        if (header != null) {
            item(key = "header", span = StaggeredGridItemSpan.FullLine) { header() }
        }
        itemsIndexed(
            items = List(count) { it },
            key = { _, index -> key(index) },
        ) { _, index ->
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(aspect(index))
                    .clip(RoundedCornerShape(4.dp)),
            ) {
                tile(index)
            }
        }
    }
}

/**
 * One horizontal row of whole frames, the middle one in focus (`MomentView.strip`):
 * a frame is 70 % of the viewport wide at most, kept at its own ratio inside a
 * fixed strip height, and a flick always lands a frame dead-centre instead of
 * between two.
 *
 * The focus treatment is the featured reel's, read off the same shared curve: the
 * centre frame is the subject, its neighbours shrink to 58 % and drop to 42 %
 * opacity, and a black scrim with a much shorter reach darkens everything off
 * centre. Without it the 时间线 was three equally lit photos and the row had no
 * subject at all.
 */
@Composable
fun PhotoFilmStrip(
    count: Int,
    key: (Int) -> Any,
    aspect: (Int) -> Float,
    onTap: (Int) -> Unit,
    frame: @Composable (index: Int, width: Dp, height: Dp) -> Unit,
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
            itemsIndexed(
                items = List(count) { it },
                key = { _, index -> key(index) },
            ) { index, _ ->
                val ratio = aspect(index)
                val width = (FilmHeight * ratio).coerceAtMost(maxFrameWidth)
                val height = (width / ratio).coerceAtMost(FilmHeight)
                val distance = distances[key(index)] ?: reachPx
                Column(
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
                        .clickable { onTap(index) },
                ) {
                    Box(modifier = Modifier.fillMaxSize()) {
                        frame(index, width, height)
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(
                                    Color.Black.copy(
                                        alpha = spotlightScrim(distance, scrimReachPx),
                                    ),
                                ),
                        )
                    }
                }
            }
        }
    }
}

/** Width over height, clamped so a panorama cannot take the whole row. */
fun photoAspect(width: Int?, height: Int?): Float {
    val w = width ?: 0
    val h = height ?: 0
    if (w <= 0 || h <= 0) return 1f
    return (w.toFloat() / h.toFloat()).coerceIn(0.55f, 2.2f)
}
