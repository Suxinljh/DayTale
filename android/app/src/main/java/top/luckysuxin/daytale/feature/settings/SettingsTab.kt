package top.luckysuxin.daytale.feature.settings

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import top.luckysuxin.daytale.BuildConfig
import top.luckysuxin.daytale.core.auth.SessionManager
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.core.model.AuthUser
import top.luckysuxin.daytale.core.support.Format
import top.luckysuxin.daytale.design.BackupSwitchRow
import top.luckysuxin.daytale.design.cardSurface
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.LocalDockInset
import top.luckysuxin.daytale.design.DayTaleMenu
import top.luckysuxin.daytale.design.DayTaleMenuItem
import top.luckysuxin.daytale.design.GhostButton
import top.luckysuxin.daytale.design.LinkRow
import top.luckysuxin.daytale.design.RowDivider
import top.luckysuxin.daytale.design.SectionHeader
import top.luckysuxin.daytale.glass.GlassMonitor
import top.luckysuxin.daytale.glass.GlassSettings
import top.luckysuxin.daytale.design.StatCard
import top.luckysuxin.daytale.feature.common.appContainer
import top.luckysuxin.daytale.feature.common.containerViewModel

private sealed interface SettingsRoute {
    data object Page : SettingsRoute
    data object Backup : SettingsRoute
    data object Cache : SettingsRoute
    data object Trash : SettingsRoute
    data object Deletion : SettingsRoute
}

/**
 * Settings, and the pages it owns. The hub is the only place the account exits
 * from, so it stays a real page rather than a sheet over another tab
 * (`SettingsView.swift`).
 */
@Composable
fun SettingsTab(
    session: SessionManager,
    user: AuthUser,
    passwordSet: Boolean?,
    modifier: Modifier = Modifier,
    onImmersiveChange: (Boolean) -> Unit = {},
) {
    val container = appContainer()
    val vm = containerViewModel<SettingsViewModel> { SettingsViewModel(it.library, it.offline) }
    val scope = rememberCoroutineScope()
    var stack by remember { mutableStateOf<List<SettingsRoute>>(listOf(SettingsRoute.Page)) }
    var showSignOut by remember { mutableStateOf(false) }
    var showPassword by remember { mutableStateOf(false) }
    var showUpdate by remember { mutableStateOf(false) }

    // Device-local, so it is read here rather than from the account settings payload.
    val glassEnabled by container.glassPrefs.enabled.collectAsStateWithLifecycle(initialValue = true)

    fun push(route: SettingsRoute) {
        stack = stack + route
    }

    fun pop() {
        if (stack.size > 1) stack = stack.dropLast(1)
    }

    BackHandler(enabled = stack.size > 1) { pop() }
    LaunchedEffect(stack.size) { onImmersiveChange(stack.size > 1) }
    DisposableEffect(Unit) { onDispose { onImmersiveChange(false) } }

    when (val route = stack.last()) {
        SettingsRoute.Page -> SettingsHome(
            session = session,
            user = user,
            passwordSet = passwordSet,
            vm = vm,
            glassEnabled = glassEnabled,
            onToggleGlass = { on ->
                // Apply first: the DataStore write is a round trip through IO, and a
                // switch that lags its own tap reads as broken.
                GlassSettings.enabled = on
                // Switching on is a request to try again, not a request to be told
                // what the last screen scroll thought of it.
                if (on) {
                    GlassSettings.forgetDegradation()
                    GlassMonitor.forgetPolicy()
                }
                scope.launch { container.glassPrefs.setEnabled(on) }
            },
            onOpenBackup = { push(SettingsRoute.Backup) },
            onOpenCache = { push(SettingsRoute.Cache) },
            onOpenTrash = { push(SettingsRoute.Trash) },
            onOpenPassword = { showPassword = true },
            onOpenUpdate = { showUpdate = true },
            onOpenDeletion = { push(SettingsRoute.Deletion) },
            onSignOut = { showSignOut = true },
            modifier = modifier,
        )
        SettingsRoute.Backup -> BackupSettingsScreen(onBack = ::pop, modifier = modifier)
        SettingsRoute.Cache -> CacheScreen(onBack = ::pop, modifier = modifier)
        SettingsRoute.Trash -> TrashScreen(onBack = ::pop, modifier = modifier)
        SettingsRoute.Deletion -> AccountDeletionScreen(onBack = ::pop, modifier = modifier)
    }

    if (showUpdate) {
        UpdateSheet(onDismiss = { showUpdate = false })
    }

    if (showPassword) {
        PasswordSheet(
            passwordSet = passwordSet != false,
            onDismiss = { showPassword = false },
            onCompleted = {
                showPassword = false
                scope.launch { container.session.refreshPasswordState() }
            },
        )
    }

    if (showSignOut) {
        AlertDialog(
            onDismissRequest = { showSignOut = false },
            containerColor = DayTaleColors.Raised,
            title = {
                Text("退出登录？", style = MaterialTheme.typography.titleLarge, color = DayTaleColors.Ink)
            },
            text = {
                Text(
                    "本地缓存的照片会被清除，云端数据不受影响。本机尚未上传的瞬间会保留。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    showSignOut = false
                    session.signOut()
                }) {
                    Text("退出", color = DayTaleColors.Danger)
                }
            },
            dismissButton = {
                TextButton(onClick = { showSignOut = false }) {
                    Text("取消", color = DayTaleColors.Muted)
                }
            },
        )
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun SettingsHome(
    session: SessionManager,
    user: AuthUser,
    passwordSet: Boolean?,
    vm: SettingsViewModel,
    glassEnabled: Boolean,
    onToggleGlass: (Boolean) -> Unit,
    onOpenBackup: () -> Unit,
    onOpenCache: () -> Unit,
    onOpenTrash: () -> Unit,
    onOpenPassword: () -> Unit,
    onOpenUpdate: () -> Unit,
    onOpenDeletion: () -> Unit,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val container = appContainer()
    val state by vm.state.collectAsStateWithLifecycle()
    val autoEnabled by container.backupSettings.autoBackupEnabled
        .collectAsStateWithLifecycle(initialValue = true)
    var cacheBytes by remember { mutableLongStateOf(0L) }
    // Filled by the one silent check MainScreen runs at launch; null until then.
    val pendingUpdate by container.updateCenter.latest.collectAsStateWithLifecycle()

    // Runs again whenever the hub re-enters composition — i.e. on every return
    // from cache or trash — so the figures are never a stale snapshot.
    LaunchedEffect(Unit) {
        vm.refresh()
        cacheBytes = withContext(Dispatchers.IO) { container.images.diskUsage().total }
    }

    val storage = state.settings?.storage

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = DayTaleDimens.screenPadding)
            .padding(top = 6.dp, bottom = 40.dp + LocalDockInset.current),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            text = "设置",
            // The hub keeps a bare large title: same sans as every other heading
            // now, one step below Bold so it does not shout over the cards.
            style = MaterialTheme.typography.displayLarge.copy(
                letterSpacing = (-0.5).sp,
            ),
            color = DayTaleColors.Ink,
            modifier = Modifier.padding(bottom = 6.dp),
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .cardSurface(edge = false)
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
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(
                    text = displayName(user),
                    style = MaterialTheme.typography.bodyLarge,
                    color = DayTaleColors.Ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = user.email,
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        SectionHeader(title = "偏好", modifier = Modifier.padding(top = 10.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .cardSurface(edge = false),
        ) {
            // Long-press is the door to the tuning chip: nothing in a shipped build
            // advertises it, and tapping the row still means "toggle".
            var debugOverlay by remember { mutableStateOf(GlassSettings.debugOverlay) }
            BackupSwitchRow(
                title = "液态玻璃",
                subtitle = if (debugOverlay) "档位调试标记已开启" else null,
                checked = glassEnabled,
                onChange = onToggleGlass,
                modifier = Modifier.combinedClickable(
                    onClick = { onToggleGlass(!glassEnabled) },
                    onLongClick = {
                        debugOverlay = !debugOverlay
                        GlassSettings.debugOverlay = debugOverlay
                    },
                ),
            )
            RowDivider()
            // The two preference rows are the same component: same row, same
            // in-place dropdown, so neither opens a sheet or a dialog over the page
            // just to answer a one-of-two question.
            ChoiceRow(
                title = "精选相册",
                current = featuredAlbumTitle(state.settings?.featuredAlbumId, state.albums),
                choices = buildList {
                    add(Choice("最新", null))
                    state.albums.forEach { add(Choice(it.title, it.id)) }
                },
                selectedValue = state.settings?.featuredAlbumId,
                enabled = !state.saving && state.albums.isNotEmpty(),
                onSelect = { vm.chooseFeaturedAlbum(it) },
            )
            RowDivider()
            ChoiceRow(
                title = "照片布局",
                current = if (state.settings?.photoLayout == "timeline") "时间线" else "宫格",
                choices = listOf(Choice("宫格", "grid"), Choice("时间线", "timeline")),
                selectedValue = state.settings?.photoLayout ?: "grid",
                enabled = !state.saving,
                onSelect = { vm.setPhotoLayout(it ?: "grid") },
            )
        }
        Text(
            "打开任意瞬间时的默认排列。在瞬间页面临时切换不会改这里。",
            style = MaterialTheme.typography.labelSmall,
            color = DayTaleColors.Muted,
            modifier = Modifier.padding(horizontal = 4.dp),
        )

        SectionHeader(title = "云端存储", modifier = Modifier.padding(top = 10.dp))
        if (storage != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatCard(
                    edge = false,
                    label = "已使用",
                    value = Format.bytes(storage.bytesUsed),
                    note = "共 ${Format.bytes(storage.bytesLimit)}",
                    modifier = Modifier.weight(1f),
                )
                StatCard(
                    edge = false,
                    label = "照片",
                    value = "${storage.photoCount} 张",
                    note = "已上传",
                    modifier = Modifier.weight(1f),
                )
                StatCard(
                    edge = false,
                    label = "上传中",
                    value = "${storage.pendingPhotoCount} 张",
                    note = if (storage.pendingPhotoCount > 0) {
                        Format.bytes(storage.pendingBytes)
                    } else {
                        "暂无"
                    },
                    modifier = Modifier.weight(1f),
                )
            }
        } else {
            Text(
                if (state.loading) "读取中…" else "暂时无法读取存储信息。",
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Muted,
            )
        }

        SectionHeader(title = "备份", modifier = Modifier.padding(top = 10.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .cardSurface(edge = false),
        ) {
            LinkRow(
                title = "备份设置",
                trailing = if (autoEnabled) "自动" else "手动",
                onClick = onOpenBackup,
            )
        }

        SectionHeader(title = "回收站", modifier = Modifier.padding(top = 10.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .cardSurface(edge = false),
        ) {
            LinkRow(
                title = "已删除的内容",
                subtitle = (storage?.trashItemCount ?: 0).takeIf { it > 0 }
                    ?.let { "$it 项 · 保留 7 天" },
                onClick = onOpenTrash,
            )
        }

        SectionHeader(title = "本地缓存", modifier = Modifier.padding(top = 10.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .cardSurface(edge = false),
        ) {
            LinkRow(
                title = "图片缓存",
                trailing = Format.bytes(cacheBytes),
                onClick = onOpenCache,
            )
        }

        SectionHeader(title = "账号", modifier = Modifier.padding(top = 10.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .cardSurface(edge = false),
        ) {
            LinkRow(
                title = if (passwordSet == false) "设置密码" else "修改密码",
                subtitle = if (passwordSet == false) "目前只能用邮箱验证码登录" else null,
                enabled = passwordSet != null,
                onClick = onOpenPassword,
            )
            RowDivider()
            LinkRow(
                title = "注销账号",
                subtitle = if (passwordSet == false) "先设置密码，才能注销账号" else null,
                enabled = passwordSet == true,
                onClick = onOpenDeletion,
            )
        }

        // Leaving is not one more row of the account card: it is the action that
        // ends the session, so it stands alone as text with no surface behind it.
        GhostButton(
            text = "退出登录",
            onClick = onSignOut,
            color = DayTaleColors.Danger,
            enabled = passwordSet == true,
            modifier = Modifier.padding(top = 2.dp),
        )
        if (passwordSet != true) {
            Text(
                text = "先设置密码，才能退出登录与注销账号",
                modifier = Modifier.fillMaxWidth(),
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
                textAlign = TextAlign.Center,
            )
        }

        state.error?.let {
            Text(
                text = it,
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Danger,
                modifier = Modifier.clickable { vm.clearError() },
            )
        }

        SectionHeader(title = "关于", modifier = Modifier.padding(top = 10.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .cardSurface(edge = false),
        ) {
            LinkRow(
                title = "检查更新",
                trailing = pendingUpdate?.let { "可更新 ${it.versionName}" }
                    ?: "v${BuildConfig.VERSION_NAME}",
                onClick = onOpenUpdate,
            )
        }

        Text(
            text = "DayTale ${BuildConfig.VERSION_NAME}",
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 18.dp),
            style = MaterialTheme.typography.labelSmall,
            color = DayTaleColors.Muted,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(10.dp))
    }

}

/** One value a [ChoiceRow] can take; `value` null means "no explicit choice". */
private data class Choice(val title: String, val value: String?)

/**
 * A settings row whose value is picked from a short list, opened as a dropdown
 * under the row itself. 精选相册 and 照片布局 are the same question — which one of
 * a few — so they are the same row, and answering one never covers the page with
 * a sheet or a dialog.
 */
@Composable
private fun ChoiceRow(
    title: String,
    current: String,
    choices: List<Choice>,
    selectedValue: String?,
    enabled: Boolean = true,
    onSelect: (String?) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    Box {
        LinkRow(
            title = title,
            trailing = current,
            enabled = enabled,
            onClick = { open = true },
        )
        DayTaleMenu(
            expanded = open,
            onDismissRequest = { open = false },
            width = 220.dp,
        ) {
            choices.forEach { choice ->
                DayTaleMenuItem(
                    text = choice.title,
                    selected = choice.value == selectedValue,
                    onClick = {
                        open = false
                        onSelect(choice.value)
                    },
                )
            }
        }
    }
}

private fun featuredAlbumTitle(id: String?, albums: List<AlbumSummary>): String {
    if (id == null) return "最新"
    return albums.firstOrNull { it.id == id }?.title ?: "最新"
}

/** Accounts registered by email code use the local part as their name. */
private fun displayName(user: AuthUser): String {
    val name = user.name
    if (!name.isNullOrEmpty()) return name
    return user.email.substringBefore('@').ifEmpty { "—" }
}
