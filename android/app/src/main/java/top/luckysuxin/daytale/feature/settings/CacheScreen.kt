package top.luckysuxin.daytale.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import top.luckysuxin.daytale.core.images.ImagePipeline
import top.luckysuxin.daytale.core.support.Format
import top.luckysuxin.daytale.design.cardSurface
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.FilledButton
import top.luckysuxin.daytale.design.SectionHeader
import top.luckysuxin.daytale.design.StatCard
import top.luckysuxin.daytale.feature.common.appContainer

/**
 * Local image cache (`CacheView.swift`). This page frees bytes, never photos:
 * the cloud originals and the system gallery are untouched, and a cleared
 * thumbnail simply downloads again.
 */
@Composable
fun CacheScreen(onBack: () -> Unit, modifier: Modifier = Modifier) {
    val container = appContainer()
    val scope = rememberCoroutineScope()
    var usage by remember { mutableStateOf(ImagePipeline.DiskUsage(0, 0)) }
    var confirming by remember { mutableStateOf(false) }
    var clearing by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        usage = withContext(Dispatchers.IO) { container.images.diskUsage() }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(DayTaleColors.Paper),
    ) {
        SettingsTopBar(title = "图片缓存", onBack = onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 40.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "缩略图与原图的本地副本，用于让翻看不必等网络。",
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Muted,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatCard(
                    edge = false,
                    label = "缩略图",
                    value = Format.bytes(usage.thumbnails),
                    note = "上限 200 MB",
                    modifier = Modifier.weight(1f),
                )
                StatCard(
                    edge = false,
                    label = "原图",
                    value = Format.bytes(usage.originals),
                    note = "上限 300 MB",
                    modifier = Modifier.weight(1f),
                )
                StatCard(
                    edge = false,
                    label = "合计",
                    value = Format.bytes(usage.total),
                    note = "上限 500 MB",
                    modifier = Modifier.weight(1f),
                )
            }

            SectionHeader(title = "自动清理", modifier = Modifier.padding(top = 8.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .cardSurface(edge = false)
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                CacheRule("缓存超过上限时，先清掉最久没看的图片。")
                CacheRule("退出登录会清空整个账号的本地缓存。")
                CacheRule("清理不会删除云端照片，也不会动系统相册。")
            }

            FilledButton(
                text = if (usage.total > 0) "清理缓存" else "没有可清理的缓存",
                onClick = { confirming = true },
                enabled = usage.total > 0 && !clearing,
                busy = clearing,
            )

            Text(
                text = "清理后再次打开瞬间会重新下载，第一次可能稍慢。",
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )
            Spacer(Modifier.height(8.dp))
        }
    }

    if (confirming) {
        AlertDialog(
            onDismissRequest = { confirming = false },
            containerColor = DayTaleColors.Raised,
            title = {
                Text("清理图片缓存？", style = MaterialTheme.typography.titleLarge, color = DayTaleColors.Ink)
            },
            text = {
                Text(
                    "将释放 ${Format.bytes(usage.total)}。云端照片与本机相册不受影响。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirming = false
                    clearing = true
                    scope.launch {
                        withContext(Dispatchers.IO) { container.images.clearDisk() }
                        usage = withContext(Dispatchers.IO) { container.images.diskUsage() }
                        clearing = false
                    }
                }) {
                    Text("清理", color = DayTaleColors.Danger)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirming = false }) {
                    Text("取消", color = DayTaleColors.Muted)
                }
            },
        )
    }
}

@Composable
private fun CacheRule(text: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("·", color = DayTaleColors.Muted)
        Text(
            text = text,
            style = MaterialTheme.typography.bodySmall,
            color = DayTaleColors.Muted,
        )
    }
}
