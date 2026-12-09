package top.luckysuxin.daytale.design

import androidx.compose.ui.unit.dp
import kotlin.math.exp

/**
 * The focus falloff of a horizontal reel: the frame nearest the viewport centre is
 * the subject, and everything else recedes by distance.
 *
 * The curve comes from `MomentStrip.swift` — a 700dp reach, with size and opacity
 * stopping at 58 % / 42 %, so a frame keeps shrinking as it travels instead of
 * parking one step behind the focus. It is shared by the featured film and the
 * moment's 时间线; two copies would let one reel light its frames differently from
 * the other.
 */
val SpotlightReach = 700.dp

/** The spotlight's scrim, on the same distance but a much shorter reach. */
val SpotlightScrimReach = 60.dp

private const val MIN_SCALE = 0.58f
private const val MIN_OPACITY = 0.42f
private const val SCRIM_MAX = 0.82f

private fun near(distance: Float, reach: Float): Float = exp(-distance / reach)

fun spotlightScale(distance: Float, reach: Float): Float =
    MIN_SCALE + (1f - MIN_SCALE) * near(distance, reach)

fun spotlightOpacity(distance: Float, reach: Float): Float =
    MIN_OPACITY + (1f - MIN_OPACITY) * near(distance, reach)

/**
 * Black scrim over an off-focus frame: the neighbour right beside the focus is
 * already deep behind the light, so the reel reads as one lit frame rather than
 * three equally bright photos. Capped so a neighbour stays recognisable.
 */
fun spotlightScrim(distance: Float, reach: Float): Float =
    if (distance <= 0f) 0f else SCRIM_MAX * (1f - exp(-distance / reach))
