package top.luckysuxin.daytale.design

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min

/**
 * One tile of a cover stack. A moment can mix the two: photos taken now live in
 * MediaStore while older ones were restored from the server.
 */
sealed interface CoverImage {
    data class Remote(val url: String?) : CoverImage
    data class Local(val uri: String?, val file: String?) : CoverImage
}

/**
 * Three photos fanned like snapshots on a tray (`CoverStack.swift`, which in
 * turn follows the Web). Every size is a fraction of the frame's short side, so
 * the same numbers work for the album wall, the timeline card and the picker
 * thumbnails; the tiles are clipped by the tray instead of bleeding past it.
 */
@Composable
fun CoverStack(
    sources: List<CoverImage?>,
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 20.dp,
) {
    BoxWithConstraints(
        modifier = modifier
            .clip(RoundedCornerShape(cornerRadius))
            .background(DayTaleColors.Card)
            .border(0.8.dp, DayTaleColors.CardEdge, RoundedCornerShape(cornerRadius)),
        contentAlignment = Alignment.Center,
    ) {
        val side = min(maxWidth, maxHeight)
        // The covers carry the card: at 46 % of the frame the album grid read as
        // an empty grey square. They now fill most of it, so the photo is the
        // tile and the tray is only the mat around it.
        val behind = side * 0.62f
        val front = side * 0.82f
        // Centre of each back card sits 23 % of the frame off-centre and a touch
        // below the middle, as on iOS.
        val spread = side * 0.15f
        val drop = side * 0.05f
        val tileRadius = side * 0.035f

        Tile(
            source = sources.getOrNull(1),
            size = behind,
            radius = tileRadius,
            modifier = Modifier
                .offset(x = -spread, y = drop)
                .rotate(-7f),
        )
        Tile(
            source = sources.getOrNull(2),
            size = behind,
            radius = tileRadius,
            modifier = Modifier
                .offset(x = spread, y = drop)
                .rotate(7f),
        )
        Tile(source = sources.getOrNull(0), size = front, radius = tileRadius)
    }
}

/** A missing slot borrows the tray's own surface, so it reads as an empty photo. */
@Composable
private fun Tile(
    source: CoverImage?,
    size: Dp,
    radius: Dp,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(radius)
    Box(
        modifier = modifier
            .size(size)
            .clip(shape),
    ) {
        if (source == null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(DayTaleColors.Raised)
                    .border(2.dp, DayTaleColors.Line, shape),
            )
        } else {
            when (source) {
                is CoverImage.Remote -> RemotePhoto(
                    url = source.url,
                    width = size,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop,
                )
                is CoverImage.Local -> LocalPhoto(
                    uri = source.uri,
                    localFile = source.file,
                    width = size,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop,
                )
            }
            // The hairline is what separates a photo from the tray.
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .border(2.dp, Color.White.copy(alpha = 0.22f), shape),
            )
        }
    }
}
