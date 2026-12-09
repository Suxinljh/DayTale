package top.luckysuxin.daytale.glass

import androidx.compose.runtime.Immutable
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Visual parameters of a glass surface. One style drives every tier, so switching
 * tiers (or a device falling back) never changes anything but the presence of blur
 * and refraction.
 *
 * The four `fill*` / `rim*` alphas are the legacy gradient values from `GlassDisc`;
 * [GlassTier.Flat] must keep reproducing them exactly.
 */
@Immutable
data class GlassSurfaceStyle(
    val fillTopAlpha: Float = 0.16f,
    val fillBottomAlpha: Float = 0.05f,
    val rimTopAlpha: Float = 0.20f,
    val rimBottomAlpha: Float = 0.06f,
    val rimWidth: Dp = 0.8.dp,
    val tintAlpha: Float = 0.06f,
    val blurRadius: Dp = 16.dp,
    val refractionHeight: Dp = 12.dp,
    val refractionAmount: Dp = 24.dp,
    val chromaticAberration: Boolean = true,
) {
    companion object {
        val Default = GlassSurfaceStyle()
    }
}
