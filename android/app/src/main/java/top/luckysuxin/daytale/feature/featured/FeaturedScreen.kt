package top.luckysuxin.daytale.feature.featured

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.core.backup.AutoBackupEngine
import top.luckysuxin.daytale.core.library.MomentStore
import top.luckysuxin.daytale.core.library.TimelineEntry
import top.luckysuxin.daytale.core.library.id
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.design.cardSurface
import top.luckysuxin.daytale.design.BrandFontFamily
import top.luckysuxin.daytale.design.CoverImage
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.ErrorState
import top.luckysuxin.daytale.design.FilledButton
import top.luckysuxin.daytale.design.OfflineBanner
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.feature.cloud.CloudMomentScreen
import top.luckysuxin.daytale.feature.common.appContainer
import top.luckysuxin.daytale.feature.common.containerViewModel
import top.luckysuxin.daytale.feature.imports.ImportScreen
import top.luckysuxin.daytale.feature.moment.LocalMomentScreen

private sealed interface FeaturedRoute {
    data object Page : FeaturedRoute
    data class LocalMoment(val localId: String) : FeaturedRoute
    data class CloudMoment(val moment: MomentSummary) : FeaturedRoute
    data class Import(val albumId: String) : FeaturedRoute
}

/**
 * The first tab: a film strip of the featured album (`FeaturedView.swift`).
 * Moment pages and import push onto this tab's own stack, so the tab bar yields
 * to them exactly as it does inside Albums.
 */
@Composable
fun FeaturedTab(modifier: Modifier = Modifier, onImmersiveChange: (Boolean) -> Unit = {}) {
    var stack by remember { mutableStateOf<List<FeaturedRoute>>(listOf(FeaturedRoute.Page)) }

    fun push(route: FeaturedRoute) {
        stack = stack + route
    }

    fun pop() {
        if (stack.size > 1) stack = stack.dropLast(1)
    }

    BackHandler(enabled = stack.size > 1) { pop() }
    LaunchedEffect(stack.size) { onImmersiveChange(stack.size > 1) }
    DisposableEffect(Unit) { onDispose { onImmersiveChange(false) } }

    when (val route = stack.last()) {
        FeaturedRoute.Page -> FeaturedScreen(
            onOpenLocal = { push(FeaturedRoute.LocalMoment(it)) },
            onOpenCloud = { push(FeaturedRoute.CloudMoment(it)) },
            onImport = { push(FeaturedRoute.Import(it)) },
            modifier = modifier,
        )
        is FeaturedRoute.LocalMoment -> LocalMomentScreen(
            localId = route.localId,
            onBack = ::pop,
            onDeleted = ::pop,
            modifier = modifier,
        )
        is FeaturedRoute.CloudMoment -> CloudMomentScreen(
            moment = route.moment,
            onBack = ::pop,
            onChanged = {},
            onDeleted = ::pop,
            modifier = modifier,
        )
        is FeaturedRoute.Import -> ImportScreen(
            albumId = route.albumId,
            onCancel = ::pop,
            onCreated = {
                pop()
                push(FeaturedRoute.LocalMoment(it))
            },
            modifier = modifier,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FeaturedScreen(
    onOpenLocal: (String) -> Unit,
    onOpenCloud: (MomentSummary) -> Unit,
    onImport: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val container = appContainer()
    val vm = containerViewModel<FeaturedViewModel> {
        FeaturedViewModel(it.library, it.moments, it.offline)
    }
    val state by vm.state.collectAsStateWithLifecycle()
    val actionError by vm.actionError.collectAsStateWithLifecycle()
    val summary by container.moments.backupSummary
        .collectAsStateWithLifecycle(initialValue = MomentStore.BackupSummary(0, 0, 0))
    val backupStatus by container.autoBackup.status.collectAsStateWithLifecycle()
    val backupError by container.autoBackup.lastError.collectAsStateWithLifecycle()
    val autoEnabled by container.backupSettings.autoBackupEnabled
        .collectAsStateWithLifecycle(initialValue = true)
    val wifiOnly by container.backupSettings.wifiOnly
        .collectAsStateWithLifecycle(initialValue = true)
    val lastBackupAt by container.backupSettings.lastBackupAt
        .collectAsStateWithLifecycle(initialValue = 0L)

    // A fixed 226dp strip left the middle of a tall phone empty; the reel now
    // takes about a third of the viewport, clamped for small screens.
    val stripHeight = (LocalConfiguration.current.screenHeightDp * 0.34f)
        .coerceIn(220f, 340f).dp
    val haptic = LocalHapticFeedback.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    var focusedId by remember(state.activeAlbum?.id) { mutableStateOf<String?>(null) }
    var showBackupSheet by remember { mutableStateOf(false) }
    var showAlbumSheet by remember { mutableStateOf(false) }
    var showNudge by remember { mutableStateOf(false) }
    var nudgeChecked by remember { mutableStateOf(false) }

    // Insert-a-moment choreography: the strip opens a slot after the current
    // focal moment, the add button flies into it, and only then does the slot
    // accept a tap. The flight is a measured rect, not a matched transition —
    // the slot does not exist until it is scrolled in.
    var insertAnchorId by remember { mutableStateOf<String?>(null) }
    var slotContentVisible by remember { mutableStateOf(false) }
    var buttonRect by remember { mutableStateOf<Rect?>(null) }
    var slotRect by remember { mutableStateOf<Rect?>(null) }
    var rootRect by remember { mutableStateOf<Rect?>(null) }
    var flightStart by remember { mutableStateOf<Rect?>(null) }
    var flightEnd by remember { mutableStateOf<Rect?>(null) }
    val flight = remember { Animatable(1f) }

    LaunchedEffect(Unit) {
        container.autoBackup.pump()
        vm.refresh()
    }

    LaunchedEffect(state.entries, focusedId) {
        if (state.entries.isEmpty()) {
            focusedId = null
        } else if (focusedId == null || state.entries.none { it.id == focusedId }) {
            focusedId = state.entries.last().id
        }
    }

    LaunchedEffect(state.loading, summary.totalMoments, autoEnabled) {
        if (!state.loading && !nudgeChecked && autoEnabled && summary.totalMoments > 0) {
            nudgeChecked = true
            showNudge = container.nudge.shouldPrompt(summary)
        }
    }

    LaunchedEffect(actionError) {
        actionError?.let {
            // The error is shown inline; clearing it lets a later retry speak again.
            delay(4_000)
            vm.clearActionError()
        }
    }

    val stripMoments = remember(state.entries) { state.entries.map { it.toStripMoment() } }
    val displayed = state.entries.firstOrNull { it.id == focusedId }
        ?: state.entries.lastOrNull()
    val displayedAnchored = insertAnchorId?.let { id ->
        state.entries.firstOrNull { it.id == id }
    } ?: displayed

    val badgeMode = when {
        !autoEnabled -> BackupBadgeMode.Off
        backupStatus is AutoBackupEngine.Status.Running -> BackupBadgeMode.Running
        backupError != null && summary.pendingMoments > 0 -> BackupBadgeMode.Failure
        summary.pendingMoments > 0 -> BackupBadgeMode.Waiting
        else -> BackupBadgeMode.Success
    }

    fun cancelInsert() {
        insertAnchorId = null
        slotContentVisible = false
        flightStart = null
        flightEnd = null
        slotRect = null
    }

    fun beginInsert() {
        val album = state.activeAlbum ?: return
        if (stripMoments.isEmpty()) {
            onImport(album.id)
            return
        }
        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        insertAnchorId = focusedId ?: stripMoments.last().id
        slotContentVisible = false
    }

    // The flight starts once both boxes are known. Waiting on slotRect matters:
    // the strip has to scroll the slot into the middle first.
    LaunchedEffect(insertAnchorId) {
        val anchor = insertAnchorId ?: return@LaunchedEffect
        if (anchor.isEmpty()) return@LaunchedEffect
        val start = run {
            var rect = buttonRect
            var waited = 0
            while ((rect == null || slotRect == null) && waited < 1_200) {
                delay(16)
                waited += 16
                rect = buttonRect
            }
            rect
        } ?: return@LaunchedEffect
        val end = slotRect ?: return@LaunchedEffect
        flightStart = start
        flightEnd = end
        delay(80)
        flight.snapTo(0f)
        flight.animateTo(1f, spring(dampingRatio = 0.78f, stiffness = 420f))
        slotContentVisible = true
        delay(200)
        // The slot owns the tile now; the flying copy is just a memory.
        flightStart = null
        flightEnd = null
    }

    LaunchedEffect(state.activeAlbum?.id) {
        if (insertAnchorId != null) cancelInsert()
    }

    val flightRect = if (flightStart != null && flightEnd != null && flight.value < 1f) {
        lerpRect(flightStart!!, flightEnd!!, flight.value)
    } else {
        null
    }

    // The slot has its own back: a tap elsewhere closes it, but a phone user
    // reaching for the system back expects the same thing.
    BackHandler(enabled = insertAnchorId != null) { cancelInsert() }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(DayTaleColors.Paper)
            .onGloballyPositioned { rootRect = it.boundsInWindow() },
    ) {
        // A tap anywhere that is not a control closes the slot, as the Web does.
        Box(
            modifier = Modifier
                .matchParentSize()
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                ) {
                    if (insertAnchorId != null) cancelInsert()
                },
        )

        PullToRefreshBox(
            isRefreshing = state.refreshing,
            onRefresh = vm::refresh,
            modifier = Modifier.fillMaxSize(),
        ) {
            // Three bands, top to bottom: the titles, the reel, the pair of
            // actions. Everything but the masthead centres, so the page reads as
            // one column instead of a left stack over an empty bottom third.
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = DayTaleDimens.screenPadding)
                    .padding(top = 8.dp, bottom = 10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "DayTale",
                            fontFamily = BrandFontFamily,
                            fontWeight = FontWeight.Bold,
                            fontSize = 32.sp,
                            color = DayTaleColors.Ink,
                        )
                        Text(
                            text = "一个瞬间，一段时光。",
                            style = MaterialTheme.typography.labelSmall,
                            color = DayTaleColors.Muted,
                        )
                    }
                    BackupBadge(mode = badgeMode, onClick = { showBackupSheet = true })
                }

                Spacer(Modifier.height(18.dp))

                AlbumHeading(
                    title = state.activeAlbum?.title ?: "还没有相册",
                    canSwitch = state.albums.isNotEmpty(),
                    onSwitch = { showAlbumSheet = true },
                )

                if (state.stale && state.staleAt > 0) {
                    Spacer(Modifier.height(12.dp))
                    OfflineBanner(savedAt = state.staleAt)
                }

                // The middle band owns the leftover height: the reel sits in its
                // centre, and it only scrolls when a short screen cannot hold it.
                BoxWithConstraints(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(top = 6.dp),
                ) {
                    val bandHeight = maxHeight
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState())
                            .heightIn(min = maxHeight),
                        verticalArrangement = Arrangement.Center,
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        when {
                            state.loading && state.entries.isEmpty() -> Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(240.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                CircularProgressIndicator(
                                    color = DayTaleColors.Muted,
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.size(22.dp),
                                )
                            }
                            state.error != null && state.entries.isEmpty() -> ErrorState(
                                message = state.error.orEmpty(),
                                onRetry = vm::refresh,
                            )
                            state.entries.isEmpty() -> EmptyState(
                                title = "这里还很安静",
                                message = if (state.activeAlbum == null) {
                                    "先在「相册」里创建一个相册，把照片留成故事。"
                                } else {
                                    "这个相册还没有瞬间。点「添加」，把今天放进来。"
                                },
                            )
                            else -> {
                                MomentCaption(entry = displayedAnchored)
                                Spacer(Modifier.height(14.dp))
                                FilmStrip(
                                    moments = stripMoments,
                                    focusedId = focusedId,
                                    onFocusChange = { id ->
                                        if (focusedId != id) {
                                            focusedId = id
                                            haptic.performHapticFeedback(
                                                HapticFeedbackType.TextHandleMove,
                                            )
                                        }
                                    },
                                    // Never taller than the band it lives in, so a
                                    // short screen shrinks the reel instead of
                                    // scrolling a poster-size strip.
                                    height = (bandHeight - 96.dp)
                                        .coerceAtMost(stripHeight)
                                        .coerceAtLeast(140.dp),
                                    onOpen = { strip ->
                                        val entry = state.entries.firstOrNull {
                                            it.id == strip.id
                                        }
                                        when (entry) {
                                            is TimelineEntry.Local ->
                                                onOpenLocal(entry.record.localId)
                                            is TimelineEntry.Cloud ->
                                                onOpenCloud(entry.moment)
                                            null -> Unit
                                        }
                                    },
                                    insertAfterId = insertAnchorId,
                                    slotContentVisible = slotContentVisible,
                                    scrollEnabled = insertAnchorId == null,
                                    onSlotBounds = { slotRect = it },
                                    onSlotTap = {
                                        val album = state.activeAlbum
                                        if (album != null) onImport(album.id)
                                    },
                                    onReachEnd = vm::loadMore,
                                )

                                actionError?.let {
                                    Spacer(Modifier.height(10.dp))
                                    Text(
                                        text = it,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = DayTaleColors.Danger,
                                    )
                                }

                                if (state.activeAlbum == null) {
                                    Spacer(Modifier.height(10.dp))
                                    Text(
                                        text = "先在「相册」里创建一个相册，才能添加瞬间。",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = DayTaleColors.Muted,
                                    )
                                }
                            }
                        }
                    }
                }

                if (state.entries.isNotEmpty()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 10.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        // While the slot is open the pair is meaningless — one of
                        // them is already flying — so it becomes the way back.
                        if (insertAnchorId != null) {
                            CancelAddButton(onClick = ::cancelInsert)
                        } else {
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                SquareAction(
                                    label = "查看",
                                    enabled = displayed != null,
                                    onClick = {
                                        when (val entry = displayed) {
                                            is TimelineEntry.Local ->
                                                onOpenLocal(entry.record.localId)
                                            is TimelineEntry.Cloud ->
                                                onOpenCloud(entry.moment)
                                            null -> Unit
                                        }
                                    },
                                ) { EyeGlyph() }
                                SquareAction(
                                    label = "添加",
                                    enabled = state.activeAlbum != null,
                                    onClick = ::beginInsert,
                                    modifier = Modifier.onGloballyPositioned {
                                        buttonRect = it.boundsInWindow()
                                    },
                                ) { AddGlyph() }
                            }
                        }
                    }
                }
            }
        }

        // The flying tile: start at the button's box, land on the slot's box.
        val rect = flightRect
        val root = rootRect
        if (rect != null && root != null) {
            Box(
                modifier = Modifier
                    .offset {
                        IntOffset(
                            (rect.left - root.left).roundToInt(),
                            (rect.top - root.top).roundToInt(),
                        )
                    }
                    .size(
                        width = with(density) { rect.width.toDp() },
                        height = with(density) { rect.height.toDp() },
                    )
                    .clip(RoundedCornerShape(14.dp))
                    .background(DayTaleColors.Raised)
                    .border(1.dp, DayTaleColors.Line, RoundedCornerShape(14.dp)),
                contentAlignment = Alignment.Center,
            ) {
                AddGlyph(glyphSize = 20.dp)
            }
        }
    }

    if (showBackupSheet) {
        BackupSheet(
            summary = summary,
            status = backupStatus,
            lastError = backupError,
            autoEnabled = autoEnabled,
            wifiOnly = wifiOnly,
            lastBackupAt = lastBackupAt,
            onToggleAuto = { enabled ->
                // Turning it on is the user asking for a backup now, not at the
                // next launch; turning it off stops only new work.
                scope.launch {
                    container.backupSettings.setAutoBackupEnabled(enabled)
                    if (enabled) container.autoBackup.pump()
                }
            },
            onToggleWifi = { value ->
                scope.launch {
                    container.backupSettings.setWifiOnly(value)
                    container.autoBackup.pump()
                }
            },
            onBackupNow = { container.autoBackup.pump(manual = true) },
            onDismiss = { showBackupSheet = false },
        )
    }

    if (showAlbumSheet) {
        AlbumPickerSheet(
            albums = state.albums,
            activeId = state.activeAlbum?.id,
            onSelect = {
                vm.selectAlbum(it)
                showAlbumSheet = false
            },
            onDismiss = { showAlbumSheet = false },
        )
    }

    if (showNudge) {
        BackupNudgeDialog(
            onBackupNow = {
                scope.launch { container.nudge.recordPrompt() }
                showNudge = false
                showBackupSheet = true
                container.autoBackup.pump(manual = true)
            },
            onLater = {
                scope.launch { container.nudge.recordPrompt() }
                showNudge = false
            },
            onNever = {
                scope.launch { container.nudge.dismissForever() }
                showNudge = false
            },
        )
    }
}

/**
 * The featured album, centred under the masthead. The switch moved from a right
 * -hand pill to a chip under the title: a button parked at the edge broke the
 * single centred column the page is built on.
 */
@Composable
private fun AlbumHeading(title: String, canSwitch: Boolean, onSwitch: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            text = "精选相册",
            style = MaterialTheme.typography.labelSmall,
            color = DayTaleColors.Muted,
        )
        Text(
            text = title,
            style = MaterialTheme.typography.headlineSmall,
            color = DayTaleColors.Ink,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (canSwitch) {
            Text(
                text = "更换",
                modifier = Modifier
                    .padding(top = 2.dp)
                    .clip(CircleShape)
                    .border(0.8.dp, DayTaleColors.Line, CircleShape)
                    .clickable(onClick = onSwitch)
                    .padding(horizontal = 12.dp, vertical = 5.dp),
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
            )
        }
    }
}

/** Date, title, blurb and count of the moment in focus — centred as one block. */
@Composable
private fun MomentCaption(entry: TimelineEntry?) {
    Text(
        text = displayedDate(entry),
        style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.4.sp),
        color = DayTaleColors.Muted,
    )
    Text(
        text = entry?.title().orEmpty(),
        modifier = Modifier.padding(top = 6.dp),
        style = MaterialTheme.typography.headlineMedium,
        color = DayTaleColors.Ink,
        textAlign = TextAlign.Center,
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
    )
    entry?.detail()?.takeIf { it.isNotBlank() }?.let { detail ->
        Text(
            text = detail,
            modifier = Modifier.padding(top = 6.dp),
            style = MaterialTheme.typography.bodySmall,
            color = DayTaleColors.Muted,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
    val unbacked = entry is TimelineEntry.Local && entry.record.remoteMomentId == null
    Text(
        text = "${entry?.photoCount() ?: 0} 张照片" + if (unbacked) " · 尚未备份" else "",
        modifier = Modifier.padding(top = 6.dp),
        style = MaterialTheme.typography.labelSmall,
        color = DayTaleColors.Muted,
    )
}

/** The way out of the insert slot; the pair of actions stands down while it is open. */
@Composable
private fun CancelAddButton(onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .clip(CircleShape)
            .background(DayTaleColors.Raised)
            .border(0.8.dp, DayTaleColors.Line, CircleShape)
            .clickable(onClick = onClick)
            .padding(horizontal = 18.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(
            imageVector = PhosphorIcons.X,
            contentDescription = null,
            tint = DayTaleColors.Ink,
            modifier = Modifier.size(16.dp),
        )
        Text(
            text = "取消添加",
            style = MaterialTheme.typography.labelLarge,
            color = DayTaleColors.Ink,
        )
    }
}

@Composable
private fun SquareAction(
    label: String,
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    glyph: @Composable () -> Unit,
) {
    Box(
        modifier = modifier
            .size(46.dp)
            .clip(RoundedCornerShape(13.dp))
            .background(DayTaleColors.Raised)
            .border(1.dp, DayTaleColors.Line, RoundedCornerShape(13.dp))
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Box(modifier = Modifier.alpha(if (enabled) 1f else 0.35f)) {
            glyph()
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AlbumPickerSheet(
    albums: List<AlbumSummary>,
    activeId: String?,
    onSelect: (String) -> Unit,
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
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                "选择精选相册",
                style = MaterialTheme.typography.headlineSmall,
                color = DayTaleColors.Ink,
                modifier = Modifier.padding(bottom = 8.dp),
            )
            Text(
                "精选页只展示一个相册。切换不会移动或删除任何照片。",
                style = MaterialTheme.typography.labelSmall,
                color = DayTaleColors.Muted,
                modifier = Modifier.padding(bottom = 8.dp),
            )
            albums.forEach { album ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(DayTaleShapes.control)
                        .clickable { onSelect(album.id) }
                        .padding(horizontal = 12.dp, vertical = 13.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = album.title,
                            style = MaterialTheme.typography.bodyLarge,
                            color = DayTaleColors.Ink,
                        )
                        Text(
                            text = "${album.momentCount} 个瞬间 · ${album.photoCount} 张照片",
                            style = MaterialTheme.typography.labelSmall,
                            color = DayTaleColors.Muted,
                        )
                    }
                    if (album.id == activeId) {
                        Text("✓", color = DayTaleColors.Accent)
                    }
                }
            }
        }
    }
}

@Composable
private fun BackupNudgeDialog(
    onBackupNow: () -> Unit,
    onLater: () -> Unit,
    onNever: () -> Unit,
) {
    androidx.compose.ui.window.Dialog(onDismissRequest = onLater) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .cardSurface()
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                "把照片备份到云端？",
                style = MaterialTheme.typography.titleLarge,
                color = DayTaleColors.Ink,
            )
            Text(
                "照片现在只在这台手机上。开启备份后，云端会保留一份，换手机也不会丢。",
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Muted,
            )
            FilledButton(text = "去备份", onClick = onBackupNow)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                TextButton(onClick = onNever) {
                    Text("不再提醒", color = DayTaleColors.Muted, fontSize = 13.sp)
                }
                TextButton(onClick = onLater) {
                    Text("以后再说", color = DayTaleColors.Ink, fontSize = 13.sp)
                }
            }
        }
    }
}

private fun TimelineEntry.title(): String = when (this) {
    is TimelineEntry.Local -> record.title
    is TimelineEntry.Cloud -> moment.title
}

private fun TimelineEntry.detail(): String = when (this) {
    is TimelineEntry.Local -> record.details.orEmpty()
    is TimelineEntry.Cloud -> moment.description.orEmpty()
}

private fun TimelineEntry.photoCount(): Int = photoCount

private fun displayedDate(entry: TimelineEntry?): String {
    val day = entry?.eventDate ?: return ""
    val parts = day.split("-")
    return if (parts.size == 3) {
        val month = parts[1].toIntOrNull() ?: return day
        val date = parts[2].toIntOrNull() ?: return day
        "${parts[0]} 年 $month 月 $date 日"
    } else {
        day
    }
}

/** Local records carry pixel sizes on their covers; cloud rows carry them flat. */
private fun TimelineEntry.toStripMoment(): StripMoment = when (this) {
    is TimelineEntry.Local -> StripMoment(
        id = record.localId,
        title = record.title,
        eventDate = record.eventDate,
        photoCount = photoCount,
        cover = covers.firstOrNull(),
        coverWidth = coverWidth,
        coverHeight = coverHeight,
    )
    is TimelineEntry.Cloud -> StripMoment(
        id = moment.id,
        title = moment.title,
        eventDate = moment.eventDate,
        photoCount = moment.photoCount,
        cover = CoverImage.Remote(moment.displayCoverUrl),
        coverAssetId = moment.coverAssetId,
        coverWidth = moment.coverWidth,
        coverHeight = moment.coverHeight,
    )
}

/** Ease in between two measured boxes; the spring lives in the progress value. */
private fun lerpRect(start: Rect, end: Rect, t: Float): Rect {
    fun lerp(a: Float, b: Float) = a + (b - a) * t
    return Rect(
        left = lerp(start.left, end.left),
        top = lerp(start.top, end.top),
        right = lerp(start.right, end.right),
        bottom = lerp(start.bottom, end.bottom),
    )
}
