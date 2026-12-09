package top.luckysuxin.daytale.glass

import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.layout.LayoutCoordinates

/**
 * Where one glass surface sits, in host coordinates.
 *
 * The host owns the single capture of the page; a patch is only the *geometry* it
 * clips that capture to. Keeping the capture single matters: the renderer here
 * replays a `RenderNode` at its own origin and ignores a canvas `translate`, so the
 * only alignment that works is recording the page once, unshifted, and clipping it
 * where each surface needs it.
 */
@Stable
class GlassPatch {

    var coordinates: LayoutCoordinates? = null

    /** The surface's outline; the host clips the capture with it. */
    var shape: Shape? = null

    /** Blur radius in pixels this surface asks for; the host blurs at the max. */
    var radiusPx: Float = 0f
}

/** Patches registered with the nearest [GlassBackdropHost]. */
@Stable
class GlassPatchRegistry {

    private val patches = mutableListOf<GlassPatch>()

    fun register(patch: GlassPatch) {
        if (patches.none { it === patch }) patches += patch
    }

    fun unregister(patch: GlassPatch) {
        patches.removeAll { it === patch }
    }

    internal fun forEach(block: (GlassPatch) -> Unit) {
        patches.forEach(block)
    }

    /** One blur per capture, so the host uses the heaviest radius anyone asked for. */
    internal fun maxRadiusPx(): Float = patches.maxOfOrNull { it.radiusPx } ?: 0f
}

/** Null when this subtree has no host; glass surfaces then fall back to [GlassTier.Flat]. */
val LocalGlassPatches = compositionLocalOf<GlassPatchRegistry?> { null }
