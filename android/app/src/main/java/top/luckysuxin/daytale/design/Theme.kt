package top.luckysuxin.daytale.design

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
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
 * Titles carry the serif the iOS app gets from SF Serif; body copy stays
 * sans. Sizes track `Theme.display(...)` call sites rather than Material's
 * ramp, so a screen ported from SwiftUI keeps its proportions.
 */
private val Typography = Typography(
    displayLarge = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Bold,
        fontSize = 34.sp,
        lineHeight = 40.sp,
    ),
    displayMedium = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Bold,
        fontSize = 28.sp,
        lineHeight = 34.sp,
    ),
    headlineLarge = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 24.sp,
        lineHeight = 30.sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 26.sp,
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 18.sp,
        lineHeight = 24.sp,
    ),
    titleMedium = TextStyle(
        fontWeight = FontWeight.Medium,
        fontSize = 16.sp,
        lineHeight = 22.sp,
    ),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 22.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontSize = 13.sp, lineHeight = 18.sp),
    labelLarge = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium),
    labelMedium = TextStyle(fontSize = 13.sp, lineHeight = 18.sp),
    labelSmall = TextStyle(fontSize = 11.sp, lineHeight = 15.sp),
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
