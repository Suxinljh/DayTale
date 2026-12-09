package top.luckysuxin.daytale.glass

import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class GlassSurfaceStyleTest {

    @Test
    fun `enabled renders the style as written`() {
        for (style in listOf(GlassSurfaceStyle.Default, GlassSurfaceStyle.Compact)) {
            assertEquals(style.blurRadius, style.blurRadiusOrBoosted(true))
        }
    }

    @Test
    fun `off frosts harder instead of going flat`() {
        for (style in listOf(GlassSurfaceStyle.Default, GlassSurfaceStyle.Compact)) {
            assertEquals(
                style.blurRadius.value * 3.6f,
                style.blurRadiusOrBoosted(false).value,
                0.01f,
            )
        }
    }

    @Test
    fun `captured glass stays see-through, frost does not`() {
        val style = GlassSurfaceStyle.Default
        assertTrue(style.glassFillAlpha < style.fillAlpha)
        assertEquals(style.glassFillAlpha, style.fillAlphaFor(true))
        assertEquals(style.fillAlpha, style.fillAlphaFor(false))
        assertEquals(style.glassFillAlpha, GlassSurfaceStyle.Compact.fillAlphaFor(true))
    }

    @Test
    fun `fill is one flat tone, never a gradient`() {
        // A gradient fill draws its own fake light; the bend has to be the only cue.
        assertEquals(Color(0xFF8E8E93), GlassSurfaceStyle.Default.fillColor)
        assertTrue(GlassSurfaceStyle.Default.fillAlpha > 0f)
    }

    @Test
    fun `dock bends deeper than a disc but keeps its edge`() {
        val dock = GlassSurfaceStyle.Dock
        val disc = GlassSurfaceStyle.Compact
        assertEquals(disc.fillColor, dock.fillColor)
        assertEquals(disc.fillAlpha, dock.fillAlpha)
        assertEquals(disc.rimTopAlpha, dock.rimTopAlpha)
        assertEquals(disc.rimWidth, dock.rimWidth)
        // 72dp pill, same height/4 and height/2 ratio as the 44dp disc.
        assertTrue(dock.refractionHeight > disc.refractionHeight)
        assertTrue(dock.refractionAmount > disc.refractionAmount)
    }

    @Test
    fun `compact changes the bend and the frost but never the rim`() {
        val panel = GlassSurfaceStyle.Default
        val compact = GlassSurfaceStyle.Compact
        assertEquals(panel.rimTopAlpha, compact.rimTopAlpha)
        assertEquals(panel.rimBottomAlpha, compact.rimBottomAlpha)
        assertEquals(panel.rimWidth, compact.rimWidth)
        assertEquals(panel.fillColor, compact.fillColor)
        assertEquals(panel.fillAlpha, compact.fillAlpha)
        assertEquals(panel.fillColor, compact.fillColor)
        // A 44dp disc cannot absorb the panel's 12dp band and 24dp throw.
        assertTrue(compact.refractionHeight < panel.refractionHeight)
        assertTrue(compact.refractionAmount < panel.refractionAmount)
        assertTrue(compact.blurRadius < panel.blurRadius)
    }
}
