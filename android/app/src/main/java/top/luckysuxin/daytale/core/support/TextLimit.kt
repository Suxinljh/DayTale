package top.luckysuxin.daytale.core.support

/**
 * The one text budget the API and all three clients share, mirroring
 * `shared/schemas/text.ts`: a CJK character costs two units and anything else
 * one, so "8 Chinese or 16 Latin characters" is a single number.
 *
 * Android used to have no limit at all, so a title of nine Chinese characters
 * was accepted locally and then rejected by `POST /moments/drafts` with the
 * generic "请检查填写的内容。" — every backup attempt on that moment failed the
 * same way, forever. Clipping here is what keeps the local copy and the cloud
 * copy on the same field budget.
 */
object TextLimit {
    const val titleUnits = 16
    const val descriptionUnits = 200

    /** Units used, counting a surrogate pair as the single character it is. */
    fun unitsIn(text: String): Int {
        var used = 0
        var index = 0
        while (index < text.length) {
            val codePoint = text.codePointAt(index)
            used += if (isWide(codePoint)) 2 else 1
            index += Character.charCount(codePoint)
        }
        return used
    }

    /** Drops the tail that would cross the budget; never splits a surrogate pair. */
    fun truncate(text: String, units: Int): String {
        var used = 0
        var index = 0
        while (index < text.length) {
            val codePoint = text.codePointAt(index)
            val size = if (isWide(codePoint)) 2 else 1
            if (used + size > units) return text.substring(0, index)
            used += size
            index += Character.charCount(codePoint)
        }
        return text
    }

    fun fits(text: String, units: Int): Boolean = unitsIn(text) <= units

    /** Full-width punctuation, CJK ideographs, Hangul and the emoji planes. */
    private fun isWide(codePoint: Int): Boolean = when (codePoint) {
        in 0x1100..0x115F,
        in 0x2E80..0xA4CF,
        in 0xA960..0xA97F,
        in 0xAC00..0xD7A3,
        in 0xF900..0xFAFF,
        in 0xFE10..0xFE19,
        in 0xFE30..0xFE6F,
        in 0xFF00..0xFF60,
        in 0xFFE0..0xFFE6,
        in 0x1F300..0x1FAFF,
        in 0x20000..0x3FFFD,
        -> true

        else -> false
    }
}
