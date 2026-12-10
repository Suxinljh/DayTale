package top.luckysuxin.daytale.core.support

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mirrors `shared/schemas/text.test.ts`: one budget for all three clients. */
class TextLimitTest {

    @Test
    fun wide_characters_cost_two_units() {
        assertEquals(2, TextLimit.unitsIn("瞬"))
        assertEquals(18, TextLimit.unitsIn("和小林在老街的下午"))
        assertEquals(2, TextLimit.unitsIn("ab"))
    }

    @Test
    fun a_surrogate_pair_is_one_character() {
        assertEquals(2, TextLimit.unitsIn("🌊"))
    }

    @Test
    fun title_is_clipped_to_eight_chinese_characters() {
        val title = "和小林在老街的下午"
        assertEquals("和小林在老街的下", TextLimit.truncate(title, TextLimit.titleUnits))
        assertFalse(TextLimit.fits(title, TextLimit.titleUnits))
        assertTrue(TextLimit.fits(TextLimit.truncate(title, TextLimit.titleUnits), 16))
    }

    @Test
    fun truncation_never_halves_an_emoji() {
        val clipped = TextLimit.truncate("abcd🌊🌊", 6)
        assertEquals("abcd🌊", clipped)
    }

    @Test
    fun text_within_budget_is_untouched() {
        assertEquals("ab", TextLimit.truncate("ab", TextLimit.titleUnits))
        assertEquals(0, TextLimit.unitsIn(""))
    }
}
