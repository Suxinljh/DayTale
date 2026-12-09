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
        when (mode) {
            // A finished or failed run bounces once.
            BackupBadgeMode.Success, BackupBadgeMode.Failure -> {
                bounce.snapTo(1.32f)
                bounce.animateTo(1f, spring(dampingRatio = 0.45f, stiffness = 500f))
            }
            // Everything else rests at the disc's real size. Without this branch a
            // bounce that is interrupted — the first frame of a launch reports
            // Success before the saved settings load, then flips to Off — leaves
            // the Animatable frozen at 1.32, and the badge draws a third larger
            // than every other 44dp disc on the page, permanently.
            else -> bounce.snapTo(1f)
        }
    }

    // Same 44dp disc and the same 20dp glyph as the 添加 disc on 我的相册: the one
    // cloud on the page used to draw at 18dp, which made the badge read a size
    // smaller than every other top-bar control. The badge sat on `Raised` for its
    // first two versions, which also made it the only button that did not refract.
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
            modifier = Modifier.size(20.dp),
        )
    }
}

/**
 * One Phosphor cloud per answer, so the badge reads at a glance. Filled, not
 * outlined: the regular set's hairline weight disappears against the black page.
 */
private fun BackupBadgeMode.icon(): ImageVector = when (this) {
    BackupBadgeMode.Running, BackupBadgeMode.Waiting -> PhosphorIcons.CloudArrowUpFill
    BackupBadgeMode.Success -> PhosphorIcons.CloudCheckFill
    BackupBadgeMode.Failure -> PhosphorIcons.CloudXFill
    BackupBadgeMode.Off -> PhosphorIcons.CloudSlashFill
}
