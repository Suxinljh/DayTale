package top.luckysuxin.daytale.design

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import top.luckysuxin.daytale.glass.GlassSurface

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
    rim: Boolean = true,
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
                    .then(
                        if (rim) Modifier.border(1.dp, DayTaleColors.Line, DayTaleShapes.control)
                        else Modifier,
                    )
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

/**
 * A field-shaped row for a value the user does not type: label on the left, the
 * current choice on the right, tap opens whatever picks it (date, photos). Shares
 * [DayTaleField]'s fill, radius and padding, so a form reads as one column of
 * capsules instead of one column plus a stray button.
 */
@Composable
fun DayTaleRowField(
    label: String,
    value: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    rim: Boolean = true,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(DayTaleShapes.control)
            .background(DayTaleColors.Raised)
            .then(
                if (rim) Modifier.border(1.dp, DayTaleColors.Line, DayTaleShapes.control)
                else Modifier,
            )
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 15.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            text = label,
            modifier = Modifier.weight(1f),
            style = MaterialTheme.typography.bodyLarge,
            color = DayTaleColors.Muted,
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodyLarge,
            color = if (enabled) DayTaleColors.Ink else DayTaleColors.Muted,
            maxLines = 1,
        )
    }
}

/**
 * The bar of a half sheet: 取消 on the left, the commit on the right, both grey
 * text buttons, the title centred on the sheet rather than between them. A form
 * that fills the screen needs a full-width bar; a sheet does not, and three
 * centred words say more than a 34sp heading over two fields.
 */
@Composable
fun FormSheetHeader(
    title: String,
    confirmLabel: String,
    confirmEnabled: Boolean,
    onCancel: () -> Unit,
    onConfirm: () -> Unit,
    modifier: Modifier = Modifier,
    cancelLabel: String = "取消",
) {
    Box(modifier = modifier.fillMaxWidth()) {
        GreyTextButton(
            text = cancelLabel,
            onClick = onCancel,
            color = DayTaleColors.Muted,
            modifier = Modifier.align(Alignment.CenterStart),
        )
        Text(
            text = title,
            modifier = Modifier.align(Alignment.Center),
            style = MaterialTheme.typography.titleMedium,
            color = DayTaleColors.Ink,
        )
        GreyTextButton(
            text = confirmLabel,
            onClick = onConfirm,
            enabled = confirmEnabled,
            color = if (confirmEnabled) DayTaleColors.Accent else DayTaleColors.Muted,
            modifier = Modifier.align(Alignment.CenterEnd),
        )
    }
}

/** A text button on a grey pill: the sheet bars' own control, no rim, no accent fill. */
@Composable
fun GreyTextButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    color: Color = DayTaleColors.Ink,
    enabled: Boolean = true,
) {
    Box(
        modifier = modifier
            .clip(DayTaleShapes.control)
            .background(
                if (enabled) DayTaleColors.Raised else DayTaleColors.Raised.copy(alpha = 0.5f),
            )
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 9.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelLarge,
            color = color,
            maxLines = 1,
        )
    }
}

/**
 * Text on the page, no surface of its own — for the one action that should be
 * findable but not dressed as part of a card (signing out).
 */
@Composable
fun GhostButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    color: Color = DayTaleColors.Ink,
    enabled: Boolean = true,
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .clip(DayTaleShapes.control)
            .clickable(enabled = enabled, onClick = onClick)
            .padding(vertical = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.bodyLarge,
            color = if (enabled) color else DayTaleColors.Muted,
        )
    }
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
                fontWeight = FontWeight.Medium,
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
 * Height the floating dock covers at the bottom of the tab screens.
 *
 * The bar no longer occupies layout space — it floats so the grid can scroll under
 * it — which means each scrolling tab has to add this to its own bottom padding or
 * its last row would end up behind the glass. Zero when the bar is hidden.
 */
val LocalDockInset = compositionLocalOf { 0.dp }

/**
 * The circular chrome the iOS app wraps around icon buttons.
 *
 * Renders through [GlassSurface], so the look is decided by the nearest
 * [GlassBackdropHost]: `Full`/`Frosted` where a backdrop exists, the translucent
 * gradient otherwise. Outside a host (every screen as of M1) this is exactly the
 * gradient disc it has always been.
 */
@Composable
fun GlassDisc(
    modifier: Modifier = Modifier,
    size: Dp = 44.dp,
    onClick: (() -> Unit)? = null,
    content: @Composable () -> Unit,
) {
    GlassSurface(
        shape = CircleShape,
        modifier = modifier
            .size(size)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier),
        style = DayTaleGlass.compact,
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
    GlassSurface(
        shape = CircleShape,
        modifier = modifier.height(44.dp),
        style = DayTaleGlass.compact,
    ) {
        Row(
            modifier = Modifier.fillMaxHeight(),
            verticalAlignment = Alignment.CenterVertically,
            content = content,
        )
    }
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
        DayTaleSwitch(checked = checked, onCheckedChange = onChange)
    }
}

/**
 * The app's own switch. Material 3's is 52 × 32dp with a 32dp thumb, which read
 * heavier than the 56dp rows it sits in; this one is 44 × 26dp with a 20dp thumb
 * and keeps the same two colours (Raised→Accent track, Muted→Ink thumb). The
 * 48dp box is the touch target, not the drawn pill.
 */
@Composable
fun DayTaleSwitch(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val progress by animateFloatAsState(
        targetValue = if (checked) 1f else 0f,
        animationSpec = tween(durationMillis = 180),
        label = "switch",
    )
    Box(
        modifier = modifier
            .size(48.dp)
            .clip(CircleShape)
            .toggleable(
                value = checked,
                enabled = enabled,
                role = Role.Switch,
                onValueChange = onCheckedChange,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .size(width = 44.dp, height = 26.dp)
                .clip(CircleShape)
                .background(lerp(DayTaleColors.Raised, DayTaleColors.Accent, progress))
                .border(
                    width = 1.dp,
                    color = lerp(DayTaleColors.Line, Color.Transparent, progress),
                    shape = CircleShape,
                ),
        ) {
            Box(
                modifier = Modifier
                    .padding(3.dp)
                    .offset(x = 18.dp * progress)
                    .size(20.dp)
                    .clip(CircleShape)
                    .background(lerp(DayTaleColors.Muted, DayTaleColors.Ink, progress)),
            )
        }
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
                // Row titles are Regular, matching the 液态玻璃 switch row they sit
                // next to. `titleMedium` carries Medium, and a settings list where
                // one title is a step heavier reads as a different component.
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Normal),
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

/**
 * The mark a photo wears while a page is picking photos (`PhotoSelectionMark`).
 *
 * Unpicked tiles dim, so the picked set still reads against a wall of photos;
 * a picked one keeps its full brightness and wears a filled accent disc with a
 * knock-out check. The white disc under the accent one is what the check shows
 * through — the fill cut-out is transparent otherwise.
 */
@Composable
fun PhotoSelectionMark(picked: Boolean, modifier: Modifier = Modifier) {
    Box(modifier = modifier) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = if (picked) 0f else 0.35f)),
        )
        Box(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(6.dp)
                .size(20.dp)
                .clip(CircleShape)
                .background(if (picked) DayTaleColors.Ink else Color.Black.copy(alpha = 0.35f)),
        ) {
            Icon(
                imageVector = if (picked) PhosphorIcons.CheckCircleFill else PhosphorIcons.Circle,
                contentDescription = null,
                tint = if (picked) DayTaleColors.Accent else DayTaleColors.Ink,
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}
