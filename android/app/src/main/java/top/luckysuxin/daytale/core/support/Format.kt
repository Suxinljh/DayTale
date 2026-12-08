package top.luckysuxin.daytale.core.support

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Display formatting shared by settings, the backup sheet and the photo info
 * panel (`Format.swift`). Kept out of composables so it is plain, testable
 * Kotlin.
 */
object Format {

    fun bytes(value: Long): String {
        if (value <= 0) return "0 B"
        val units = listOf("B", "KB", "MB", "GB", "TB")
        var size = value.toDouble()
        var unit = 0
        while (size >= 1024 && unit < units.lastIndex) {
            size /= 1024
            unit++
        }
        return if (unit == 0) {
            "${size.toLong()} ${units[unit]}"
        } else {
            String.format(Locale.US, "%.1f %s", size, units[unit])
        }
    }

    /** "刚刚 / 12 分钟前 / 3 小时前 / 2 天前", the shape the backup rows use. */
    fun relative(millis: Long): String {
        val delta = (System.currentTimeMillis() - millis).coerceAtLeast(0)
        val minutes = delta / 60_000
        return when {
            minutes < 1 -> "刚刚"
            minutes < 60 -> "$minutes 分钟前"
            minutes < 24 * 60 -> "${minutes / 60} 小时前"
            minutes < 30 * 24 * 60 -> "${minutes / (24 * 60)} 天前"
            else -> date(millis, "M月d日")
        }
    }

    fun timestamp(millis: Long): String = date(millis, "yyyy-MM-dd HH:mm")

    /** EXIF writes `2024:05:01 12:00:00`; the panel shows the readable form. */
    fun exifDate(raw: String): String {
        val parts = raw.split(" ")
        if (parts.size < 2) return raw
        val day = parts[0].replace(':', '-')
        val time = parts[1].take(5)
        return "$day $time"
    }

    private fun date(millis: Long, pattern: String): String =
        SimpleDateFormat(pattern, Locale.CHINA).format(Date(millis))
}
