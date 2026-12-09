package top.luckysuxin.daytale.glass

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import top.luckysuxin.daytale.glass.backdrop.drawBackdrop
import top.luckysuxin.daytale.glass.backdrop.effects.blur
import top.luckysuxin.daytale.glass.backdrop.effects.lens
import top.luckysuxin.daytale.glass.backdrop.effects.vibrancy
import top.luckysuxin.daytale.glass.backdrop.highlight.Highlight

/**
 * A glass-shaped box.
 *
 * Renders at [tier] using [style]. [GlassTier.Full] and [GlassTier.Frosted] need a
 * [GlassBackdropHost] ancestor; without one they silently fall back to
 * [GlassTier.Flat], so a surface can be dropped anywhere without crashing.
 *
 * Callers keep their own `clickable` / layout modifiers; this only paints.
 */
@Composable
fun GlassSurface(
    shape: Shape,
    modifier: Modifier = Modifier,
    tier: GlassTier = LocalGlassTier.current,
    style: GlassSurfaceStyle = GlassSurfaceStyle.Default,
    contentAlignment: Alignment = Alignment.Center,
    content: @Composable BoxScope.() -> Unit,
) {
    val backdrop = LocalGlassBackdrop.current
    val live = tier != GlassTier.Flat && backdrop != null

    // Tells GlassMonitor whether any glass was on screen during a frame window;
    // without it a janky screen that never shows glass would cost the others theirs.
    DisposableEffect(live) {
        if (live) GlassSettings.glassSurfacesOnScreen++
        onDispose { if (live) GlassSettings.glassSurfacesOnScreen-- }
    }

    Box(
        modifier = modifier.then(
            if (live) {
                Modifier.drawBackdrop(
                    backdrop = backdrop,
                    shape = { shape },
                    effects = {
                        vibrancy()
                        // Off means "no bend, more frost": the switch trades refraction
                        // for a heavier blur instead of dropping to the flat wash.
                        blur(style.blurRadiusOrBoosted(GlassSettings.enabled).toPx())
                        // A driver that cannot compile AGSL may also throw on the
                        // draw path; catch it, drop refraction for the process and
                        // keep the blur instead of crashing.
                        if (tier == GlassTier.Full && GlassSettings.enabled && !GlassSettings.agslFailed) {
                            runCatching {
                                lens(
                                    refractionHeight = style.refractionHeight.toPx(),
                                    refractionAmount = style.refractionAmount.toPx(),
                                    chromaticAberration = style.chromaticAberration,
                                )
                            }.onFailure { GlassSettings.onRefractionFailure() }
                        }
                    },
                    highlight = { Highlight.Default },
                    shadow = null,
                    // Lighter than the no-capture veil: a captured surface has to stay
                    // see-through, otherwise the bend has nothing to bend.
                    onDrawSurface = {
                        drawRect(style.fillColor.copy(alpha = style.fillAlphaFor(GlassSettings.enabled)))
                    },
                )
            } else {
                Modifier.flatGlass(shape, style)
            },
        ),
        contentAlignment = contentAlignment,
        content = content,
    )
}

/**
 * The no-capture look: one flat grey wash plus the rim highlight. This is what
 * API ≤ 30 devices see, and what a surface with no backdrop falls back to.
 *
 * The fill is a single colour on purpose — a vertical gradient would draw its own
 * fake light and there is no refraction here to agree with it.
 */
private fun Modifier.flatGlass(shape: Shape, style: GlassSurfaceStyle): Modifier = this
    .clip(shape)
    .background(style.fillColor.copy(alpha = style.fillAlpha))
    .border(
        width = style.rimWidth,
        brush = Brush.verticalGradient(
            listOf(
                Color.White.copy(alpha = style.rimTopAlpha),
                Color.White.copy(alpha = style.rimBottomAlpha),
            ),
        ),
        shape = shape,
    )
