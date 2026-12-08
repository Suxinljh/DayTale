package top.luckysuxin.daytale.feature.cloud

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import top.luckysuxin.daytale.core.model.PhotoAsset
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.RemotePhoto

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

/** The header switch: a 2×2 grid when in film, a strip when in grid. */
@Composable
fun LayoutGlyph(layout: CloudLayout, onClick: () -> Unit) {
    GlassDisc(onClick = onClick) {
        Canvas(modifier = Modifier.size(16.dp)) {
            val stroke = Stroke(width = size.minDimension * 0.08f)
            val gap = size.minDimension * 0.12f
            if (layout == CloudLayout.FILM) {
                // Show the grid it will switch to.
                val cell = (size.minDimension - gap) / 2
                for (row in 0..1) {
                    for (col in 0..1) {
                        drawRoundRect(
                            color = DayTaleColors.Ink,
                            topLeft = Offset(col * (cell + gap), row * (cell + gap)),
                            size = Size(cell, cell),
                            cornerRadius = androidx.compose.ui.geometry.CornerRadius(cell * 0.15f),
                            style = stroke,
                        )
                    }
                }
            } else {
                // Three vertical frames: the film it will switch to.
                val frameWidth = (size.minDimension - gap * 2) / 3
                for (index in 0..2) {
                    drawRoundRect(
                        color = DayTaleColors.Ink,
                        topLeft = Offset(index * (frameWidth + gap), 0f),
                        size = Size(frameWidth, size.maxDimension),
                        cornerRadius = androidx.compose.ui.geometry.CornerRadius(frameWidth * 0.2f),
                        style = stroke,
                    )
                }
            }
        }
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

/** One horizontal row of whole frames; tapping any frame opens the viewer. */
@Composable
fun CloudPhotoFilm(
    assets: List<PhotoAsset>,
    onOpen: (Int) -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(FilmHeight),
    ) {
        LazyRow(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            itemsIndexed(assets, key = { _, asset -> asset.id }) { index, asset ->
                val width = with(LocalDensity.current) {
                    (FilmHeight * asset.aspect()).coerceIn(140.dp, 420.dp)
                }
                RemotePhoto(
                    url = asset.thumbnailUrl,
                    width = width,
                    modifier = Modifier
                        .width(width)
                        .fillParentMaxHeight()
                        .clip(RoundedCornerShape(6.dp))
                        .clickable { onOpen(index) },
                    contentScale = ContentScale.Fit,
                    background = Color.Black,
                )
            }
        }
    }
}

/** Width over height, clamped so a panorama cannot take the whole row. */
private fun PhotoAsset.aspect(): Float {
    val w = width ?: 0
    val h = height ?: 0
    if (w <= 0 || h <= 0) return 1f
    return (w.toFloat() / h.toFloat()).coerceIn(0.55f, 2.2f)
}
