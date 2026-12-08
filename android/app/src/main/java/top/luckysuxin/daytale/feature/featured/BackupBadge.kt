package top.luckysuxin.daytale.feature.featured

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import top.luckysuxin.daytale.design.DayTaleColors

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
        CloudGlyph(
            mode = mode,
            alpha = if (mode == BackupBadgeMode.Running) pulseAlpha else 1f,
            modifier = Modifier.size(21.dp),
        )
    }
}

/** Cloud outline plus the state mark; stroke-only so it stays a glyph, not an icon. */
@Composable
private fun CloudGlyph(mode: BackupBadgeMode, alpha: Float, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val stroke = w * 0.075f
        val color = DayTaleColors.Ink.copy(alpha = alpha)
        val cloud = Path().apply {
            moveTo(w * 0.20f, h * 0.78f)
            cubicTo(w * 0.04f, h * 0.78f, w * 0.04f, h * 0.55f, w * 0.20f, h * 0.53f)
            cubicTo(w * 0.20f, h * 0.28f, w * 0.48f, h * 0.18f, w * 0.60f, h * 0.36f)
            cubicTo(w * 0.74f, h * 0.26f, w * 0.94f, h * 0.38f, w * 0.90f, h * 0.55f)
            cubicTo(w * 1.02f, h * 0.57f, w * 1.02f, h * 0.78f, w * 0.86f, h * 0.78f)
            close()
        }
        drawPath(path = cloud, color = color, style = Stroke(width = stroke))

        if (mode == BackupBadgeMode.Off) {
            drawLine(
                color = color,
                start = Offset(w * 0.14f, h * 0.86f),
                end = Offset(w * 0.88f, h * 0.16f),
                strokeWidth = stroke,
                cap = StrokeCap.Round,
            )
            return@Canvas
        }

        val cx = w * 0.53f
        val cy = h * 0.60f
        when (mode) {
            BackupBadgeMode.Running, BackupBadgeMode.Waiting -> {
                drawLine(
                    color = color,
                    start = Offset(cx, cy + h * 0.13f),
                    end = Offset(cx, cy - h * 0.12f),
                    strokeWidth = stroke,
                    cap = StrokeCap.Round,
                )
                drawLine(
                    color = color,
                    start = Offset(cx - w * 0.09f, cy - h * 0.03f),
                    end = Offset(cx, cy - h * 0.12f),
                    strokeWidth = stroke,
                    cap = StrokeCap.Round,
                )
                drawLine(
                    color = color,
                    start = Offset(cx + w * 0.09f, cy - h * 0.03f),
                    end = Offset(cx, cy - h * 0.12f),
                    strokeWidth = stroke,
                    cap = StrokeCap.Round,
                )
            }
            BackupBadgeMode.Success -> {
                drawLine(
                    color = color,
                    start = Offset(cx - w * 0.11f, cy),
                    end = Offset(cx - w * 0.02f, cy + h * 0.10f),
                    strokeWidth = stroke,
                    cap = StrokeCap.Round,
                )
                drawLine(
                    color = color,
                    start = Offset(cx - w * 0.02f, cy + h * 0.10f),
                    end = Offset(cx + w * 0.13f, cy - h * 0.09f),
                    strokeWidth = stroke,
                    cap = StrokeCap.Round,
                )
            }
            BackupBadgeMode.Failure -> {
                drawLine(
                    color = color,
                    start = Offset(cx - w * 0.09f, cy - h * 0.08f),
                    end = Offset(cx + w * 0.09f, cy + h * 0.10f),
                    strokeWidth = stroke,
                    cap = StrokeCap.Round,
                )
                drawLine(
                    color = color,
                    start = Offset(cx + w * 0.09f, cy - h * 0.08f),
                    end = Offset(cx - w * 0.09f, cy + h * 0.10f),
                    strokeWidth = stroke,
                    cap = StrokeCap.Round,
                )
            }
            BackupBadgeMode.Off -> Unit
        }
    }
}
