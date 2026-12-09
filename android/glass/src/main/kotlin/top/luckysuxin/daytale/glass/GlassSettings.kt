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

    /** User setting: off drops refraction and frosts harder ([resolveGlassTier]). */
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

    /**
     * Ceiling the device itself imposes (today: a low-RAM phone), written once at
     * startup. Unlike [degradedTier] this is not a reaction to measured jank, and it
     * survives the user switch: turning glass back on cannot add memory.
     */
    var hardwareCap: GlassTier? by mutableStateOf(null)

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

    /**
     * The user just asked for glass again: drop the measurement verdict so the next
     * seconds are judged fresh. `agslFailed` survives — a driver that cannot compile
     * the shader is a fact, not a measurement.
     */
    fun forgetDegradation() {
        degradedTier = null
    }

    /** Records a hardware ceiling; never lowers one already recorded. */
    fun capForHardware(tier: GlassTier) {
        hardwareCap = maxOf(hardwareCap ?: tier, tier)
    }

    /** The refinement path failed: give up refraction for the rest of the process. */
    fun onRefractionFailure() {
        if (agslFailed) return
        agslFailed = true
        degradeTo(GlassTier.Frosted)
    }

    fun resolve(sdkInt: Int = Build.VERSION.SDK_INT): GlassTier {
        forcedTier?.let { return it }
        var tier = resolveGlassTier(sdkInt, enabled, degradedTier)
        hardwareCap?.let { tier = maxOf(tier, it) }
        // No AGSL means no lens, but blur still works: stop at Frosted, never Flat.
        if (agslFailed) tier = maxOf(tier, GlassTier.Frosted)
        return tier
    }
}
