package top.luckysuxin.daytale.glass

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import top.luckysuxin.daytale.glass.backdrop.backdrops.LayerBackdrop

/**
 * A glass-shaped box.
 *
 * Renders at [tier] using [style]. [GlassTier.Full] and [GlassTier.Frosted] need a
 * [GlassBackdropHost] ancestor; without one they silently fall back to
 * [GlassTier.Flat], so a surface can be dropped anywhere without crashing.
 *
 * The frost is a [GlassPatch]: the host records the page underneath into a layer that
 * is clipped to this surface and shifted so that layer's origin *is* this surface's
 * origin; the surface then replays it untouched. See [GlassPatch] for why both the
 * shift and the `RenderEffect` have to be applied at record time.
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
    val backdrop = LocalGlassBackdrop.current as? LayerBackdrop
    val patches = LocalGlassPatches.current
    val live = tier != GlassTier.Flat && backdrop != null && patches != null

    val density = LocalDensity.current
    val patch = remember { GlassPatch() }
    patch.shape = shape

    // Tells GlassMonitor whether any glass was on screen during a frame window;
    // without it a janky screen that never shows glass would cost the others theirs.
    DisposableEffect(live) {
        if (live) GlassSettings.glassSurfacesOnScreen++
        onDispose { if (live) GlassSettings.glassSurfacesOnScreen-- }
    }
    DisposableEffect(live, patches, patch) {
        if (live && patches != null) patches.register(patch)
        onDispose { patches?.unregister(patch) }
    }
    // The blur radius follows the user setting, which can flip without this
    // composable being recomposed by anything else.
    SideEffect {
        patch.radiusPx = with(density) {
            style.blurRadiusOrBoosted(GlassSettings.enabled).toPx()
        }
    }

    val rim = Brush.verticalGradient(
        listOf(
            Color.White.copy(alpha = style.rimTopAlpha),
            Color.White.copy(alpha = style.rimBottomAlpha),
        ),
    )

    Box(
        modifier = modifier
            .onGloballyPositioned { patch.coordinates = it }
            .clip(shape),
        contentAlignment = contentAlignment,
    ) {
        if (live) {
            // The frost itself is painted by the host, under this veil and these icons.
            // Lighter than the no-capture veil: a captured surface has to stay
            // see-through, otherwise the frost has nothing to show through it.
            Box(
                Modifier
                    .matchParentSize()
                    .background(
                        style.fillColor.copy(alpha = style.fillAlphaFor(GlassSettings.enabled)),
                    ),
            )
            Box(Modifier.matchParentSize().border(style.rimWidth, rim, shape))
        } else {
            Box(
                Modifier
                    .matchParentSize()
                    .background(style.fillColor.copy(alpha = style.fillAlpha))
                    .border(style.rimWidth, rim, shape),
            )
        }
        content()
    }
}
