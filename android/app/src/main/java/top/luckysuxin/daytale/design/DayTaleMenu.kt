package top.luckysuxin.daytale.design

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties

/**
 * The app's only dropdown panel. Material's `DropdownMenu` is a light-surface
 * component: its paddings, type ramp and elevation belong to another design
 * system, so on paper-black it read as a grey system popup dropped onto the
 * page. This is the same panel the cards use — [DayTaleColors.Card] fill, one
 * hairline, 16dp corners — anchored under its trigger.
 *
 * Put it inside the `Box` that holds the trigger: the popup aligns to that box,
 * so [gap] is the distance from the trigger's top to the panel's top (44dp disc
 * plus 8dp of air by default).
 */
@Composable
fun DayTaleMenu(
    expanded: Boolean,
    onDismissRequest: () -> Unit,
    modifier: Modifier = Modifier,
    width: Dp = 196.dp,
    gap: Dp = 52.dp,
    content: @Composable ColumnScope.() -> Unit,
) {
    if (!expanded) return
    val offsetY = with(LocalDensity.current) { gap.roundToPx() }
    Popup(
        onDismissRequest = onDismissRequest,
        alignment = Alignment.TopEnd,
        offset = IntOffset(0, offsetY),
        properties = PopupProperties(focusable = true),
    ) {
        Column(
            modifier = modifier
                .width(width)
                .clip(RoundedCornerShape(16.dp))
                .background(DayTaleColors.Card)
                .border(0.8.dp, DayTaleColors.CardEdge, RoundedCornerShape(16.dp))
                .padding(vertical = 6.dp),
            content = content,
        )
    }
}

/** One action inside a [DayTaleMenu]: icon and label on one line, no ripple. */
@Composable
fun DayTaleMenuItem(
    text: String,
    icon: ImageVector? = null,
    danger: Boolean = false,
    selected: Boolean = false,
    onClick: () -> Unit,
) {
    val tint = if (danger) DayTaleColors.Danger else DayTaleColors.Ink
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (icon != null) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = tint,
                modifier = Modifier.size(18.dp),
            )
        }
        Text(
            text = text,
            modifier = Modifier.weight(1f),
            style = MaterialTheme.typography.bodyMedium,
            color = tint,
        )
        // The current choice keeps a mark, so a dropdown that opens over the row
        // it changes still says which value is live.
        if (selected) {
            Text(text = "✓", style = MaterialTheme.typography.bodyMedium, color = DayTaleColors.Accent)
        }
    }
}

/** Separates the destructive action from the rest, inset past the icons. */
@Composable
fun DayTaleMenuDivider() {
    Box(
        modifier = Modifier
            .padding(horizontal = 12.dp, vertical = 4.dp)
            .fillMaxWidth()
            .height(0.6.dp)
            .background(DayTaleColors.Line),
    )
}
