package top.luckysuxin.daytale.feature.signin

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.core.auth.SessionManager
import top.luckysuxin.daytale.design.BrandFontFamily
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleField
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.FilledButton
import top.luckysuxin.daytale.design.MessageLine
import top.luckysuxin.daytale.design.TextLink

private enum class SignInMode(val label: String) {
    Code("邮箱验证码"),
    Password("密码"),
}

/**
 * Sign-in mirrors the Web flow: email OTP is the baseline (it also registers
 * unknown addresses), password is the opt-in path for accounts that set one.
 * Ported from `SignInView.swift`.
 */
@Composable
fun SignInScreen(
    session: SessionManager,
    legalUrl: (String) -> String,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    val uriHandler = LocalUriHandler.current

    var mode by rememberSaveable { mutableStateOf(SignInMode.Code) }
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var code by rememberSaveable { mutableStateOf("") }
    var codeSent by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var failed by remember { mutableStateOf(false) }

    val canSubmit = email.contains("@") && when (mode) {
        SignInMode.Code -> if (codeSent) code.length >= 4 else true
        SignInMode.Password -> password.isNotEmpty()
    }
    val actionTitle = when (mode) {
        SignInMode.Code -> if (codeSent) "登录" else "发送验证码"
        SignInMode.Password -> "登录"
    }

    fun submit() {
        if (!canSubmit || busy) return
        busy = true
        failed = false
        message = null
        scope.launch {
            try {
                when (mode) {
                    SignInMode.Code -> if (codeSent) {
                        session.signInWithCode(email, code)
                    } else {
                        session.requestCode(email)
                        codeSent = true
                        message = "验证码已发送，请查收邮箱。"
                    }

                    SignInMode.Password -> session.signInWithPassword(email, password)
                }
            } catch (error: Exception) {
                failed = true
                message = error.message ?: "操作失败，请稍后重试。"
            } finally {
                busy = false
            }
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(DayTaleColors.Paper)
            .verticalScroll(rememberScrollState())
            .imePadding()
            .statusBarsPadding()
            .padding(horizontal = 24.dp)
            .padding(top = 24.dp, bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(26.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                text = "DayTale",
                fontFamily = BrandFontFamily,
                fontWeight = FontWeight.Bold,
                fontSize = 34.sp,
                color = DayTaleColors.Ink,
            )
            Text(
                text = "Every day has a story.",
                style = MaterialTheme.typography.bodyMedium,
                color = DayTaleColors.Muted,
            )
            Text(
                text = "把日子，留成故事。",
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Muted,
            )
        }

        // Two modes, one page: the segmented control is the only switch.
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(DayTaleShapes.control)
                .background(DayTaleColors.Raised.copy(alpha = 0.5f))
                .padding(4.dp),
        ) {
            SignInMode.entries.forEach { item ->
                val selected = mode == item
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(DayTaleShapes.segment)
                        .background(if (selected) DayTaleColors.Raised else Color.Transparent)
                        .clickable {
                            if (mode != item) {
                                mode = item
                                codeSent = false
                                code = ""
                                message = null
                                failed = false
                            }
                        }
                        .padding(vertical = 10.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = item.label,
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Medium,
                        color = if (selected) DayTaleColors.Ink else DayTaleColors.Muted,
                    )
                }
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            DayTaleField(
                value = email,
                onValueChange = { email = it },
                placeholder = "邮箱",
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Email,
                    imeAction = ImeAction.Next,
                ),
            )

            when (mode) {
                SignInMode.Code -> if (codeSent) {
                    DayTaleField(
                        value = code,
                        onValueChange = { code = it },
                        placeholder = "6 位验证码",
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Number,
                            imeAction = ImeAction.Done,
                        ),
                    )
                    Text(
                        text = "换一个邮箱 / 重新发送",
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable {
                                codeSent = false
                                code = ""
                                message = null
                                failed = false
                            },
                        style = MaterialTheme.typography.bodySmall,
                        color = DayTaleColors.Muted,
                    )
                }

                SignInMode.Password -> DayTaleField(
                    value = password,
                    onValueChange = { password = it },
                    placeholder = "密码",
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Password,
                        imeAction = ImeAction.Done,
                    ),
                )
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            FilledButton(
                text = actionTitle,
                enabled = canSubmit,
                busy = busy,
                onClick = ::submit,
            )
            message?.let { MessageLine(text = it, isError = failed) }
        }

        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                text = "继续即表示你已阅读并同意",
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Muted,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                TextLink(text = "《用户协议》") { uriHandler.openUri(legalUrl("terms")) }
                Text(
                    text = "与",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
                TextLink(text = "《隐私政策》") { uriHandler.openUri(legalUrl("privacy")) }
            }
        }

    }
}
