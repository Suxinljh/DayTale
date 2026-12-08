package top.luckysuxin.daytale.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleField
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.feature.common.appContainer

/**
 * Account deletion (`AccountDeletionView.swift`, `PRD §6.6`). Deliberately
 * heavy: the scope is spelled out, the confirmation phrase has to be typed, and
 * the current password is the only accepted proof of identity. There is no
 * cool-off, so this page is the last chance to stop.
 */
@Composable
fun AccountDeletionScreen(onBack: () -> Unit, modifier: Modifier = Modifier) {
    val container = appContainer()
    val scope = rememberCoroutineScope()
    val scroll = rememberScrollState()
    val reachedBottom by remember {
        derivedStateOf { scroll.value >= scroll.maxValue - 24 }
    }
    var confirmation by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }

    val canSubmit = reachedBottom && confirmation == PHRASE && password.isNotEmpty() && !busy

    fun submit() {
        if (!canSubmit) {
            message = "请先阅读完整的说明，并输入「$PHRASE」。"
            return
        }
        busy = true
        message = null
        scope.launch {
            runCatching { container.deleteAccount(password) }
                .onFailure {
                    busy = false
                    message = it.message ?: "注销失败，请稍后重试。"
                }
            // On success the session turns signed-out and this screen goes away
            // with the rest of the signed-in tree.
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(DayTaleColors.Paper),
    ) {
        SettingsTopBar(title = "注销账号", onBack = { if (!busy) onBack() })
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(scroll)
                .padding(horizontal = 20.dp)
                .padding(bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(
                "注销后，以下内容会被永久删除",
                style = MaterialTheme.typography.titleLarge,
                color = DayTaleColors.Ink,
            )
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                ScopeRow("账号与登录信息（邮箱、密码）")
                ScopeRow("全部相册、瞬间与照片")
                ScopeRow("照片的云端原图与缩略图")
                ScopeRow("回收站里的内容与浏览偏好")
            }

            Text(
                "删除不可恢复，没有冷静期。账号会立即无法登录，照片会在 7 个工作日内从服务器与对象存储中清理完毕。",
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Muted,
            )
            Text(
                "如果只是想换设备或暂时离开，退出登录即可；注销请仅在确定不再使用时进行。",
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Muted,
            )
            Text(
                "这台手机上尚未上传的瞬间也会随账号一起删除。",
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Muted,
            )

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(1.dp)
                    .background(DayTaleColors.Line),
            )

            Text(
                "确认注销",
                style = MaterialTheme.typography.titleLarge,
                color = DayTaleColors.Ink,
            )
            DayTaleField(
                value = confirmation,
                onValueChange = { confirmation = it },
                placeholder = "输入「$PHRASE」",
                enabled = !busy,
            )
            DayTaleField(
                value = password,
                onValueChange = { password = it },
                placeholder = "当前密码",
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                enabled = !busy,
            )

            message?.let {
                Text(
                    text = it,
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Danger,
                )
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 50.dp)
                    .clip(DayTaleShapes.control)
                    .background(
                        if (canSubmit) DayTaleColors.Danger
                        else DayTaleColors.Danger.copy(alpha = 0.35f),
                    )
                    .clickable(enabled = canSubmit, onClick = ::submit)
                    .padding(vertical = 15.dp),
                contentAlignment = Alignment.Center,
            ) {
                if (busy) {
                    CircularProgressIndicator(
                        color = DayTaleColors.Ink,
                        strokeWidth = 2.dp,
                        modifier = Modifier.padding(1.dp),
                    )
                } else {
                    Text(
                        text = "永久注销账号",
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = DayTaleColors.Ink,
                    )
                }
            }

            if (!reachedBottom) {
                Text(
                    "读完后向下滚动即可继续。",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }
            Spacer(Modifier.height(12.dp))
        }
    }
}

@Composable
private fun ScopeRow(text: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Icon(
            imageVector = PhosphorIcons.X,
            contentDescription = null,
            tint = DayTaleColors.Danger,
            modifier = Modifier.size(14.dp),
        )
        Text(
            text = text,
            style = MaterialTheme.typography.bodySmall,
            color = DayTaleColors.Ink,
        )
    }
}

private const val PHRASE = "注销账号"
