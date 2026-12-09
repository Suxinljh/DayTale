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

    /** API 31–32, [Full] degraded at runtime, or glass switched off: capture and blur. */
    Frosted,

    /** API ≤ 30, or no backdrop available: plain gradient. */
    Flat,
}

/**
 * Picks the tier this build should render at.
 *
 * "Glass off" is not "no glass": it drops refraction and leans on a heavier blur
 * ([blurRadiusOrBoosted]), so the switch still buys something over the flat wash.
 * Only a platform that cannot blur at all falls all the way back to [Flat].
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
    val ceiling = when {
        sdkInt < 31 -> GlassTier.Flat
        sdkInt >= 33 && enabled -> GlassTier.Full
        else -> GlassTier.Frosted
    }
    // Both the platform ceiling and the runtime fallback cap quality, so the worse
    // (higher ordinal) of the two wins. Using the better one would let a fallback
    // recorded on a flagship lift a device that cannot render it.
    return degraded?.let { maxOf(ceiling, it) } ?: ceiling
}
