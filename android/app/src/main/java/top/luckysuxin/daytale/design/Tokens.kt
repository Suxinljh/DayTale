package top.luckysuxin.daytale.design

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import top.luckysuxin.daytale.R

/**
 * The only place colour values are written down, ported from
 * `ios/DayTale/Design/Theme.swift` (itself fed by the web design-token stylesheets).
 */
object DayTaleColors {
    val Paper = Color(0xFF000000)
    val Raised = Color(0xFF212121) // native deviation from the Web's #0f0f0f
    val Ink = Color(0xFFFFFFFF)
    val Muted = Color(0xFF757575)
    val Line = Color(0x1AE6E6E6) // #E6E6E6 at 10 %
    val Accent = Color(0xFFAD5DF4)
    val Danger = Color(0xFFFF453A)
}

object DayTaleShapes {
    val card = RoundedCornerShape(18.dp)
    val control = RoundedCornerShape(12.dp)
    val frame = RoundedCornerShape(12.dp)
    val segment = RoundedCornerShape(9.dp)
    val tile = RoundedCornerShape(3.dp)
    val pickerCell = RoundedCornerShape(2.dp)
}

object DayTaleDimens {
    val screenPadding = 20.dp
}

/** Brand wordmark, shipped as the same Montserrat-Bold file the iOS app bundles. */
val BrandFontFamily = FontFamily(Font(R.font.montserrat_bold, FontWeight.Bold))

/**
 * Headings carry the serif voice of `Font.display(...)` on iOS. The system
 * `serif` family ships Latin only, so Chinese headlines used to fall back to
 * the sans face — visibly different from the iOS Songti. The bundled cut is
 * Noto Serif SC (the same Source Han Serif design), subset to the GB2312 set
 * plus every glyph used by this app.
 */
val DisplayFontFamily = FontFamily(Font(R.font.noto_serif_sc_regular, FontWeight.Normal))
