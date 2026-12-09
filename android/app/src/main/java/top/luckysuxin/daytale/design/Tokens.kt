package top.luckysuxin.daytale.design

import android.content.Context
import android.graphics.Typeface
import android.graphics.fonts.Font as PlatformFont
import android.graphics.fonts.FontFamily as PlatformFontFamily
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.font.AndroidFont
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontLoadingStrategy
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import top.luckysuxin.daytale.R
import top.luckysuxin.daytale.glass.GlassSurfaceStyle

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
 * Glass surface parameters, shared by every tier. A device falling back from
 * `Full` to `Flat` changes only the rendering path, never these numbers — which is
 * why the legacy gradient alphas live here too. See
 * `docs/prd/V2.0-Android/Glass-Plan.md` §5.2.
 */
object DayTaleGlass {
    /** Big surfaces: the viewer chrome and page headers. */
    val style = GlassSurfaceStyle(
        rimTopAlpha = 0.20f,
        rimBottomAlpha = 0.06f,
        rimWidth = 0.8.dp,
        blurRadius = 6.dp,
        refractionHeight = 16.dp,
        refractionAmount = 32.dp,
        chromaticAberration = true,
    )

    /**
     * 44dp discs and the dock pill: the same edge, a much tighter bend. The panel
     * numbers turn a disc into a soft vignette (see [GlassSurfaceStyle.Compact]).
     */
    val compact = GlassSurfaceStyle.Compact

    /**
     * The dock pill only: 72dp tall, so it can carry a throw twice the disc's
     * without folding. Same fill and rim as [compact].
     */
    val dock = GlassSurfaceStyle.Dock
}

/**
 * The UI family: Montserrat owns Latin and digits, MiSans owns Chinese — the
 * same split iOS gets from Montserrat over PingFang. Compose's `FontFamily`
 * entries are weight alternatives, not a per-glyph fallback chain, so each
 * weight is one platform `CustomFallbackBuilder` typeface (Montserrat cut →
 * MiSans pinned to that `wght` → system sans for anything outside the subset).
 * Built once per process; the four typefaces are cheap after the first inflate.
 */
fun uiFontFamily(context: Context): FontFamily = FontFamily(
    chainFont(context, R.font.montserrat_regular, 400, FontWeight.Normal),
    chainFont(context, R.font.montserrat_medium, 500, FontWeight.Medium),
    chainFont(context, R.font.montserrat_semibold, 600, FontWeight.SemiBold),
    chainFont(context, R.font.montserrat_bold, 700, FontWeight.Bold),
)

private fun chainFont(
    context: Context,
    latinRes: Int,
    wght: Int,
    weight: FontWeight,
): Font {
    val latin = PlatformFontFamily.Builder(
        PlatformFont.Builder(context.resources, latinRes).build(),
    ).build()
    val cjk = PlatformFontFamily.Builder(
        PlatformFont.Builder(context.resources, R.font.mi_sans)
            .setWeight(wght)
            .setFontVariationSettings("'wght' $wght")
            .build(),
    ).build()
    val typeface = Typeface.CustomFallbackBuilder(latin)
        .addCustomFallback(cjk)
        .build()
    return ChainFont(typeface, weight)
}

/** A preloaded platform typeface handed to Compose as one weight of a family. */
@OptIn(ExperimentalTextApi::class)
private class ChainFont(
    private val platformTypeface: Typeface,
    override val weight: FontWeight,
) : AndroidFont(
    typefaceLoader = Loader,
    loadingStrategy = FontLoadingStrategy.Blocking,
    variationSettings = FontVariation.Settings(weight, FontStyle.Normal),
) {
    override val style: FontStyle = FontStyle.Normal

    object Loader : AndroidFont.TypefaceLoader {
        override fun loadBlocking(context: Context, font: AndroidFont): Typeface =
            (font as ChainFont).platformTypeface

        override suspend fun awaitLoad(context: Context, font: AndroidFont): Typeface =
            loadBlocking(context, font)
    }
}

/** Montserrat SemiBold, kept for figures so counts and sizes stay on-brand. */
val FigureFontFamily = FontFamily(Font(R.font.montserrat_semibold, FontWeight.SemiBold))

/** Brand wordmark, shipped as the same Montserrat-Bold file the iOS app bundles. */
val BrandFontFamily = FontFamily(Font(R.font.montserrat_bold, FontWeight.Bold))