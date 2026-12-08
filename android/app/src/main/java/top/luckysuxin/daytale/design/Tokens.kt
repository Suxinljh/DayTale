package top.luckysuxin.daytale.design

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.font.FontVariation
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
    /** Grouped card fill: a touch darker than [Raised] so the rim does the lifting. */
    val Card = Color(0xFF1B1B1E)
    /** Hairline around a card; on pure black a fill alone reads as a stain. */
    val CardEdge = Color(0x1FFFFFFF)
    val Ink = Color(0xFFFFFFFF)
    val Muted = Color(0xFF757575)
    val Line = Color(0x1AE6E6E6) // #E6E6E6 at 10 %
    val Accent = Color(0xFFAD5DF4)
    val Danger = Color(0xFFFF453A)
}

object DayTaleShapes {
    val card = RoundedCornerShape(20.dp)
    val control = RoundedCornerShape(12.dp)
    val frame = RoundedCornerShape(12.dp)
    val segment = RoundedCornerShape(9.dp)
    val tile = RoundedCornerShape(3.dp)
    val pickerCell = RoundedCornerShape(2.dp)
}

object DayTaleDimens {
    val screenPadding = 20.dp
}

/**
 * MiSans is the Chinese face on Android, the way PingFang is on iOS. One
 * variable file carries the whole weight axis, so a single 4 MB resource covers
 * GB2312 plus every glyph this app ships, instead of four 3 MB static cuts.
 * Weights are pinned per role so Compose picks a real instance, not a fake bold.
 */
@OptIn(ExperimentalTextApi::class)
val UiFontFamily = FontFamily(
    Font(
        R.font.mi_sans,
        weight = FontWeight.Normal,
        variationSettings = FontVariation.Settings(FontVariation.weight(400)),
    ),
    Font(
        R.font.mi_sans,
        weight = FontWeight.Medium,
        variationSettings = FontVariation.Settings(FontVariation.weight(500)),
    ),
    Font(
        R.font.mi_sans,
        weight = FontWeight.SemiBold,
        variationSettings = FontVariation.Settings(FontVariation.weight(600)),
    ),
    Font(
        R.font.mi_sans,
        weight = FontWeight.Bold,
        variationSettings = FontVariation.Settings(FontVariation.weight(700)),
    ),
)

/** Montserrat SemiBold, kept for figures so counts and sizes stay on-brand. */
val FigureFontFamily = FontFamily(Font(R.font.montserrat_semibold, FontWeight.SemiBold))

/** Brand wordmark, shipped as the same Montserrat-Bold file the iOS app bundles. */
val BrandFontFamily = FontFamily(Font(R.font.montserrat_bold, FontWeight.Bold))

/** Headings use the same MiSans family as the rest of the interface. */
val DisplayFontFamily = UiFontFamily
