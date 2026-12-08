package top.luckysuxin.daytale.feature.featured

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import top.luckysuxin.daytale.design.DayTaleColors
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

    Box(
        modifier = modifier
            .size(44.dp)
            .clip(CircleShape)
            .background(DayTaleColors.Raised)
            .border(1.dp, DayTaleColors.Line, CircleShape)
            .clickable(onClick = onClick)
            .graphicsLayer { scaleX = bounce.value; scaleY = bounce.value },
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = mode.icon(),
            contentDescription = null,
            tint = DayTaleColors.Ink.copy(
                alpha = if (mode == BackupBadgeMode.Running) pulseAlpha else 1f,
            ),
            modifier = Modifier.size(21.dp),
        )
    }
}

/**
 * One Phosphor cloud per answer, so the badge reads at a glance. Filled, not
 * outlined: at 21dp the hairline weight of the regular set disappeared against
 * the black page and the badge looked like a smudge.
 */
private fun BackupBadgeMode.icon(): ImageVector = when (this) {
    BackupBadgeMode.Running, BackupBadgeMode.Waiting -> PhosphorIcons.CloudArrowUpFill
    BackupBadgeMode.Success -> PhosphorIcons.CloudCheckFill
    BackupBadgeMode.Failure -> PhosphorIcons.CloudXFill
    BackupBadgeMode.Off -> PhosphorIcons.CloudSlashFill
}
