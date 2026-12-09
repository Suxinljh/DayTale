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
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import top.luckysuxin.daytale.BuildConfig
import top.luckysuxin.daytale.core.auth.SessionManager
import top.luckysuxin.daytale.core.library.MomentStore
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.core.model.AuthUser
import top.luckysuxin.daytale.core.support.Format
import top.luckysuxin.daytale.design.BackupSwitchRow
import top.luckysuxin.daytale.design.cardSurface
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.LocalDockInset
import top.luckysuxin.daytale.design.DayTaleShapes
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
            onOpenDeletion = { push(SettingsRoute.Deletion) },
            onSignOut = { showSignOut = true },
            modifier = modifier,
        )
        SettingsRoute.Backup -> BackupSettingsScreen(onBack = ::pop, modifier = modifier)
        SettingsRoute.Cache -> CacheScreen(onBack = ::pop, modifier = modifier)
        SettingsRoute.Trash -> TrashScreen(onBack = ::pop, modifier = modifier)
        SettingsRoute.Deletion -> AccountDeletionScreen(onBack = ::pop, modifier = modifier)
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
    onOpenDeletion: () -> Unit,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val container = appContainer()
    val state by vm.state.collectAsStateWithLifecycle()
    val summary by container.moments.backupSummary
        .collectAsStateWithLifecycle(initialValue = MomentStore.BackupSummary(0, 0, 0))
    val autoEnabled by container.backupSettings.autoBackupEnabled
        .collectAsStateWithLifecycle(initialValue = true)
    var cacheBytes by remember { mutableLongStateOf(0L) }
    var showFeaturedPicker by remember { mutableStateOf(false) }
    var showLayoutPicker by remember { mutableStateOf(false) }

    // Runs again whenever the hub re-enters composition — i.e. on every return
    // from cache or trash — so the figures are never a stale snapshot.
    LaunchedEffect(Unit) {
        vm.refresh()
        cacheBytes = withContext(Dispatchers.IO) { container.images.diskUsage().total }
    }

    val storage = state.settings?.storage
    val pendingMoments = summary.pendingMoments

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
                subtitle = if (debugOverlay) {
                    "档位调试标记已开启"
                } else {
                    "图标与底栏折射下层内容"
                },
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
            LinkRow(
                title = "精选相册",
                subtitle = "精选页只展示一个相册",
                trailing = featuredAlbumTitle(state.settings?.featuredAlbumId, state.albums),
                enabled = !state.saving && state.albums.isNotEmpty(),
                onClick = { showFeaturedPicker = true },
            )
            RowDivider()
            LinkRow(
                title = "照片布局",
                trailing = if (state.settings?.photoLayout == "timeline") "时间线" else "宫格",
                enabled = !state.saving,
                onClick = { showLayoutPicker = true },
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
                subtitle = if (pendingMoments > 0) {
                    "还有 $pendingMoments 个瞬间未备份 · ${summary.pendingPhotos} 张待传"
                } else {
                    null
                },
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
            val canSignOut = passwordSet == true
            RowDivider()
            LinkRow(
                title = "退出登录",
                subtitle = if (!canSignOut) "先设置密码，才能退出登录与注销账号" else null,
                enabled = canSignOut,
                chevron = false,
                danger = true,
                onClick = onSignOut,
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

        Text(
            text = "DayTale ${BuildConfig.VERSION_NAME}",
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 10.dp),
            style = MaterialTheme.typography.labelSmall,
            color = DayTaleColors.Muted,
        )
        Spacer(Modifier.height(10.dp))
    }

    if (showFeaturedPicker) {
        FeaturedAlbumPicker(
            albums = state.albums,
            selectedId = state.settings?.featuredAlbumId,
            onSelect = {
                vm.chooseFeaturedAlbum(it)
                showFeaturedPicker = false
            },
            onDismiss = { showFeaturedPicker = false },
        )
    }

    if (showLayoutPicker) {
        AlertDialog(
            onDismissRequest = { showLayoutPicker = false },
            containerColor = DayTaleColors.Raised,
            title = {
                Text("照片布局", style = MaterialTheme.typography.titleLarge, color = DayTaleColors.Ink)
            },
            text = {
                Text(
                    "打开瞬间时的默认排列。宫格适合快速翻看，时间线按拍摄顺序铺开。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    vm.setPhotoLayout("grid")
                    showLayoutPicker = false
                }) { Text("宫格", color = DayTaleColors.Ink) }
            },
            dismissButton = {
                TextButton(onClick = {
                    vm.setPhotoLayout("timeline")
                    showLayoutPicker = false
                }) { Text("时间线", color = DayTaleColors.Ink) }
            },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FeaturedAlbumPicker(
    albums: List<AlbumSummary>,
    selectedId: String?,
    onSelect: (String?) -> Unit,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = DayTaleColors.Paper,
        contentColor = DayTaleColors.Ink,
        dragHandle = { androidx.compose.material3.BottomSheetDefaults.DragHandle(color = DayTaleColors.Muted) },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                "精选相册",
                style = MaterialTheme.typography.headlineSmall,
                color = DayTaleColors.Ink,
                modifier = Modifier.padding(bottom = 8.dp),
            )
            PickRow(
                title = "最新",
                subtitle = "跟随最近更新的相册",
                selected = selectedId == null,
                onClick = { onSelect(null) },
            )
            albums.forEach { album ->
                PickRow(
                    title = album.title,
                    subtitle = "${album.momentCount} 个瞬间",
                    selected = album.id == selectedId,
                    onClick = { onSelect(album.id) },
                )
            }
        }
    }
}

@Composable
private fun PickRow(title: String, subtitle: String, selected: Boolean, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(DayTaleShapes.control)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = MaterialTheme.typography.bodyLarge, color = DayTaleColors.Ink)
            Text(subtitle, style = MaterialTheme.typography.labelSmall, color = DayTaleColors.Muted)
        }
        if (selected) Text("✓", color = DayTaleColors.Accent, fontSize = 16.sp)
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
