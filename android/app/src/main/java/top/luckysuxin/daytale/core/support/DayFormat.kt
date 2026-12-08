package top.luckysuxin.daytale.core.support

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * The server stores `eventDate` as `YYYY-MM-DD` and both timelines sort on that
 * string, so it is formatted in exactly one place (`MomentStore.dayString`).
 */
object DayFormat {
    private const val PATTERN = "yyyy-MM-dd"

    fun of(millis: Long): String = formatter().format(Date(millis))

    fun toMillis(day: String): Long? = runCatching { formatter().parse(day)?.time }.getOrNull()

    /** `9月14日` for card eyebrows. */
    fun eyebrow(millis: Long): String = SimpleDateFormat("M月d日", Locale.CHINA).format(Date(millis))

    private fun formatter() = SimpleDateFormat(PATTERN, Locale.US)
}
