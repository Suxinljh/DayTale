package top.luckysuxin.daytale.glass

import org.junit.Assert.assertEquals
import org.junit.Test

class GlassTierTest {

    @Test
    fun `api 33 and up gets full`() {
        assertEquals(GlassTier.Full, resolveGlassTier(33, enabled = true))
        assertEquals(GlassTier.Full, resolveGlassTier(35, enabled = true))
    }

    @Test
    fun `api 31 and 32 get frosted only`() {
        assertEquals(GlassTier.Frosted, resolveGlassTier(31, enabled = true))
        assertEquals(GlassTier.Frosted, resolveGlassTier(32, enabled = true))
    }

    @Test
    fun `api 30 and below is flat`() {
        assertEquals(GlassTier.Flat, resolveGlassTier(30, enabled = true))
        assertEquals(GlassTier.Flat, resolveGlassTier(29, enabled = true))
    }

    @Test
    fun `setting off keeps the blur and drops only refraction`() {
        // "Off" means no bend, more frost — not the flat wash.
        assertEquals(GlassTier.Frosted, resolveGlassTier(35, enabled = false))
        assertEquals(GlassTier.Frosted, resolveGlassTier(31, enabled = false))
    }

    @Test
    fun `setting off still falls flat where nothing can blur`() {
        assertEquals(GlassTier.Flat, resolveGlassTier(30, enabled = false))
    }

    @Test
    fun `degraded tier caps a capable device`() {
        assertEquals(
            GlassTier.Frosted,
            resolveGlassTier(35, enabled = true, degraded = GlassTier.Frosted),
        )
        assertEquals(
            GlassTier.Flat,
            resolveGlassTier(35, enabled = true, degraded = GlassTier.Flat),
        )
    }

    @Test
    fun `degraded tier never lifts a weak device`() {
        assertEquals(
            GlassTier.Frosted,
            resolveGlassTier(32, enabled = true, degraded = GlassTier.Full),
        )
    }
}
