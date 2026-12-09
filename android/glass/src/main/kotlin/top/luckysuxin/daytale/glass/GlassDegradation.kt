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
 * Jank above this share of a window counts as a bad window.
 *
 * 10%, not the 1% the budget asks for. A page open — photo decode plus the dialog
 * animation — measures 17-30% for one or two windows even on a flagship, and glass
 * costs nothing there: it is the transition, not the effect. Judging at 1% or 5%
 * degraded a Dimensity 9300+ on the second navigation.
 */
internal const val GLASS_JANK_RATIO = 0.10f

/**
 * Bad windows needed in a row before the drop. Three windows is roughly three
 * seconds of sustained jank, which a transition cannot fake — it only has the
 * screen for one or two — while a device that genuinely cannot hold the effect
 * produces them for as long as the user keeps scrolling.
 */
internal const val GLASS_BAD_WINDOW_STREAK = 3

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
 * A streak of bad windows is required, and every one of them must have had glass
 * on screen: opening a page is janky on any phone but shows nothing for the drop to
 * buy, and a landing once cost is permanent until the process restarts.
 *
 * @param windowJankRatio jank share of the window that just closed.
 * @param badWindowStreak consecutive bad windows ending with this one.
 * @param sawGlassInWindow whether any glass surface was visible during the window.
 * @param windowFrames frames the closing window saw; short windows are ignored.
 * @param msSinceLastDegrade null when nothing has been degraded yet this process.
 */
internal fun shouldDegrade(
    windowJankRatio: Float,
    badWindowStreak: Int,
    sawGlassInWindow: Boolean,
    windowFrames: Int,
    msSinceLastDegrade: Long?,
    currentTier: GlassTier,
): Boolean {
    if (!sawGlassInWindow) return false
    if (windowFrames < GLASS_MIN_WINDOW_FRAMES) return false
    if (currentTier == GlassTier.Flat) return false
    if (msSinceLastDegrade != null && msSinceLastDegrade < GLASS_DEGRADE_COOLDOWN_MS) return false
    return windowJankRatio > GLASS_JANK_RATIO && badWindowStreak >= GLASS_BAD_WINDOW_STREAK
}
