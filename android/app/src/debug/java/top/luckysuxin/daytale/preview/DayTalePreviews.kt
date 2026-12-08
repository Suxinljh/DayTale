package top.luckysuxin.daytale.preview

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleTheme
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.LinkRow
import top.luckysuxin.daytale.design.RowDivider
import top.luckysuxin.daytale.design.SectionHeader

/**
 * Design-system previews. They exist so the type ramp, the grouped-card read
 * and the glass buttons can be checked in Android Studio without a device —
 * the real screens need a ViewModel and a signed-in session, which previews
 * cannot supply.
 */
@Preview(name = "Type + grouped card", widthDp = 390, heightDp = 844)
@Composable
private fun DesignLanguagePreview() {
    DayTaleTheme {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(DayTaleColors.Paper)
                .padding(horizontal = 20.dp, vertical = 24.dp),
        ) {
            Text("我们的2026", style = MaterialTheme.typography.displayLarge)
            Spacer(Modifier.height(6.dp))
            Text("添加瞬间", style = MaterialTheme.typography.headlineMedium)
            Spacer(Modifier.height(4.dp))
            Text(
                "梅子黄时雨，把今天放进来。衬线标题、常规字重，和 iPhone 上读到的一样。",
                style = MaterialTheme.typography.bodyMedium,
                color = DayTaleColors.Muted,
            )

            Spacer(Modifier.height(28.dp))
            SectionHeader("偏好")
            Spacer(Modifier.height(8.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(DayTaleColors.Raised),
            ) {
                LinkRow(title = "精选相册", subtitle = "精选页只展示一个相册", trailing = "我们的2026")
                RowDivider()
                LinkRow(title = "照片布局", trailing = "宫格")
                RowDivider()
                LinkRow(title = "修改密码")
                RowDivider()
                LinkRow(title = "退出登录", chevron = false, danger = true)
            }

            Spacer(Modifier.height(28.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                GlassDisc { Icon(PhosphorIcons.GearSix, contentDescription = null, tint = DayTaleColors.Ink) }
                GlassDisc {
                    Icon(
                        imageVector = PhosphorIcons.X,
                        contentDescription = null,
                        tint = DayTaleColors.Ink,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
    }
}

@Preview(name = "Glass disc", widthDp = 200, heightDp = 120)
@Composable
private fun GlassDiscPreview() {
    DayTaleTheme {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .background(DayTaleColors.Paper),
            horizontalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            GlassDisc {
                Icon(
                    imageVector = PhosphorIcons.CaretLeft,
                    contentDescription = null,
                    tint = DayTaleColors.Ink,
                    modifier = Modifier.size(20.dp),
                )
            }
            GlassDisc {
                Icon(
                    imageVector = PhosphorIcons.Plus,
                    contentDescription = null,
                    tint = DayTaleColors.Ink,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}
