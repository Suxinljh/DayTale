package top.luckysuxin.daytale.glass

/**
 * How a glass surface is rendered.
 *
 * Declared in quality order: [Full] is the richest, [Flat] the cheapest. The ordinal
 * is used to clamp a degraded tier against the platform ceiling, so never reorder
 * or add a value without updating [resolveGlassTier].
 */
enum class GlassTier {
    /** API 33+: backdrop capture, blur, AGSL refraction with dispersion. */
    Full,

    /** API 31–32, or [Full] degraded at runtime: capture, blur, analytic rim only. */
    Frosted,

    /** API ≤ 30, glass switched off, or no backdrop available: plain gradient. */
    Flat,
}

/**
 * Picks the tier this build should render at.
 *
 * @param sdkInt `Build.VERSION.SDK_INT` of the device.
 * @param enabled the user-facing "glass" setting.
 * @param degraded tier the runtime monitor has fallen back to, if any. Sticky.
 */
fun resolveGlassTier(
    sdkInt: Int,
    enabled: Boolean,
    degraded: GlassTier? = null,
): GlassTier {
    if (!enabled) return GlassTier.Flat
    val ceiling = when {
        sdkInt >= 33 -> GlassTier.Full
        sdkInt >= 31 -> GlassTier.Frosted
        else -> GlassTier.Flat
    }
    // Both the platform ceiling and the runtime fallback cap quality, so the worse
    // (higher ordinal) of the two wins. Using the better one would let a fallback
    // recorded on a flagship lift a device that cannot render it.
    return degraded?.let { maxOf(ceiling, it) } ?: ceiling
}
