package top.luckysuxin.daytale.glass

import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * Process-wide glass state.
 *
 * `enabled` is the user setting (its UI lands with the settings screen),
 * `degradedTier` is written by [GlassMonitor] and [GlassSettings.onRefractionFailure].
 * All of it is Compose state so a change re-renders every surface at once.
 */
object GlassSettings {

    /** User setting: off means every surface renders [GlassTier.Flat]. */
    var enabled: Boolean by mutableStateOf(true)

    /** Sticky runtime fallback, written by the frame-time monitor. */
    var degradedTier: GlassTier? by mutableStateOf(null)

    /** Debug-only override, wins over everything; kept null in release. */
    var forcedTier: GlassTier? by mutableStateOf(null)

    /**
     * AGSL could not compile the refraction shader, or it blew up mid-draw. Sticky
     * for the process: a driver that failed once will fail again, and retrying it
     * on every frame would be the crash we are trying to avoid.
     */
    var agslFailed: Boolean by mutableStateOf(false)

    /** Debug overlay (tier + frame budget); off unless a PoC build turns it on. */
    var debugOverlay: Boolean by mutableStateOf(false)

    /** How many glass surfaces are live right now; the monitor only judges windows with some. */
    var glassSurfacesOnScreen: Int by mutableStateOf(0)

    /**
     * Drops the tier, sticky and downwards only. Called by the monitor, so it can
     * never talk itself back up; a lower `degradedTier` is ignored on purpose.
     */
    fun degradeTo(tier: GlassTier) {
        if (!enabled) return
        val current = degradedTier
        val worse = if (current == null) tier else maxOf(current, tier)
        if (worse != current) degradedTier = worse
    }

    /** The refinement path failed: give up refraction for the rest of the process. */
    fun onRefractionFailure() {
        if (agslFailed) return
        agslFailed = true
        degradeTo(GlassTier.Frosted)
    }

    fun resolve(sdkInt: Int = Build.VERSION.SDK_INT): GlassTier {
        forcedTier?.let { return it }
        val tier = resolveGlassTier(sdkInt, enabled, degradedTier)
        // No AGSL means no lens, but blur still works: stop at Frosted, never Flat.
        return if (agslFailed) maxOf(tier, GlassTier.Frosted) else tier
    }
}
