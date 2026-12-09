package top.luckysuxin.daytale.design

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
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
 * One family for the whole ramp: Montserrat for Latin and digits over MiSans
 * for Chinese, mirroring Montserrat over PingFang on iOS. Sizes and tracking
 * still come from the iOS ramp, and nothing goes past Medium: on this dark, photo
 * heavy page a semibold heading shouts over the pictures, which are the loud part.
 */
private fun typography(family: FontFamily) = Typography(
    displayLarge = TextStyle(
        fontFamily = family,
        fontWeight = FontWeight.Medium,
        fontSize = 34.sp,
        lineHeight = 42.sp,
        letterSpacing = (-0.4).sp,
    ),
    displayMedium = TextStyle(
        fontFamily = family,
        fontWeight = FontWeight.Medium,
        fontSize = 30.sp,
        lineHeight = 38.sp,
        letterSpacing = (-0.3).sp,
    ),
    displaySmall = TextStyle(
        fontFamily = family,
        fontWeight = FontWeight.Medium,
        fontSize = 28.sp,
        lineHeight = 36.sp,
        letterSpacing = (-0.3).sp,
    ),
    headlineLarge = TextStyle(
        fontFamily = family,
        fontWeight = FontWeight.Medium,
        fontSize = 26.sp,
        lineHeight = 34.sp,
        letterSpacing = (-0.2).sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = family,
        fontWeight = FontWeight.Medium,
        fontSize = 22.sp,
        lineHeight = 30.sp,
        letterSpacing = (-0.2).sp,
    ),
    headlineSmall = TextStyle(
        fontFamily = family,
        fontWeight = FontWeight.Medium,
        fontSize = 20.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.1).sp,
    ),
    titleLarge = TextStyle(
        fontFamily = family,
        fontWeight = FontWeight.Medium,
        fontSize = 17.sp,
        lineHeight = 23.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = family,
        fontWeight = FontWeight.Medium,
        fontSize = 16.sp,
        lineHeight = 22.sp,
    ),
    bodyLarge = TextStyle(fontFamily = family, fontSize = 17.sp, lineHeight = 23.sp),
    bodyMedium = TextStyle(fontFamily = family, fontSize = 15.sp, lineHeight = 21.sp),
    bodySmall = TextStyle(fontFamily = family, fontSize = 13.sp, lineHeight = 18.sp),
    labelLarge = TextStyle(
        fontFamily = family,
        fontSize = 15.sp,
        lineHeight = 20.sp,
        fontWeight = FontWeight.Medium,
    ),
    labelMedium = TextStyle(fontFamily = family, fontSize = 13.sp, lineHeight = 18.sp),
    labelSmall = TextStyle(fontFamily = family, fontSize = 11.sp, lineHeight = 15.sp),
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
    val context = LocalContext.current
    val family = remember { uiFontFamily(context) }
    val type = remember(family) { typography(family) }
    // Forced dark, like `UIUserInterfaceStyle = Dark`: the brand colour would be
    // lost under Material You dynamic colour, so it stays off.
    MaterialTheme(
        colorScheme = Scheme,
        typography = type,
        shapes = Shapes,
        content = content,
    )
}
