package top.luckysuxin.daytale.glass

/**
 * The thresholds that decide whether a device keeps its glass.
 *
 * Kept as pure functions so the policy can be tested without a device: the
 * monitor supplies the numbers, this file decides.
 */

/** A frame is late when it misses a 60fps deadline, whatever the panel's own rate. */
internal const val GLASS_JANK_BUDGET_NANOS = 16_666_667L

/**
 * Jank above this share of a window is "too much" on its own.
 *
 * 5%, not the 1% the budget asks for: 1% is three frames in five seconds, and a
 * real page open (photo decode + dialog animation) measures 30%+ for a single
 * window on a flagship. Judging at 1% would degrade almost every launch, which is
 * how a feature ends up permanently off on hardware that could run it.
 */
internal const val GLASS_JANK_RATIO = 0.05f

/** Windows shorter than this are noise (an orientation change, a single frame). */
internal const val GLASS_MIN_WINDOW_FRAMES = 30

/** After a downgrade, give the device ten minutes before judging it again. */
internal const val GLASS_DEGRADE_COOLDOWN_MS = 10 * 60 * 1000L

/** The next weaker tier, or null at the bottom. */
internal fun nextTierBelow(tier: GlassTier): GlassTier? = when (tier) {
    GlassTier.Full -> GlassTier.Frosted
    GlassTier.Frosted -> GlassTier.Flat
    GlassTier.Flat -> null
}

/**
 * True when the current tier should drop one step.
 *
 * Two consecutive bad windows are required because a single window can be ruined
 * by something unrelated (a photo decoding, the keyboard opening), and **both**
 * must have had glass on screen: otherwise startup jank plus a heavy page open
 * would cost the tier before glass ever had a chance.
 *
 * @param windowJankRatio jank share of the window that just closed.
 * @param previousWindowJankRatio jank share of the window before it; negative
 *   means "no previous window", which never degrades on its own.
 * @param sawGlassInWindow whether any glass surface was visible during the window.
 * @param previousWindowSawGlass whether the window before it had glass.
 * @param windowFrames frames the closing window saw; short windows are ignored.
 * @param msSinceLastDegrade null when nothing has been degraded yet this process.
 */
internal fun shouldDegrade(
    windowJankRatio: Float,
    previousWindowJankRatio: Float,
    sawGlassInWindow: Boolean,
    previousWindowSawGlass: Boolean,
    windowFrames: Int,
    msSinceLastDegrade: Long?,
    currentTier: GlassTier,
): Boolean {
    if (!sawGlassInWindow) return false
    if (!previousWindowSawGlass) return false
    if (windowFrames < GLASS_MIN_WINDOW_FRAMES) return false
    if (currentTier == GlassTier.Flat) return false
    if (msSinceLastDegrade != null && msSinceLastDegrade < GLASS_DEGRADE_COOLDOWN_MS) return false
    if (previousWindowJankRatio < 0f) return false
    return windowJankRatio > GLASS_JANK_RATIO && previousWindowJankRatio > GLASS_JANK_RATIO
}
