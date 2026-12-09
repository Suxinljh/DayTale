package top.luckysuxin.daytale.glass

import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * Process-wide glass state.
 *
 * M1 only wires the plumbing: `enabled` is the user setting (its UI lands with the
 * settings screen) and `degradedTier` is written by the runtime monitor in M3.
 * Both are Compose state so a change re-renders every surface at once.
 */
object GlassSettings {

    /** User setting: off means every surface renders [GlassTier.Flat]. */
    var enabled: Boolean by mutableStateOf(true)

    /** Sticky runtime fallback, written by the frame-time monitor. */
    var degradedTier: GlassTier? by mutableStateOf(null)

    /** Debug-only override, wins over everything; kept null in release. */
    var forcedTier: GlassTier? by mutableStateOf(null)

    fun resolve(sdkInt: Int = Build.VERSION.SDK_INT): GlassTier {
        forcedTier?.let { return it }
        return resolveGlassTier(sdkInt, enabled, degradedTier)
    }
}
