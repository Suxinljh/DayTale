package top.luckysuxin.daytale.glass

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GlassDegradationTest {

    @Test
    fun `tiers fall one step at a time and stop at flat`() {
        assertEquals(GlassTier.Frosted, nextTierBelow(GlassTier.Full))
        assertEquals(GlassTier.Flat, nextTierBelow(GlassTier.Frosted))
        assertEquals(null, nextTierBelow(GlassTier.Flat))
    }

    @Test
    fun `one bad window is not enough`() {
        assertFalse(
            shouldDegrade(
                windowJankRatio = 0.5f,
                badWindowStreak = 1,
                sawGlassInWindow = true,
                windowFrames = 300,
                msSinceLastDegrade = null,
                currentTier = GlassTier.Full,
            ),
        )
    }

    @Test
    fun `two bad windows are still not enough`() {
        // A page open costs one or two windows on any phone; a drop has to be
        // something the device keeps doing, not something a transition did.
        assertFalse(
            shouldDegrade(
                windowJankRatio = 0.5f,
                badWindowStreak = GLASS_BAD_WINDOW_STREAK - 1,
                sawGlassInWindow = true,
                windowFrames = 300,
                msSinceLastDegrade = null,
                currentTier = GlassTier.Full,
            ),
        )
    }

    @Test
    fun `a full streak of bad windows degrades`() {
        assertTrue(
            shouldDegrade(
                windowJankRatio = GLASS_JANK_RATIO * 2,
                badWindowStreak = GLASS_BAD_WINDOW_STREAK,
                sawGlassInWindow = true,
                windowFrames = 300,
                msSinceLastDegrade = null,
                currentTier = GlassTier.Full,
            ),
        )
    }

    @Test
    fun `exactly the threshold is still acceptable`() {
        // Strictly greater: a window that sits exactly on the threshold is not evidence.
        assertFalse(
            shouldDegrade(
                windowJankRatio = GLASS_JANK_RATIO,
                badWindowStreak = 99,
                sawGlassInWindow = true,
                windowFrames = 300,
                msSinceLastDegrade = null,
                currentTier = GlassTier.Full,
            ),
        )
    }

    @Test
    fun `jank without glass on screen never degrades`() {
        // A janky list somewhere else in the app must not cost the viewer its glass.
        assertFalse(
            shouldDegrade(
                windowJankRatio = 0.9f,
                badWindowStreak = 99,
                sawGlassInWindow = false,
                windowFrames = 300,
                msSinceLastDegrade = null,
                currentTier = GlassTier.Full,
            ),
        )
    }

    @Test
    fun `a nearly empty window is ignored`() {
        assertFalse(
            shouldDegrade(
                windowJankRatio = 0.9f,
                badWindowStreak = 99,
                sawGlassInWindow = true,
                windowFrames = GLASS_MIN_WINDOW_FRAMES - 1,
                msSinceLastDegrade = null,
                currentTier = GlassTier.Full,
            ),
        )
    }

    @Test
    fun `the cooldown blocks a second degradation`() {
        assertFalse(
            shouldDegrade(
                windowJankRatio = 0.9f,
                badWindowStreak = 99,
                sawGlassInWindow = true,
                windowFrames = 300,
                msSinceLastDegrade = GLASS_DEGRADE_COOLDOWN_MS - 1,
                currentTier = GlassTier.Full,
            ),
        )
        assertTrue(
            shouldDegrade(
                windowJankRatio = 0.9f,
                badWindowStreak = 99,
                sawGlassInWindow = true,
                windowFrames = 300,
                msSinceLastDegrade = GLASS_DEGRADE_COOLDOWN_MS,
                currentTier = GlassTier.Full,
            ),
        )
    }

    @Test
    fun `flat is never degraded further`() {
        assertFalse(
            shouldDegrade(
                windowJankRatio = 0.9f,
                badWindowStreak = 99,
                sawGlassInWindow = true,
                windowFrames = 300,
                msSinceLastDegrade = null,
                currentTier = GlassTier.Flat,
            ),
        )
    }
}
