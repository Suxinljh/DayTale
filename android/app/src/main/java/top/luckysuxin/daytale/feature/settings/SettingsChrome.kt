package top.luckysuxin.daytale.feature.settings

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.PhosphorIcons

/**
 * A pushed settings page's own bar. Settings hides the tab bar for these, so the
 * page carries the back affordance itself — no system toolbar sits above it.
 *
 * The way back is the same 44dp arrow disc every pushed page wears, and the
 * title is centred on the bar instead of trailing the button: a settings page is
 * a place, and the header should name it before it offers a way out.
 */
@Composable
fun SettingsTopBar(
    title: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    trailing: (@Composable () -> Unit)? = null,
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = DayTaleDimens.screenPadding)
            .padding(top = 10.dp, bottom = 12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            GlassDisc(onClick = onBack) {
                Icon(
                    imageVector = PhosphorIcons.CaretLeft,
                    contentDescription = "返回",
                    tint = DayTaleColors.Ink,
                    modifier = Modifier.size(20.dp),
                )
            }
            Spacer(Modifier.weight(1f))
            trailing?.invoke()
        }
        // The title is centred on the bar itself, not on what the two ends leave
        // over, so every settings page names itself in the same place.
        Text(
            text = title,
            modifier = Modifier
                .align(Alignment.Center)
                .fillMaxWidth()
                .padding(horizontal = 56.dp),
            style = MaterialTheme.typography.titleLarge,
            color = DayTaleColors.Ink,
            textAlign = TextAlign.Center,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
