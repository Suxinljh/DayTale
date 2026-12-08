package top.luckysuxin.daytale.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.window.Dialog
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleField
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.FilledButton
import top.luckysuxin.daytale.feature.common.appContainer

/**
 * Password credential management (`PasswordSheet.swift`). Two shapes share one
 * sheet: an account registered by email code has no password yet, so it sets the
 * first one without a current-password field.
 */
@Composable
fun PasswordSheet(
    passwordSet: Boolean,
    onDismiss: () -> Unit,
    onCompleted: () -> Unit,
) {
    val container = appContainer()
    val scope = rememberCoroutineScope()
    var currentPassword by remember { mutableStateOf("") }
    var newPassword by remember { mutableStateOf("") }
    var confirmation by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }

    val isValid = newPassword.length >= 8 &&
        newPassword == confirmation &&
        (!passwordSet || currentPassword.isNotEmpty())

    fun submit() {
        if (!isValid || busy) return
        busy = true
        message = null
        scope.launch {
            runCatching {
                if (passwordSet) {
                    container.session.changePassword(currentPassword, newPassword)
                } else {
                    container.session.setPassword(newPassword)
                }
            }
                .onSuccess {
                    busy = false
                    onCompleted()
                }
                .onFailure {
                    busy = false
                    message = it.message ?: "保存失败，请稍后重试。"
                }
        }
    }

    Dialog(onDismissRequest = { if (!busy) onDismiss() }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 560.dp)
                .clip(DayTaleShapes.card)
                .background(DayTaleColors.Paper)
                .padding(20.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = if (passwordSet) "修改密码" else "设置密码",
                    style = MaterialTheme.typography.titleLarge,
                    color = DayTaleColors.Ink,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = "关闭",
                    modifier = Modifier
                        .clickable(enabled = !busy, onClick = onDismiss)
                        .padding(horizontal = 8.dp, vertical = 6.dp),
                    style = MaterialTheme.typography.labelLarge,
                    color = DayTaleColors.Muted,
                )
            }

            if (passwordSet) {
                DayTaleField(
                    value = currentPassword,
                    onValueChange = { currentPassword = it },
                    placeholder = "当前密码",
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    enabled = !busy,
                )
            }
            DayTaleField(
                value = newPassword,
                onValueChange = { newPassword = it },
                placeholder = "新密码（至少 8 位）",
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                enabled = !busy,
            )
            DayTaleField(
                value = confirmation,
                onValueChange = { confirmation = it },
                placeholder = "再输入一次新密码",
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                enabled = !busy,
            )

            when {
                confirmation.isNotEmpty() && newPassword != confirmation ->
                    Hint("两次输入的新密码不一致。")
                newPassword.isNotEmpty() && newPassword.length < 8 ->
                    Hint("新密码至少 8 位。")
            }
            message?.let { Hint(it) }

            Text(
                text = if (passwordSet) {
                    "修改后其他设备上的登录会保留，可在需要时手动退出。"
                } else {
                    "设置密码后，除邮箱验证码外也可以用密码登录；退出登录与注销账号也会解锁。"
                },
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )

            ButtonBlock(
                text = if (passwordSet) "保存" else "设置",
                enabled = isValid && !busy,
                busy = busy,
                onClick = ::submit,
            )
        }
    }
}

@Composable
private fun Hint(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.bodySmall,
        color = DayTaleColors.Danger,
    )
}

@Composable
private fun ButtonBlock(
    text: String,
    enabled: Boolean,
    busy: Boolean,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clip(DayTaleShapes.control)
            .background(
                if (enabled) DayTaleColors.Accent else DayTaleColors.Muted.copy(alpha = 0.35f),
            )
            .clickable(enabled = enabled, onClick = onClick)
            .padding(vertical = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (busy) {
            CircularProgressIndicator(
                modifier = Modifier.padding(1.dp),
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
