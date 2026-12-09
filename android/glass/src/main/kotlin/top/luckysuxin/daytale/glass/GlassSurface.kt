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
                        blur(style.blurRadius.toPx())
                        // A driver that cannot compile AGSL may also throw on the
                        // draw path; catch it, drop refraction for the process and
                        // keep the blur instead of crashing.
                        if (tier == GlassTier.Full && !GlassSettings.agslFailed) {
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
                    onDrawSurface = { drawRect(Color.White.copy(alpha = style.tintAlpha)) },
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
 * The pre-glass look: a translucent vertical wash plus a brighter rim. Kept
 * byte-for-byte compatible with the hand-written `GlassDisc` it replaces, because
 * this is what API ≤ 30 devices and the "glass off" setting actually see.
 */
private fun Modifier.flatGlass(shape: Shape, style: GlassSurfaceStyle): Modifier = this
    .clip(shape)
    .background(
        Brush.verticalGradient(
            listOf(
                Color.White.copy(alpha = style.fillTopAlpha),
                Color.White.copy(alpha = style.fillBottomAlpha),
            ),
        ),
    )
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
