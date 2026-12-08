package top.luckysuxin.daytale.feature.main

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.BuildConfig
import top.luckysuxin.daytale.core.backup.AutoBackupEngine
import top.luckysuxin.daytale.core.auth.SessionManager
import top.luckysuxin.daytale.core.model.AuthUser
import top.luckysuxin.daytale.design.BackupSwitchRow
import top.luckysuxin.daytale.design.BrandFontFamily
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.LinkRow
import top.luckysuxin.daytale.design.SectionHeader
import top.luckysuxin.daytale.feature.albums.AlbumsTab
import top.luckysuxin.daytale.feature.common.appContainer

private data class Tab(val label: String, val icon: ImageVector)

private val Tabs = listOf(
    Tab("精选", Icons.Filled.Star),
    Tab("相册", Icons.Filled.List),
    Tab("设置", Icons.Filled.Settings),
)

/**
 * The three tabs from `MainTabView`. Featured and Albums are honest placeholders
 * until M2 brings the library in; Settings already owns the account section, so
 * signing out is reachable in this build.
 */
@Composable
fun MainScreen(
    session: SessionManager,
    user: AuthUser,
    modifier: Modifier = Modifier,
) {
    var selection by rememberSaveable { mutableIntStateOf(0) }
    // An album and everything under it are their own place: the tab bar yields
    // to them, as `toolbar(.hidden, for: .tabBar)` does on iOS.
    var chromeHidden by remember { mutableStateOf(false) }
    val passwordSet by session.passwordSet.collectAsStateWithLifecycle()

    Scaffold(
        modifier = modifier.fillMaxSize(),
        containerColor = DayTaleColors.Paper,
        bottomBar = {
            if (!chromeHidden) NavigationBar(containerColor = DayTaleColors.Raised, tonalElevation = 0.dp) {
                Tabs.forEachIndexed { index, tab ->
                    NavigationBarItem(
                        selected = selection == index,
                        onClick = { selection = index },
                        icon = { Icon(tab.icon, contentDescription = tab.label) },
                        label = {
                            Text(tab.label, fontSize = 11.sp)
                        },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = DayTaleColors.Accent,
                            selectedTextColor = DayTaleColors.Accent,
                            unselectedIconColor = DayTaleColors.Muted,
                            unselectedTextColor = DayTaleColors.Muted,
                            indicatorColor = Color.Transparent,
                        ),
                    )
                }
            }
        },
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            when (selection) {
                0 -> FeaturedPlaceholder()
                1 -> AlbumsTab(onImmersiveChange = { chromeHidden = it })
                else -> SettingsTab(
                    session = session,
                    user = user,
                    passwordSet = passwordSet,
                )
            }
        }
    }
}

@Composable
private fun FeaturedPlaceholder() {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = DayTaleDimens.screenPadding)
            .padding(top = 8.dp),
    ) {
        Text(
            text = "DayTale",
            fontFamily = BrandFontFamily,
            fontWeight = FontWeight.Bold,
            fontSize = 34.sp,
            color = DayTaleColors.Ink,
        )
        Text(
            text = "Every day has a story.",
            style = MaterialTheme.typography.bodySmall,
            color = DayTaleColors.Muted,
        )
        EmptyState(
            title = "还没有相册",
            message = "在「相册」中创建第一个相册，把照片留成故事。",
            modifier = Modifier.padding(top = 24.dp),
        )
        Text(
            text = "精选相册的胶片视图会在下一步接入；先在「相册」里翻看它们。",
            modifier = Modifier.padding(top = 8.dp),
            style = MaterialTheme.typography.bodySmall,
            color = DayTaleColors.Muted,
        )
    }
}

@Composable
private fun AlbumsPlaceholder() {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = DayTaleDimens.screenPadding)
            .padding(top = 6.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "我的相册",
                modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.displayMedium,
                color = DayTaleColors.Ink,
            )
            GlassDisc(onClick = {}) {
                Text("+", fontSize = 22.sp, color = DayTaleColors.Ink)
            }
        }
        EmptyState(
            title = "还没有相册",
            message = "相册列表与新建相册会在下一步接入。",
            modifier = Modifier.padding(top = 24.dp),
        )
    }
}

@Composable
private fun SettingsTab(
    session: SessionManager,
    user: AuthUser,
    passwordSet: Boolean?,
) {
    var confirmingSignOut by remember { mutableStateOf(false) }
    val container = appContainer()
    val scope = rememberCoroutineScope()
    val autoBackup by container.backupSettings.autoBackupEnabled
        .collectAsStateWithLifecycle(initialValue = true)
    val wifiOnly by container.backupSettings.wifiOnly
        .collectAsStateWithLifecycle(initialValue = true)
    val backupStatus by container.autoBackup.status.collectAsStateWithLifecycle()
    val backupError by container.autoBackup.lastError.collectAsStateWithLifecycle()
    val backupStatusText = when (val status = backupStatus) {
        is AutoBackupEngine.Status.Running -> "备份中…"
        is AutoBackupEngine.Status.Waiting -> status.reason
        AutoBackupEngine.Status.Idle ->
            if (!autoBackup) "已关闭" else backupError ?: "暂无待备份"
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = DayTaleDimens.screenPadding)
            .padding(top = 6.dp, bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            text = "设置",
            style = MaterialTheme.typography.displayMedium,
            color = DayTaleColors.Ink,
            modifier = Modifier.padding(bottom = 8.dp),
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(DayTaleShapes.card)
                .background(DayTaleColors.Raised)
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .clip(CircleShape)
                    .background(DayTaleColors.Paper)
                    .padding(horizontal = 14.dp, vertical = 14.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = displayName(user).take(1).uppercase(),
                    style = MaterialTheme.typography.titleMedium,
                    color = DayTaleColors.Ink,
                )
            }
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(
                    text = displayName(user),
                    style = MaterialTheme.typography.bodyLarge,
                    color = DayTaleColors.Ink,
                )
                Text(
                    text = user.email,
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            }
        }

        SectionHeader(title = "备份", modifier = Modifier.padding(top = 8.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(DayTaleShapes.card)
                .background(DayTaleColors.Raised),
        ) {
            BackupSwitchRow(
                title = "自动备份",
                subtitle = "照片上传后才会离开这台手机。",
                checked = autoBackup,
                onChange = { enabled ->
                    scope.launch {
                        container.backupSettings.setAutoBackupEnabled(enabled)
                        // Turning the switch on is the user asking for it now, not
                        // at the next launch: pump as soon as the value lands.
                        if (enabled) container.autoBackup.pump()
                    }
                },
            )
            BackupSwitchRow(
                title = "仅在 Wi-Fi 下备份",
                subtitle = if (wifiOnly) "移动数据下暂停上传。" else "也会使用移动数据。",
                checked = wifiOnly,
                onChange = { value ->
                    scope.launch {
                        container.backupSettings.setWifiOnly(value)
                        container.autoBackup.pump()
                    }
                },
            )
            LinkRow(
                title = "立即备份",
                trailing = backupStatusText,
                onClick = {
                    scope.launch { container.backupSettings.setAutoBackupEnabled(true) }
                    container.autoBackup.pump(manual = true)
                },
            )
            LinkRow(title = "回收站", trailing = "下一步接入", enabled = false)
        }

        SectionHeader(title = "账号", modifier = Modifier.padding(top = 8.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(DayTaleShapes.card)
                .background(DayTaleColors.Raised),
        ) {
            LinkRow(
                title = if (passwordSet == false) "设置密码" else "修改密码",
                subtitle = if (passwordSet == false) "目前只能用邮箱验证码登录" else null,
                trailing = "下一步接入",
                enabled = false,
            )
            LinkRow(title = "注销账号", trailing = "下一步接入", enabled = false)
        }

        val canSignOut = passwordSet == true
        Text(
            text = "退出登录",
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 12.dp)
                .clickable(enabled = canSignOut) { confirmingSignOut = true },
            style = MaterialTheme.typography.labelLarge,
            color = if (canSignOut) DayTaleColors.Danger.copy(alpha = 0.9f) else DayTaleColors.Muted,
        )
        if (!canSignOut) {
            Text(
                text = "先设置密码，才能退出登录与注销账号",
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )
        }

        Text(
            text = "DayTale ${BuildConfig.VERSION_NAME}",
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 8.dp),
            style = MaterialTheme.typography.labelSmall,
            color = DayTaleColors.Muted,
        )
    }

    if (confirmingSignOut) {
        AlertDialog(
            onDismissRequest = { confirmingSignOut = false },
            containerColor = DayTaleColors.Raised,
            title = {
                Text("退出登录？", style = MaterialTheme.typography.titleLarge, color = DayTaleColors.Ink)
            },
            text = {
                Text(
                    "本地缓存的照片会被清除，云端数据不受影响。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmingSignOut = false
                    session.signOut()
                }) {
                    Text("退出", color = DayTaleColors.Danger)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmingSignOut = false }) {
                    Text("取消", color = DayTaleColors.Muted)
                }
            },
        )
    }
}

/** Accounts registered by email code use the local part as their name. */
private fun displayName(user: AuthUser): String {
    val name = user.name
    if (!name.isNullOrEmpty()) return name
    return user.email.substringBefore('@').ifEmpty { "—" }
}
