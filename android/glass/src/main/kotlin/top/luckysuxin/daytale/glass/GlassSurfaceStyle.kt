package top.luckysuxin.daytale.glass

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Visual parameters of a glass surface. One style drives every tier, so switching
 * tiers (or a device falling back) never changes anything but the presence of blur
 * and refraction.
 *
 * The fill is a flat neutral grey at [fillAlpha], painted the same way whether or not
 * there is a backdrop underneath — a surface must not change tone when it gains or
 * loses capture. No vertical gradient. A gradient
 * made every disc read as "lit from above", which fights the refraction: the bend
 * is the thing that is supposed to say where the light is. The rim keeps its own
 * gradient (that is the highlight, not the background).
 */
@Immutable
data class GlassSurfaceStyle(
    val fillColor: Color = Color(0xFF8E8E93),
    /** Frosted veil: the no-capture look, and what "glass off" leans on. */
    val fillAlpha: Float = 0.16f,
    /**
     * Veil over a captured backdrop. Much lighter than [fillAlpha] on purpose: at
     * 16% the grey washes the backdrop into one tone and there is nothing left for
     * the lens to bend, which is why on/off looked identical on the dock.
     */
    val glassFillAlpha: Float = 0.06f,
    val rimTopAlpha: Float = 0.20f,
    val rimBottomAlpha: Float = 0.06f,
    val rimWidth: Dp = 0.8.dp,
    val blurRadius: Dp = 16.dp,
    val refractionHeight: Dp = 12.dp,
    val refractionAmount: Dp = 24.dp,
    val chromaticAberration: Boolean = true,
) {
    companion object {
        val Default = GlassSurfaceStyle()

        /**
         * 44dp discs and the dock pill — anything whose edge is short enough that the
         * panel numbers stop working.
         *
         * The lens numbers follow the upstream tutorial rather than taste: a 64dp bar
         * gets `lens(16.dp, 32.dp)` with `blur(4.dp)`, i.e. the band is a quarter of
         * the height and the throw half of it. A 44dp disc therefore wants 11dp / 22dp.
         * The blur has to stay in that same ratio — bending a 16dp-blurred backdrop
         * just moves smooth grey around, which is why the bend was invisible before.
         *
         * Fill and rim are deliberately identical to [Default]: only the bend and the
         * frost change, never the edge highlight or the panel tone.
         */
        val Compact = GlassSurfaceStyle(
            blurRadius = 5.dp,
            refractionHeight = 11.dp,
            refractionAmount = 22.dp,
        )

        /**
         * The 72dp dock pill. Same ratio as [Compact] (band = height/4, throw =
         * height/2), so the throw lands on the pill's radius — the most a capsule
         * can take before the outer ring folds through its own centre.
         *
         * The pill is 28dp taller than a disc, so the disc numbers only bend 15% of
         * its radius; that is why the dock read flatter than the buttons it holds.
         */
        val Dock = GlassSurfaceStyle(
            blurRadius = 6.dp,
            refractionHeight = 18.dp,
            refractionAmount = 36.dp,
        )
    }
}

/**
 * Frost added when the user switches glass off: refraction is gone, so the only
 * thing keeping the surface legible over busy content is a heavier blur. Closing
 * at 3.6x means a 5dp disc frosts at 18dp and the 6dp pill at 21.6dp — the two
 * states stop looking like the same material.
 */
private const val BlurBoostWhenOff = 3.6f

/** The veil a captured surface draws, given the user setting. */
fun GlassSurfaceStyle.fillAlphaFor(enabled: Boolean): Float =
    if (enabled) glassFillAlpha else fillAlpha

/** The blur this style actually renders at, given the user setting. */
fun GlassSurfaceStyle.blurRadiusOrBoosted(enabled: Boolean): Dp =
    if (enabled) blurRadius else blurRadius * BlurBoostWhenOff
