package top.luckysuxin.daytale.feature.password

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.core.auth.SessionManager
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleField
import top.luckysuxin.daytale.design.FilledButton

/**
 * The unskippable first-password screen (`PasswordSheet(required: true)` on iOS).
 * Accounts registered by email code have no password, and deletion only accepts
 * one — so this sits over the tabs until it is satisfied.
 */
@Composable
fun PasswordGateScreen(
    session: SessionManager,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()

    var password by rememberSaveable { mutableStateOf("") }
    var confirmation by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var serverMessage by remember { mutableStateOf<String?>(null) }

    val longEnough = password.length >= MIN_PASSWORD
    val matches = password == confirmation
    val hint = passwordRuleMessage(password, confirmation)

    // The gate is a door, not a page: back must not walk around it.
    BackHandler(enabled = true) { /* blocked on purpose */ }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(DayTaleColors.Paper)
            .verticalScroll(rememberScrollState())
            .imePadding()
            .statusBarsPadding()
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text(
            text = "设置密码",
            style = MaterialTheme.typography.headlineLarge,
            color = DayTaleColors.Ink,
        )
        Text(
            text = "设置密码后才能退出登录，也才能在需要时注销账号。",
            style = MaterialTheme.typography.bodySmall,
            color = DayTaleColors.Muted,
        )

        DayTaleField(
            value = password,
            onValueChange = { password = it },
            placeholder = "新密码（至少 $MIN_PASSWORD 位）",
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.Password,
                imeAction = ImeAction.Next,
            ),
        )
        DayTaleField(
            value = confirmation,
            onValueChange = { confirmation = it },
            placeholder = "再输入一次新密码",
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.Password,
                imeAction = ImeAction.Done,
            ),
        )

        hint?.let {
            Text(text = it, style = MaterialTheme.typography.bodySmall, color = DayTaleColors.Danger)
        }
        serverMessage?.let {
            Text(text = it, style = MaterialTheme.typography.bodySmall, color = DayTaleColors.Danger)
        }

        FilledButton(
            text = "设置",
            enabled = longEnough && matches,
            busy = busy,
            onClick = {
                if (!busy) {
                    busy = true
                    serverMessage = null
                    scope.launch {
                        try {
                            session.setPassword(password)
                        } catch (error: Exception) {
                            serverMessage = error.message ?: "设置失败，请稍后重试。"
                        } finally {
                            busy = false
                        }
                    }
                }
            },
        )

        Text(
            text = "密码只用于登录 DayTale，不会影响你相册里的照片。",
            style = MaterialTheme.typography.bodySmall,
            color = DayTaleColors.Muted,
        )
    }
}
