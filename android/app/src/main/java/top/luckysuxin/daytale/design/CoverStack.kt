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

/**
 * One tile of a cover stack. A moment can mix the two: photos taken now live in
 * MediaStore while older ones were restored from the server.
 */
sealed interface CoverImage {
    data class Remote(val url: String?) : CoverImage
    data class Local(val uri: String?, val file: String?) : CoverImage
}

/**
 * Three photos fanned like snapshots on a tray, matching the Web's
 * `CoverStack` (`src/components/ui/cover-stack.tsx`): the front photo is 46 % of
 * the frame, the two behind are 36 % and sit 9 % in from each edge, centred
 * slightly below the middle and turned 7° away.
 *
 * The tray is a quiet fill with no rim — on the Web the photos float on a 3.5 %
 * white wash, and the ring around each photo is what separates them. Sizes are
 * fractions of the frame's width, so the album wall, the timeline card and the
 * picker thumbnails all get the same silhouette.
 */
@Composable
fun CoverStack(
    sources: List<CoverImage?>,
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 16.dp,
) {
    BoxWithConstraints(
        modifier = modifier
            .clip(RoundedCornerShape(cornerRadius))
            // A 3.5 % wash is what the Web paints, but here it disappears into
            // paper-black and the photos looked pasted onto nothing; the card
            // surface reads as the tray the reference shows.
            .background(DayTaleColors.Card),
        contentAlignment = Alignment.Center,
    ) {
        val width = maxWidth
        // A square is the frame both callers give, but sizing off the short edge
        // keeps the fan inside a wide or tall tray instead of spilling out.
        val unit = minOf(width, maxHeight)
        val side = unit * 0.36f
        val front = unit * 0.46f
        // Centre of a back tile sits 27 % of the frame from the left edge, i.e.
        // 23 % left of centre; both start a touch below the middle.
        val spread = width * 0.23f
        val drop = maxHeight * 0.06f

        Tile(
            source = sources.getOrNull(1),
            size = side,
            radius = 9.dp,
            modifier = Modifier.offset(x = -spread, y = drop).rotate(-7f),
        )
        Tile(
            source = sources.getOrNull(2),
            size = side,
            radius = 9.dp,
            modifier = Modifier.offset(x = spread, y = drop).rotate(7f),
        )
        Tile(source = sources.getOrNull(0), size = front, radius = 9.dp)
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
                    .border(1.dp, DayTaleColors.Line, shape),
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
            // The Web rings each photo in white at 20 %; on paper-black that edge
            // is the only thing separating a dark photo from the tray.
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .border(1.5.dp, Color.White.copy(alpha = 0.20f), shape),
            )
        }
    }
}
