package top.luckysuxin.daytale.feature.featured

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.foundation.gestures.snapping.SnapLayoutInfoProvider
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.exp
import top.luckysuxin.daytale.design.CoverImage
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.LocalPhoto
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.design.RemotePhoto

/** One frame of the strip; either a local record or a cloud row. */
data class StripMoment(
    val id: String,
    val title: String,
    val eventDate: String,
    val photoCount: Int,
    val cover: CoverImage?,
    val coverAssetId: String? = null,
    val coverWidth: Int? = null,
    val coverHeight: Int? = null,
)

/**
 * The film strip (`FilmReel.swift`, Web Animation-PRD §12).
 *
 * The frame in the middle is the subject: scale and opacity fall off with
 * distance from the viewport centre, the side edges fade to black, and a fling
 * always lands a frame in focus rather than between two. The insert slot is a
 * real item in the list, not an overlay, so the reel scrolls it into focus the
 * same way it scrolls a moment.
 */
@Composable
fun FilmStrip(
    moments: List<StripMoment>,
    focusedId: String?,
    onFocusChange: (String) -> Unit,
    height: Dp,
    modifier: Modifier = Modifier,
    onOpen: (StripMoment) -> Unit = {},
    insertAfterId: String? = null,
    slotContentVisible: Boolean = false,
    scrollEnabled: Boolean = true,
    onSlotBounds: (Rect) -> Unit = {},
    onSlotTap: () -> Unit = {},
    onReachEnd: () -> Unit = {},
) {
    if (moments.isEmpty() && insertAfterId == null) return

    BoxWithConstraints(modifier = modifier.fillMaxWidth().height(height)) {
        val viewport = constraints.maxWidth.toFloat()
        val density = LocalDensity.current
        val heightPx = with(density) { height.toPx() }
        val state = rememberLazyListState()
        val fling = rememberSnapFlingBehavior(
            SnapLayoutInfoProvider(state, SnapPosition.Center),
        )

        val frameWidths = remember(moments, viewport, heightPx) {
            moments.map { frameWidth(it, viewport, heightPx) }
        }
        val slotWidth = heightPx * SLOT_RATIO
        val firstWidth = frameWidths.firstOrNull() ?: slotWidth
        val lastWidth = when {
            insertAfterId != null -> slotWidth
            frameWidths.isNotEmpty() -> frameWidths.last()
            else -> slotWidth
        }
        // Half the leftover on each side parks the first (and last) frame in the
        // middle without needing a corrective scroll — the same resting place the
        // iOS reel gets from its centred content insets. A reel shorter than the
        // viewport cannot scroll, and Compose collapses that padding, so it is
        // centred as a row instead (one moment would otherwise sit at the edge).
        val gap = with(density) { 10.dp.toPx() }
        val contentWidth = frameWidths.sum() +
            gap * (frameWidths.size - 1).coerceAtLeast(0) +
            if (insertAfterId != null) slotWidth + gap else 0f
        val fits = contentWidth <= viewport
        val padding = PaddingValues(
            start = with(density) {
                (if (fits) 0f else (viewport - firstWidth) / 2f).coerceAtLeast(0f).toDp()
            },
            end = with(density) {
                (if (fits) 0f else (viewport - lastWidth) / 2f).coerceAtLeast(0f).toDp()
            },
        )

        val layoutInfo by remember { derivedStateOf { state.layoutInfo } }
        val viewportCenter by remember {
            derivedStateOf {
                (state.layoutInfo.viewportStartOffset + state.layoutInfo.viewportEndOffset) / 2f
            }
        }
        // Distance from the middle, in pixels, for the visible window only: the
        // reel reads scale, opacity and scrim off this one number, as the iOS
        // film does, so a frame cannot be out of step with its own shadow.
        val distances by remember {
            derivedStateOf {
                val center = (layoutInfo.viewportStartOffset + layoutInfo.viewportEndOffset) / 2f
                layoutInfo.visibleItemsInfo.associate { info ->
                    info.key to abs(info.offset + info.size / 2f - center)
                }
            }
        }
        val reachPx = with(density) { REACH.toPx() }
        val scrimReachPx = with(density) { SCRIM_REACH.toPx() }
        val focusedKey by remember {
            derivedStateOf {
                val nearest = layoutInfo.visibleItemsInfo.minByOrNull { info ->
                    abs(info.offset + info.size / 2f - viewportCenter)
                } ?: return@derivedStateOf null
                (nearest.key as? String)?.removePrefix(SLOT_PREFIX)
            }
        }
        val atEnd by remember {
            derivedStateOf {
                val last = layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: return@derivedStateOf false
                val count = moments.size + if (insertAfterId != null) 1 else 0
                last >= count - 2
            }
        }
        val latestFocus by rememberUpdatedState(onFocusChange)

        LaunchedEffect(focusedKey) {
            val key = focusedKey ?: return@LaunchedEffect
            // Scrubbing crosses cards in tens of milliseconds; one tick per
            // landing keeps the haptic a confirmation, not a rattle.
            kotlinx.coroutines.delay(80)
            latestFocus(key)
        }

        // Keep the reel on the moment the page says it is showing, unless the
        // user's own finger is the one moving it.
        LaunchedEffect(focusedId, moments.size, insertAfterId) {
            val id = focusedId ?: return@LaunchedEffect
            if (insertAfterId != null) return@LaunchedEffect
            if (state.isScrollInProgress) return@LaunchedEffect
            if (focusedKey == id) return@LaunchedEffect
            val index = moments.indexOfFirst { it.id == id }
            if (index == 0) {
                // The content inset already centres the first frame; running the
                // corrective scroll would consume it and pin the frame to the
                // edge. Only reset when the reel had wandered away from it.
                if (state.firstVisibleItemIndex > 0 || state.firstVisibleItemScrollOffset > 0) {
                    state.animateScrollToItem(0)
                }
            } else if (index > 0) {
                centerItem(state, index)
            }
        }

        // Opening the slot: scroll it into the middle before the flight starts.
        LaunchedEffect(insertAfterId) {
            val anchor = insertAfterId ?: return@LaunchedEffect
            val index = moments.indexOfFirst { it.id == anchor }
            if (index >= 0) centerItem(state, index + 1)
        }

        LaunchedEffect(atEnd, moments.size) {
            if (atEnd) onReachEnd()
        }

        LazyRow(
            state = state,
            modifier = Modifier.fillMaxSize(),
            contentPadding = padding,
            horizontalArrangement = if (fits) {
                Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally)
            } else {
                Arrangement.spacedBy(10.dp)
            },
            // Frames carry their own height (a landscape cover is shorter than a
            // portrait one), so the row centres them on a shared middle line
            // instead of hanging them all from the top.
            verticalAlignment = Alignment.CenterVertically,
            flingBehavior = fling,
            userScrollEnabled = scrollEnabled,
        ) {
            items(
                count = moments.size,
                key = { moments[it].id },
                contentType = { "frame" },
            ) { index ->
                val moment = moments[index]
                val width = frameWidths.getOrElse(index) { heightPx * 0.75f }
                val distance = distances[moment.id] ?: heightPx
                // One height for every frame, as on iOS: the width carries the
                // cover's shape, so a portrait and a landscape still share the
                // film's centre line instead of one hanging lower than the other.
                val frameHeight = heightPx

                Box(
                    modifier = Modifier
                        .width(with(density) { width.toDp() })
                        .height(with(density) { frameHeight.toDp() })
                        .graphicsLayer {
                            val scale = scaleAt(distance, reachPx)
                            scaleX = scale
                            scaleY = scale
                            alpha = opacityAt(distance, reachPx)
                        }
                        .clip(RoundedCornerShape(16.dp))
                        .background(DayTaleColors.Raised)
                        // The frame itself is the way into the moment, as on iOS;
                        // the 查看 button was the only route before.
                        .clickable { onOpen(moment) },
                ) {
                    when (val cover = moment.cover) {
                        is CoverImage.Local -> LocalPhoto(
                            uri = cover.uri,
                            localFile = cover.file,
                            width = with(density) { width.toDp() },
                            modifier = Modifier.fillMaxSize(),
                        )
                        is CoverImage.Remote -> RemotePhoto(
                            url = cover.url,
                            width = with(density) { width.toDp() },
                            assetId = moment.coverAssetId,
                            modifier = Modifier.fillMaxSize(),
                        )
                        null -> Unit
                    }
                    // Off-focus frames darken hard, as on iOS: the reel reads as
                    // one lit frame with the rest of the film behind it, not as
                    // three equally bright photos. Capped so a neighbour is still
                    // recognisable.
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Color.Black.copy(alpha = scrimAt(distance, scrimReachPx)),
                            ),
                    )
                }
            }

            if (insertAfterId != null) {
                val slotKey = SLOT_PREFIX + insertAfterId
                item(key = slotKey, contentType = "slot") {
                    Box(
                        modifier = Modifier
                            .width(with(density) { slotWidth.toDp() })
                            .height(with(density) { (heightPx * 0.92f).toDp() })
                            .graphicsLayer {
                                val distance = distances[slotKey] ?: heightPx
                                val scale = scaleAt(distance, reachPx)
                                scaleX = scale
                                scaleY = scale
                                alpha = opacityAt(distance, reachPx)
                            }
                            .clip(RoundedCornerShape(16.dp))
                            .background(DayTaleColors.Raised.copy(alpha = 0.55f))
                            .border(1.dp, DayTaleColors.Line, RoundedCornerShape(16.dp))
                            .onGloballyPositioned { coordinates ->
                                onSlotBounds(coordinates.boundsInWindow())
                            }
                            .then(
                                if (slotContentVisible) {
                                    Modifier.clickable(
                                        interactionSource = remember { MutableInteractionSource() },
                                        indication = null,
                                        onClick = onSlotTap,
                                    )
                                } else {
                                    Modifier
                                },
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (slotContentVisible) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                AddGlyph(glyphSize = 18.dp)
                                Text(
                                    "在此添加瞬间",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = DayTaleColors.Ink,
                                )
                                Text(
                                    "选好照片后返回这里",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = DayTaleColors.Muted,
                                )
                            }
                        }
                    }
                }
            }
        }

    }
}

private suspend fun centerItem(state: LazyListState, index: Int) {
    state.animateScrollToItem(index)
    val info = state.layoutInfo.visibleItemsInfo.firstOrNull { it.index == index }
        ?: return
    val viewportCenter =
        (state.layoutInfo.viewportStartOffset + state.layoutInfo.viewportEndOffset) / 2f
    val delta = info.offset + info.size / 2f - viewportCenter
    if (abs(delta) > 1f) state.animateScrollBy(delta)
}

/**
 * The depth curve from `MomentStrip.swift`: distance decays exponentially with a
 * 700pt reach, and size and opacity stop at 58 % / 42 %. A frame therefore keeps
 * receding as it travels instead of parking one step behind the focus.
 */
private val REACH = 700.dp
private val SCRIM_REACH = 60.dp
private const val MIN_SCALE = 0.58f
private const val MIN_OPACITY = 0.42f
private const val SCRIM_MAX = 0.82f

private fun near(distance: Float, reach: Float): Float = exp(-distance / reach)

private fun scaleAt(distance: Float, reach: Float): Float =
    MIN_SCALE + (1f - MIN_SCALE) * near(distance, reach)

private fun opacityAt(distance: Float, reach: Float): Float =
    MIN_OPACITY + (1f - MIN_OPACITY) * near(distance, reach)

/**
 * The spotlight's black scrim, on the same distance but a much shorter reach than
 * the falloff, so the neighbour right beside the focus is already deep behind the
 * light rather than merely one step back.
 */
private fun scrimAt(distance: Float, reach: Float): Float =
    if (distance <= 0f) 0f else SCRIM_MAX * (1f - exp(-distance / reach))

private fun StripMoment.ratio(): Float =
    if (coverWidth != null && coverHeight != null && coverHeight > 0) {
        (coverWidth.toFloat() / coverHeight).coerceIn(0.45f, 2.4f)
    } else {
        0.75f
    }

private fun frameWidth(moment: StripMoment, viewport: Float, heightPx: Float): Float {
    val ratio = moment.ratio()
    return if (ratio >= 1f) {
        minOf(heightPx * ratio, viewport * 0.72f)
    } else {
        minOf(heightPx * ratio, viewport * 0.62f)
    }.coerceAtLeast(heightPx * 0.42f)
}

/** The 添加 plus, filled like the rest of the icon set — no hairline outline. */
@Composable
fun AddGlyph(modifier: Modifier = Modifier, glyphSize: Dp = 18.dp, color: Color = DayTaleColors.Ink) {
    Icon(
        imageVector = PhosphorIcons.PlusFill,
        contentDescription = null,
        tint = color,
        modifier = modifier.size(glyphSize),
    )
}

/** The 查看 eye, filled: the outlined eye read as a drawn ring, not a glyph. */
@Composable
fun EyeGlyph(modifier: Modifier = Modifier, glyphSize: Dp = 20.dp, color: Color = DayTaleColors.Ink) {
    Icon(
        imageVector = PhosphorIcons.EyeFill,
        contentDescription = null,
        tint = color,
        modifier = modifier.size(glyphSize),
    )
}

private const val SLOT_PREFIX = "slot:"
private const val SLOT_RATIO = 0.72f
