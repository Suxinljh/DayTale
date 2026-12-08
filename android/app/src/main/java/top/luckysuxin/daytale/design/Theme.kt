package top.luckysuxin.daytale.design

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val Scheme = darkColorScheme(
    primary = DayTaleColors.Accent,
    onPrimary = DayTaleColors.Ink,
    secondary = DayTaleColors.Accent,
    onSecondary = DayTaleColors.Ink,
    background = DayTaleColors.Paper,
    onBackground = DayTaleColors.Ink,
    surface = DayTaleColors.Raised,
    onSurface = DayTaleColors.Ink,
    surfaceVariant = DayTaleColors.Raised,
    onSurfaceVariant = DayTaleColors.Muted,
    outline = DayTaleColors.Line,
    outlineVariant = DayTaleColors.Line,
    error = DayTaleColors.Danger,
    onError = DayTaleColors.Ink,
    scrim = DayTaleColors.Paper,
)

/**
 * One family for the whole ramp: MiSans on Android, PingFang on iOS, and no
 * Songti anywhere. Sizes and tracking still come from the iOS ramp; headings sit
 * at SemiBold because a large sans title set in regular weight reads weak next
 * to a photo.
 */
private val Typography = Typography(
    displayLarge = TextStyle(
        fontFamily = DisplayFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 34.sp,
        lineHeight = 42.sp,
        letterSpacing = (-0.4).sp,
    ),
    displayMedium = TextStyle(
        fontFamily = DisplayFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 30.sp,
        lineHeight = 38.sp,
        letterSpacing = (-0.3).sp,
    ),
    displaySmall = TextStyle(
        fontFamily = DisplayFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 28.sp,
        lineHeight = 36.sp,
        letterSpacing = (-0.3).sp,
    ),
    headlineLarge = TextStyle(
        fontFamily = DisplayFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 26.sp,
        lineHeight = 34.sp,
        letterSpacing = (-0.2).sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = DisplayFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 22.sp,
        lineHeight = 30.sp,
        letterSpacing = (-0.2).sp,
    ),
    headlineSmall = TextStyle(
        fontFamily = DisplayFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.1).sp,
    ),
    titleLarge = TextStyle(
        fontFamily = UiFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 17.sp,
        lineHeight = 23.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = UiFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 16.sp,
        lineHeight = 22.sp,
    ),
    bodyLarge = TextStyle(fontFamily = UiFontFamily, fontSize = 17.sp, lineHeight = 23.sp),
    bodyMedium = TextStyle(fontFamily = UiFontFamily, fontSize = 15.sp, lineHeight = 21.sp),
    bodySmall = TextStyle(fontFamily = UiFontFamily, fontSize = 13.sp, lineHeight = 18.sp),
    labelLarge = TextStyle(
        fontFamily = UiFontFamily,
        fontSize = 15.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.Medium,
    ),
    labelMedium = TextStyle(fontFamily = UiFontFamily, fontSize = 13.sp, lineHeight = 18.sp),
    labelSmall = TextStyle(fontFamily = UiFontFamily, fontSize = 11.sp, lineHeight = 15.sp),
)

private val Shapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(8.dp),
    medium = DayTaleShapes.control,
    large = DayTaleShapes.card,
    extraLarge = RoundedCornerShape(26.dp),
)

@Composable
fun DayTaleTheme(content: @Composable () -> Unit) {
    // Forced dark, like `UIUserInterfaceStyle = Dark`: the brand colour would be
    // lost under Material You dynamic colour, so it stays off.
    MaterialTheme(
        colorScheme = Scheme,
        typography = Typography,
        shapes = Shapes,
        content = content,
    )
}
