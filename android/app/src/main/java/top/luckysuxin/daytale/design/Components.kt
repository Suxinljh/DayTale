package top.luckysuxin.daytale.design

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * The grouped-card surface: fill, hairline rim and the shared corner radius in
 * one modifier, so a card cannot be built three slightly different ways. The rim
 * is what makes it read on paper-black — a #1B1B1E fill on its own has no edge.
 */
fun Modifier.cardSurface(
    shape: RoundedCornerShape = DayTaleShapes.card,
    edge: Boolean = true,
): Modifier =
    this
        .clip(shape)
        .background(DayTaleColors.Card)
        .then(if (edge) Modifier.border(0.8.dp, DayTaleColors.CardEdge, shape) else Modifier)

/**
 * The shared surfaces from `Components.swift`: one field style, one filled
 * button, one empty state, one error state. Screens compose these instead of
 * restyling Material components per page.
 */
@Composable
fun DayTaleField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
    visualTransformation: VisualTransformation = VisualTransformation.None,
    singleLine: Boolean = true,
    enabled: Boolean = true,
) {
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier.fillMaxWidth(),
        enabled = enabled,
        singleLine = singleLine,
        textStyle = MaterialTheme.typography.bodyLarge.copy(color = DayTaleColors.Ink),
        cursorBrush = SolidColor(DayTaleColors.Accent),
        keyboardOptions = keyboardOptions,
        keyboardActions = keyboardActions,
        visualTransformation = visualTransformation,
        decorationBox = { inner ->
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(DayTaleShapes.control)
                    .background(DayTaleColors.Raised)
                    .border(1.dp, DayTaleColors.Line, DayTaleShapes.control)
                    .padding(horizontal = 14.dp, vertical = 14.dp),
            ) {
                if (value.isEmpty()) {
                    Text(
                        text = placeholder,
                        style = MaterialTheme.typography.bodyLarge,
                        color = DayTaleColors.Muted,
                    )
                }
                inner()
            }
        },
    )
}

@Composable
fun FilledButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    busy: Boolean = false,
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 50.dp)
            .clip(DayTaleShapes.control)
            .background(
                if (enabled && !busy) DayTaleColors.Accent
                else DayTaleColors.Muted.copy(alpha = 0.35f),
            )
            .clickable(enabled = enabled && !busy, onClick = onClick)
            .padding(vertical = 15.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (busy) {
            CircularProgressIndicator(
                modifier = Modifier.size(18.dp),
                color = DayTaleColors.Ink,
                strokeWidth = 2.dp,
            )
        } else {
            Text(
                text = text,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.SemiBold,
                color = DayTaleColors.Ink,
            )
        }
    }
}

@Composable
fun SectionHeader(title: String, modifier: Modifier = Modifier) {
    Text(
        text = title,
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 4.dp),
        style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.3.sp),
        color = DayTaleColors.Muted,
    )
}

/** The hairline between rows of one grouped card, inset past the text column. */
@Composable
fun RowDivider(modifier: Modifier = Modifier, inset: Dp = 16.dp) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(start = inset)
            .height(0.6.dp)
            .background(DayTaleColors.Line),
    )
}

@Composable
fun EmptyState(title: String, message: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 24.dp, vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(title, style = MaterialTheme.typography.headlineMedium, color = DayTaleColors.Ink)
        Text(
            text = message,
            style = MaterialTheme.typography.bodyMedium,
            color = DayTaleColors.Muted,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
fun ErrorState(message: String, onRetry: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 24.dp, vertical = 40.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(
            text = message,
            style = MaterialTheme.typography.bodyMedium,
            color = DayTaleColors.Muted,
            textAlign = TextAlign.Center,
        )
        Text(
            text = "重试",
            style = MaterialTheme.typography.labelLarge,
            color = DayTaleColors.Accent,
            modifier = Modifier
                .clip(DayTaleShapes.control)
                .border(1.dp, DayTaleColors.Line, DayTaleShapes.control)
                .clickable(onClick = onRetry)
                .padding(horizontal = 18.dp, vertical = 9.dp),
        )
    }
}

/**
 * The circular chrome the iOS app wraps around icon buttons. Android has no
 * system glass effect, so this is the documented fallback: a translucent
 * vertical gradient with a brighter top rim, which reads as glass over photos
 * the way the reference design's discs do. Never a third-party blur.
 */
@Composable
fun GlassDisc(
    modifier: Modifier = Modifier,
    size: Dp = 44.dp,
    onClick: (() -> Unit)? = null,
    content: @Composable () -> Unit,
) {
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(
                Brush.verticalGradient(
                    listOf(
                        Color.White.copy(alpha = 0.16f),
                        Color.White.copy(alpha = 0.05f),
                    ),
                ),
            )
            .border(
                width = 0.8.dp,
                brush = Brush.verticalGradient(
                    listOf(
                        Color.White.copy(alpha = 0.20f),
                        Color.White.copy(alpha = 0.06f),
                    ),
                ),
                shape = CircleShape,
            )
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        content()
    }
}

/** A row inside a shared card: no background of its own, just the chevron. */
/**
 * Two glass discs joined into one capsule, so a pair of peer controls reads as
 * one object instead of two floating buttons (`MomentView`'s layout switch and
 * the moment menu). Children are [GlassGroupAction]s.
 */
@Composable
fun GlassGroup(
    modifier: Modifier = Modifier,
    content: @Composable RowScope.() -> Unit,
) {
    Row(
        modifier = modifier
            .height(44.dp)
            .clip(CircleShape)
            .background(
                Brush.verticalGradient(
                    listOf(
                        Color.White.copy(alpha = 0.16f),
                        Color.White.copy(alpha = 0.05f),
                    ),
                ),
            )
            .border(
                width = 0.8.dp,
                brush = Brush.verticalGradient(
                    listOf(
                        Color.White.copy(alpha = 0.20f),
                        Color.White.copy(alpha = 0.06f),
                    ),
                ),
                shape = CircleShape,
            ),
        verticalAlignment = Alignment.CenterVertically,
        content = content,
    )
}

/** One tap target inside a [GlassGroup]; square so the pair stays a capsule. */
@Composable
fun RowScope.GlassGroupAction(onClick: () -> Unit, content: @Composable () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxHeight()
            .width(44.dp)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        content()
    }
}
/**
 * A labelled switch inside a raised card. Backup has two of these and the
 * settings page is the only place they live, but the shape is shared.
 */
@Composable
fun BackupSwitchRow(
    title: String,
    subtitle: String?,
    checked: Boolean,
    onChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(title, style = MaterialTheme.typography.bodyMedium, color = DayTaleColors.Ink)
            if (subtitle != null) {
                Text(subtitle, style = MaterialTheme.typography.bodySmall, color = DayTaleColors.Muted)
            }
        }
        Switch(
            checked = checked,
            onCheckedChange = onChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = DayTaleColors.Ink,
                checkedTrackColor = DayTaleColors.Accent,
                uncheckedThumbColor = DayTaleColors.Muted,
                uncheckedTrackColor = DayTaleColors.Raised,
                uncheckedBorderColor = DayTaleColors.Line,
            ),
        )
    }
}

@Composable
fun LinkRow(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    trailing: String? = null,
    enabled: Boolean = true,
    chevron: Boolean = true,
    danger: Boolean = false,
    onClick: (() -> Unit)? = null,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .then(if (onClick != null) Modifier.clickable(enabled = enabled, onClick = onClick) else Modifier)
            .heightIn(min = 56.dp)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = when {
                    !enabled -> DayTaleColors.Muted
                    danger -> DayTaleColors.Danger
                    else -> DayTaleColors.Ink
                },
            )
            if (subtitle != null) {
                Text(subtitle, style = MaterialTheme.typography.bodySmall, color = DayTaleColors.Muted)
            }
        }
        if (trailing != null) {
            Text(trailing, style = MaterialTheme.typography.bodyMedium, color = DayTaleColors.Muted)
        }
        if (chevron) {
            Icon(
                imageVector = PhosphorIcons.CaretRight,
                contentDescription = null,
                tint = DayTaleColors.Muted,
                modifier = Modifier.size(16.dp),
            )
        }
    }
}

@Composable
fun MessageLine(text: String, isError: Boolean, modifier: Modifier = Modifier) {
    Text(
        text = text,
        modifier = modifier.fillMaxWidth(),
        style = MaterialTheme.typography.bodySmall,
        color = if (isError) DayTaleColors.Danger else DayTaleColors.Muted,
    )
}

@Composable
fun TextLink(text: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Text(
        text = text,
        modifier = modifier.clickable(onClick = onClick),
        style = MaterialTheme.typography.bodySmall.copy(textDecoration = TextDecoration.Underline),
        color = DayTaleColors.Ink,
    )
}

/**
 * One number with its label, used three at a time by the settings page and the
 * backup page. Three independent cards read as three facts; one card split by
 * rules reads as a table (`SettingsView.swift`).
 */
@Composable
fun StatCard(
    label: String,
    value: String,
    note: String? = null,
    modifier: Modifier = Modifier,
    edge: Boolean = true,
) {
    Column(
        modifier = modifier
            .cardSurface(edge = edge)
            .padding(horizontal = 14.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = DayTaleColors.Muted)
        Text(
            text = value,
            style = MaterialTheme.typography.titleLarge.copy(fontFamily = FigureFontFamily),
            color = DayTaleColors.Ink,
            maxLines = 1,
        )
        Text(
            text = note ?: " ",
            style = MaterialTheme.typography.labelSmall,
            color = DayTaleColors.Muted,
            maxLines = 1,
        )
    }
}

/**
 * "离线 · 显示 X 的数据": a cached list is preferable to an error page, but it
 * must say so instead of pretending to be fresh (`OfflineBanner` on iOS).
 */
@Composable
fun OfflineBanner(savedAt: Long, modifier: Modifier = Modifier) {
    Text(
        text = "离线 · 显示 ${top.luckysuxin.daytale.core.support.Format.relative(savedAt)}的数据",
        modifier = modifier
            .fillMaxWidth()
            .clip(DayTaleShapes.control)
            .background(DayTaleColors.Raised)
            .padding(horizontal = 12.dp, vertical = 9.dp),
        style = MaterialTheme.typography.labelSmall,
        color = DayTaleColors.Muted,
    )
}
