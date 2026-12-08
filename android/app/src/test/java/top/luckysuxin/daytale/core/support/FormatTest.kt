package top.luckysuxin.daytale.core.support

import org.junit.Assert.assertEquals
import org.junit.Test

/** The settings, backup and info panels all print through these. */
class FormatTest {

    @Test
    fun bytes_uses_whole_bytes_below_a_kilobyte() {
        assertEquals("0 B", Format.bytes(0))
        assertEquals("0 B", Format.bytes(-4))
        assertEquals("512 B", Format.bytes(512))
        assertEquals("1023 B", Format.bytes(1023))
    }

    @Test
    fun bytes_scales_and_keeps_one_decimal() {
        assertEquals("1.0 KB", Format.bytes(1024))
        assertEquals("1.5 KB", Format.bytes(1536))
        assertEquals("2.5 MB", Format.bytes(2_621_440))
        assertEquals("1.0 GB", Format.bytes(1024L * 1024 * 1024))
    }

    @Test
    fun exifDate_turns_colons_into_a_readable_day() {
        assertEquals("2024-05-01 12:00", Format.exifDate("2024:05:01 12:00:00"))
    }

    @Test
    fun exifDate_leaves_odd_input_alone() {
        assertEquals("2024-05-01", Format.exifDate("2024-05-01"))
    }
}
