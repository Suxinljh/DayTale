package top.luckysuxin.daytale.feature.moment

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.GlassDisc

/**
 * Full-screen pager shared by local and cloud moments. The caller supplies the
 * page content so this file never needs to know where the bytes live.
 *
 * It is a dialog rather than an overlay inside the tab: the tab bar and the
 * album's header must disappear entirely while a photo is open (`fullScreenCover`
 * on iOS), and a child composable cannot reach outside its own tab.
 */
@Composable
fun PhotoPager(
    count: Int,
    startIndex: Int,
    onClose: () -> Unit,
    trailing: @Composable (() -> Unit)? = null,
    page: @Composable (index: Int) -> Unit,
) {
    val pagerState = rememberPagerState(
        initialPage = startIndex.coerceIn(0, (count - 1).coerceAtLeast(0)),
        pageCount = { count },
    )
    Dialog(
        onDismissRequest = onClose,
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false,
        ),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(DayTaleColors.Paper),
        ) {
            HorizontalPager(state = pagerState, modifier = Modifier.fillMaxSize()) { index ->
                page(index)
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .windowInsetsPadding(WindowInsets.statusBars)
                    .padding(horizontal = DayTaleDimens.screenPadding)
                    .padding(top = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                GlassDisc(onClick = onClose) {
                    Text("×", fontSize = 18.sp, color = DayTaleColors.Ink)
                }
                Box(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "${pagerState.currentPage + 1} / $count",
                        style = MaterialTheme.typography.labelMedium,
                        color = DayTaleColors.Muted,
                    )
                }
                trailing?.invoke()
            }
        }
    }
}
