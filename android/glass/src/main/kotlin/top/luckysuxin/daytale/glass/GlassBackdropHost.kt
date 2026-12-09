package top.luckysuxin.daytale.glass

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import top.luckysuxin.daytale.glass.backdrop.Backdrop
import top.luckysuxin.daytale.glass.backdrop.backdrops.layerBackdrop
import top.luckysuxin.daytale.glass.backdrop.backdrops.rememberLayerBackdrop

/** Backdrop recorded by the nearest [GlassBackdropHost]; null means "no glass here". */
val LocalGlassBackdrop = staticCompositionLocalOf<Backdrop?> { null }

/** Tier in effect for this subtree. Defaults to [GlassTier.Flat] so a surface outside a host still renders. */
val LocalGlassTier = compositionLocalOf { GlassTier.Flat }

/**
 * Records [backdropContent] into a [androidx.compose.ui.graphics.layer.GraphicsLayer]
 * and exposes it to the glass surfaces drawn in [content].
 *
 * The two slots are deliberate: only [backdropContent] is captured, so a glass
 * surface in [content] can never end up refracting itself. Put the scrolling
 * content in [backdropContent] and the chrome that floats above it in [content].
 *
 * One host per screen. Every glass surface under it shares the same capture, which
 * is what keeps multiple chips from each paying for a full-screen copy.
 */
@Composable
fun GlassBackdropHost(
    modifier: Modifier = Modifier,
    tier: GlassTier = GlassSettings.resolve(),
    backdropContent: @Composable BoxScope.() -> Unit,
    content: @Composable BoxScope.() -> Unit,
) {
    val backdrop = rememberLayerBackdrop()
    Box(modifier) {
        // At Flat nothing can consume the capture, so don't pay for it: the capture
        // is a full-screen layer record on every frame, which is exactly the cost a
        // weak device is being spared. The tree stays the same shape either way.
        Box(
            Modifier
                .matchParentSize()
                .then(if (tier == GlassTier.Flat) Modifier else Modifier.layerBackdrop(backdrop)),
        ) {
            backdropContent()
        }
        CompositionLocalProvider(
            LocalGlassBackdrop provides backdrop,
            LocalGlassTier provides tier,
        ) {
            Box(Modifier.matchParentSize()) {
                content()
            }
        }
    }
}
