package top.luckysuxin.daytale.feature.featured

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.PhosphorIcons

enum class BackupBadgeMode { Running, Waiting, Success, Failure, Off }

/**
 * The corner badge (`BackupBadge.swift`): one monochrome cloud that answers
 * "have my photos left for the cloud yet?".
 *
 * Four states, three motions. Running pulses continuously, a finished or failed
 * run bounces once, a network-blocked or switched-off backup is still — motion
 * on a page that is not moving would claim progress that is not happening.
 */
@Composable
fun BackupBadge(
    mode: BackupBadgeMode,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val pulse = rememberInfiniteTransition(label = "backup-pulse")
    val pulseAlpha by pulse.animateFloat(
        initialValue = 1f,
        targetValue = 0.5f,
        animationSpec = infiniteRepeatable(tween(900), RepeatMode.Reverse),
        label = "backup-pulse-alpha",
    )
    val bounce = remember { Animatable(1f) }
    LaunchedEffect(mode) {
        if (mode == BackupBadgeMode.Success || mode == BackupBadgeMode.Failure) {
            bounce.snapTo(1.32f)
            bounce.animateTo(1f, spring(dampingRatio = 0.45f, stiffness = 500f))
        }
    }

    // Same glass and the same 44dp disc as every other top-bar control — the badge
    // sat on `Raised` for its first two versions, which made the one cloud on the
    // page the only button that did not refract. The glyph runs a shade smaller than
    // the 20dp outline icons beside it (back / add / menu): a filled cloud fills its
    // box edge to edge, so equal dp would have read as a bigger button.
    GlassDisc(
        modifier = modifier.graphicsLayer { scaleX = bounce.value; scaleY = bounce.value },
        onClick = onClick,
    ) {
        Icon(
            imageVector = mode.icon(),
            contentDescription = null,
            tint = DayTaleColors.Ink.copy(
                alpha = if (mode == BackupBadgeMode.Running) pulseAlpha else 1f,
            ),
            modifier = Modifier.size(18.dp),
        )
    }
}

/**
 * One Phosphor cloud per answer, so the badge reads at a glance. Filled, not
 * outlined: at 18dp the hairline weight of the regular set disappeared against
 * the black page and the badge looked like a smudge.
 */
private fun BackupBadgeMode.icon(): ImageVector = when (this) {
    BackupBadgeMode.Running, BackupBadgeMode.Waiting -> PhosphorIcons.CloudArrowUpFill
    BackupBadgeMode.Success -> PhosphorIcons.CloudCheckFill
    BackupBadgeMode.Failure -> PhosphorIcons.CloudXFill
    BackupBadgeMode.Off -> PhosphorIcons.CloudSlashFill
}
