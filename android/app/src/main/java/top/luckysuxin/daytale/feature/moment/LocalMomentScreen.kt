package top.luckysuxin.daytale.feature.moment

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.core.db.BackupState
import top.luckysuxin.daytale.core.db.MomentRecord
import top.luckysuxin.daytale.core.backup.BackupCoordinator
import top.luckysuxin.daytale.core.db.PhotoRef
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.PhotoFilmStrip
import top.luckysuxin.daytale.design.PhotoLayout
import top.luckysuxin.daytale.design.PhotoMasonryGrid
import top.luckysuxin.daytale.design.DayTaleMenu
import top.luckysuxin.daytale.design.DayTaleMenuDivider
import top.luckysuxin.daytale.design.DayTaleMenuItem
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.LocalPhoto
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.design.PhotoSelectionMark
import top.luckysuxin.daytale.design.layoutPinch
import top.luckysuxin.daytale.design.photoAspect
import top.luckysuxin.daytale.feature.common.appContainer
import top.luckysuxin.daytale.glass.GlassBackdropHost

/**
 * A moment that lives on this phone: three-column film, tap to view, remove a
 * photo or the whole moment. Removing a photo only drops the reference; the
 * original in the system gallery is never touched (`PRD §4.3-3`).
 */
@Composable
fun LocalMomentScreen(
    localId: String,
    onBack: () -> Unit,
    onDeleted: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val container = appContainer()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val refs by container.moments.refs(localId).collectAsStateWithLifecycle(emptyList())
    val record by produceState<MomentRecord?>(null, localId) {
        value = container.moments.moment(localId)
    }
    var viewing by remember { mutableStateOf<Int?>(null) }
    var confirmingDelete by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    // Same two silhouettes as the cloud page, remembered per moment. The account's
    // 照片布局 setting seeds a freshly opened page; a switch inside the page is a
    // look, not a preference, so it is never written back.
    var layout by rememberSaveable(localId) { mutableStateOf(container.photoLayout.known()) }
    val shape = layout ?: PhotoLayout.GRID
    LaunchedEffect(localId) {
        if (layout == null) layout = container.photoLayout.current()
    }
    var backingUp by remember { mutableStateOf(false) }
    var actionMessage by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var info by remember { mutableStateOf<PhotoInfo?>(null) }
    var infoLoading by remember { mutableStateOf(false) }
    var showingInfo by remember { mutableStateOf(false) }
    var removingRef by remember { mutableStateOf<PhotoRef?>(null) }
    // Multi-select removal, the same flow as the cloud page and iOS: the menu
    // starts it, the grid becomes a set of checkable tiles, one confirm ends it.
    var selecting by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<Set<String>>(emptySet()) }
    var confirmingBulkRemoval by remember { mutableStateOf(false) }
    var bulkRemoving by remember { mutableStateOf(false) }
    val progress by container.backup.progress.collectAsStateWithLifecycle()

    fun endSelection() {
        selecting = false
        selected = emptySet()
    }

    fun toggle(refId: String) {
        selected = if (selected.contains(refId)) selected - refId else selected + refId
    }

    // One retry path for both entry points: the hero's button and the menu's
    // 立即备份, sharing the same guard so a tap cannot double the work.
    fun retryBackup() {
        if (backingUp) return
        backingUp = true
        scope.launch {
            refs.filter { it.backupState == BackupState.FAILED }
                .forEach { container.moments.retry(it) }
            runCatching { container.backup.backup(localId) }
            backingUp = false
        }
    }

    fun removeSelected() {
        val ids = selected
        if (ids.isEmpty() || bulkRemoving) return
        bulkRemoving = true
        scope.launch {
            var failed = 0
            refs.filter { ids.contains(it.refId) }.forEach { ref ->
                runCatching { container.moments.removeRef(ref) }
                    .onFailure { failed += 1 }
            }
            bulkRemoving = false
            endSelection()
            if (failed > 0) actionMessage = "有 $failed 张没有移除成功，请稍后再试。"
        }
    }

    // The photo grid is the thing the bar bends; the bar never refracts itself.
    GlassBackdropHost(
        modifier = modifier.fillMaxSize(),
        backdropContent = {
            if (refs.isEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState()),
                ) {
                    Spacer(modifier = Modifier.height(76.dp))
                    LocalMomentHero(
                        record = record,
                        refs = refs,
                        progress = progress,
                        backingUp = backingUp,
                        localId = localId,
                        onRetry = ::retryBackup,
                        modifier = Modifier.padding(horizontal = DayTaleDimens.screenPadding),
                    )
                    EmptyState(
                        title = "这个瞬间还没有照片",
                        message = "在时间线里为它添加照片。",
                    )
                }
            } else if (shape == PhotoLayout.FILM) {
                // 胶片: the hero stays pinned, the row takes the rest and snaps.
                Column(modifier = Modifier.fillMaxSize()) {
                    Spacer(modifier = Modifier.height(72.dp))
                    LocalMomentHero(
                        record = record,
                        refs = refs,
                        progress = progress,
                        backingUp = backingUp,
                        localId = localId,
                        onRetry = ::retryBackup,
                        modifier = Modifier.padding(horizontal = DayTaleDimens.screenPadding),
                    )
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .layoutPinch(shape) { next -> layout = next },
                        // The row sits on the middle line of the space under the
                        // head, as on the cloud page — not hanging from its top.
                        contentAlignment = Alignment.Center,
                    ) {
                        PhotoFilmStrip(
                            count = refs.size,
                            key = { index -> refs[index].refId },
                            aspect = { index ->
                                photoAspect(refs[index].pixelWidth, refs[index].pixelHeight)
                            },
                            onTap = { index ->
                                if (selecting) toggle(refs[index].refId) else viewing = index
                            },
                        ) { index, width, _ ->
                            val ref = refs[index]
                            LocalPhoto(
                                uri = ref.mediaUri,
                                localFile = ref.localFile,
                                width = width,
                                modifier = Modifier.fillMaxSize(),
                                contentScale = ContentScale.Fit,
                                background = Color.Black,
                            )
                            if (selecting) {
                                PhotoSelectionMark(
                                    picked = selected.contains(ref.refId),
                                    modifier = Modifier.fillMaxSize(),
                                )
                            }
                        }
                    }
                }
            } else {
                // 宫格: two staggered columns at each photo's own ratio, hero first.
                PhotoMasonryGrid(
                    count = refs.size,
                    key = { index -> refs[index].refId },
                    aspect = { index ->
                        photoAspect(refs[index].pixelWidth, refs[index].pixelHeight)
                    },
                    contentPadding = PaddingValues(
                        start = DayTaleDimens.screenPadding,
                        end = DayTaleDimens.screenPadding,
                        top = 76.dp,
                        bottom = 32.dp,
                    ),
                    horizontalSpacing = 8.dp,
                    verticalSpacing = 8.dp,
                    modifier = Modifier.layoutPinch(shape) { next -> layout = next },
                    header = {
                        LocalMomentHero(
                            record = record,
                            refs = refs,
                            progress = progress,
                            backingUp = backingUp,
                            localId = localId,
                            onRetry = ::retryBackup,
                        )
                    },
                ) { index ->
                    val ref = refs[index]
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .clickable {
                                if (selecting) toggle(ref.refId) else viewing = index
                            },
                    ) {
                        LocalPhoto(
                            uri = ref.mediaUri,
                            localFile = ref.localFile,
                            width = 120.dp,
                            modifier = Modifier.fillMaxSize(),
                            contentScale = ContentScale.Crop,
                        )
                        if (selecting) {
                            PhotoSelectionMark(
                                picked = selected.contains(ref.refId),
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                    }
                }
            }
        },
        content = {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.verticalGradient(
                            listOf(Color.Black.copy(alpha = 0.82f), Color.Transparent),
                        ),
                    )
                    .padding(horizontal = DayTaleDimens.screenPadding)
                    .padding(top = 10.dp, bottom = 18.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                GlassDisc(onClick = onBack) {
                    Icon(
                        imageVector = PhosphorIcons.CaretLeft,
                        contentDescription = null,
                        tint = DayTaleColors.Ink,
                        modifier = Modifier.size(20.dp),
                    )
                }
                Spacer(modifier = Modifier.weight(1f))
                // Selecting replaces the menu with the two verbs that end the
                // mode: cancel, or remove what the grid has marked.
                if (selecting) {
                    TextButton(onClick = { if (!bulkRemoving) endSelection() }) {
                        Text("取消", color = DayTaleColors.Muted)
                    }
                    TextButton(
                        onClick = {
                            if (!bulkRemoving && selected.isNotEmpty()) {
                                confirmingBulkRemoval = true
                            }
                        },
                        enabled = selected.isNotEmpty() && !bulkRemoving,
                    ) {
                        Text(
                            text = when {
                                bulkRemoving -> "移除中…"
                                selected.isEmpty() -> "移除"
                                else -> "移除 ${selected.size}"
                            },
                            color = if (bulkRemoving || selected.isEmpty()) {
                                DayTaleColors.Muted
                            } else {
                                DayTaleColors.Danger
                            },
                        )
                    }
                } else Box {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        // The same switch the cloud page has, in the same corner:
                        // 胶片 ⇄ 宫格, and the pinch does it too.
                        GlassDisc(
                            onClick = {
                                layout = if (shape == PhotoLayout.GRID) {
                                    PhotoLayout.FILM
                                } else {
                                    PhotoLayout.GRID
                                }
                            },
                        ) {
                            Icon(
                                imageVector = if (shape == PhotoLayout.FILM) {
                                    PhosphorIcons.SquaresFour
                                } else {
                                    PhosphorIcons.Slideshow
                                },
                                contentDescription = if (shape == PhotoLayout.FILM) {
                                    "宫格"
                                } else {
                                    "胶片"
                                },
                                tint = DayTaleColors.Ink,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                        GlassDisc(onClick = { menuOpen = true }) {
                            Icon(
                                imageVector = PhosphorIcons.DotsThree,
                                contentDescription = null,
                                tint = DayTaleColors.Ink,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                    DayTaleMenu(
                        expanded = menuOpen,
                        onDismissRequest = { menuOpen = false },
                    ) {
                        DayTaleMenuItem(text = "立即备份", icon = PhosphorIcons.CloudArrowUp) {
                            menuOpen = false
                            if (backingUp) return@DayTaleMenuItem
                            backingUp = true
                            scope.launch {
                                runCatching { container.backup.backup(localId) }
                                backingUp = false
                            }
                        }
                        DayTaleMenuItem(text = "多选移除", icon = PhosphorIcons.CheckCircleFill) {
                            menuOpen = false
                            selecting = true
                            selected = emptySet()
                        }
                        DayTaleMenuDivider()
                        DayTaleMenuItem(text = "删除瞬间", icon = PhosphorIcons.Trash, danger = true) {
                            menuOpen = false
                            confirmingDelete = true
                        }
                    }
                }
            }
        },
    )

    viewing?.let { start ->
        PhotoPager(
            count = refs.size,
            startIndex = start,
            onClose = { viewing = null },
            bottom = { index ->
                val ref = refs.getOrNull(index)
                PhotoViewerRail(
                    message = actionMessage,
                    enabled = ref != null && !busy,
                    onShare = {
                        val target = ref ?: return@PhotoViewerRail
                        if (busy) return@PhotoViewerRail
                        busy = true
                        actionMessage = null
                        scope.launch {
                            val bytes = PhotoExport.localBytes(context, target.mediaUri, target.localFile)
                            val filename = target.localFile ?: "DayTale-${target.refId}.jpg"
                            val mime = PhotoExport.mimeType(context, target.mediaUri, filename)
                            val file = bytes?.let {
                                PhotoExport.temporaryFile(context, it, filename)
                            }
                            busy = false
                            if (file == null) {
                                actionMessage = "照片读取失败，可能已不在本机。"
                            } else {
                                PhotoExport.share(context, file, mime)
                            }
                        }
                    },
                    onSave = {
                        val target = ref ?: return@PhotoViewerRail
                        if (busy) return@PhotoViewerRail
                        busy = true
                        actionMessage = null
                        scope.launch {
                            val bytes = PhotoExport.localBytes(context, target.mediaUri, target.localFile)
                            val filename = target.localFile ?: "DayTale-${target.refId}.jpg"
                            val mime = PhotoExport.mimeType(context, target.mediaUri, filename)
                            val saved = bytes != null &&
                                PhotoExport.saveToGallery(context, bytes, filename, mime)
                            busy = false
                            actionMessage = if (saved) "已保存到相册" else "保存失败，请稍后重试。"
                        }
                    },
                    onInfo = {
                        val target = ref ?: return@PhotoViewerRail
                        info = PhotoInfo.read(
                            filename = target.localFile ?: "本机照片",
                            mimeType = PhotoExport.mimeType(context, target.mediaUri, target.localFile),
                            bytes = 0,
                            width = target.pixelWidth.takeIf { it > 0 },
                            height = target.pixelHeight.takeIf { it > 0 },
                            capturedAt = target.capturedAt,
                            data = null,
                        )
                        infoLoading = true
                        showingInfo = true
                        scope.launch {
                            val bytes = PhotoExport.localBytes(context, target.mediaUri, target.localFile)
                            if (bytes != null) {
                                info = PhotoInfo.read(
                                    filename = target.localFile ?: "本机照片",
                                    mimeType = PhotoExport.mimeType(context, target.mediaUri, target.localFile),
                                    bytes = bytes.size.toLong(),
                                    width = target.pixelWidth.takeIf { it > 0 },
                                    height = target.pixelHeight.takeIf { it > 0 },
                                    capturedAt = target.capturedAt,
                                    data = bytes,
                                )
                            }
                            infoLoading = false
                        }
                    },
                    onDelete = {
                        removingRef = ref
                    },
                )
            },
        ) { index ->
            val ref: PhotoRef = refs.getOrNull(index) ?: return@PhotoPager
            LocalPhoto(
                uri = ref.mediaUri,
                localFile = ref.localFile,
                width = 1080.dp,
                modifier = Modifier.fillMaxSize(),
                contentScale = ContentScale.Fit,
                background = DayTaleColors.Paper,
            )
        }
    }

    if (showingInfo) {
        PhotoInfoSheet(
            info = info,
            loading = infoLoading,
            onDismiss = { showingInfo = false },
        )
    }

    removingRef?.let { target ->
        AlertDialog(
            onDismissRequest = { removingRef = null },
            containerColor = DayTaleColors.Raised,
            title = {
                Text("从瞬间中移除？", style = MaterialTheme.typography.titleLarge, color = DayTaleColors.Ink)
            },
            text = {
                Text(
                    "只会删除 DayTale 里的引用，系统相册中的照片不会动。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    removingRef = null
                    scope.launch {
                        container.moments.removeRef(target)
                        viewing = null
                    }
                }) { Text("移除", color = DayTaleColors.Danger) }
            },
            dismissButton = {
                TextButton(onClick = { removingRef = null }) {
                    Text("取消", color = DayTaleColors.Muted)
                }
            },
        )
    }

    if (confirmingBulkRemoval) {
        AlertDialog(
            onDismissRequest = { confirmingBulkRemoval = false },
            containerColor = DayTaleColors.Raised,
            title = {
                Text(
                    "移除这 ${selected.size} 张照片？",
                    style = MaterialTheme.typography.titleLarge,
                    color = DayTaleColors.Ink,
                )
            },
            text = {
                Text(
                    "只从瞬间里移出，系统相册里的照片会保留。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmingBulkRemoval = false
                    removeSelected()
                }) { Text("移除", color = DayTaleColors.Danger) }
            },
            dismissButton = {
                TextButton(onClick = { confirmingBulkRemoval = false }) {
                    Text("取消", color = DayTaleColors.Muted)
                }
            },
        )
    }

    if (confirmingDelete) {
        AlertDialog(
            onDismissRequest = { confirmingDelete = false },
            containerColor = DayTaleColors.Raised,
            title = {
                Text("删除这个瞬间？", style = MaterialTheme.typography.titleLarge, color = DayTaleColors.Ink)
            },
            text = {
                Text(
                    "只删除 DayTale 里的记录与引用，系统相册里的照片不会动。已备份的内容需要到网页端删除。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmingDelete = false
                    scope.launch {
                        container.moments.delete(localId)
                        onDeleted()
                    }
                }) { Text("删除", color = DayTaleColors.Danger) }
            },
            dismissButton = {
                TextButton(onClick = { confirmingDelete = false }) {
                    Text("取消", color = DayTaleColors.Muted)
                }
            },
        )
    }
}

/**
 * The moment's own head: date, title, backup state, details, and the retry path
 * when some photos failed. Extracted because both silhouettes show it — the grid
 * scrolls it away as a full-width first row, the film pins it above the strip.
 */
@Composable
private fun LocalMomentHero(
    record: MomentRecord?,
    refs: List<PhotoRef>,
    progress: BackupCoordinator.Progress?,
    backingUp: Boolean,
    localId: String,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(top = 4.dp, bottom = 10.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            text = record?.eventDate ?: "—",
            style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.4.sp),
            color = DayTaleColors.Muted,
        )
        Text(
            text = record?.title.orEmpty(),
            style = MaterialTheme.typography.displayLarge,
            color = DayTaleColors.Ink,
        )
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val mine = progress?.takeIf { it.localId == localId }
            val busy = mine != null || backingUp
            Text(
                text = when {
                    mine != null -> "备份中 ${mine.done}/${mine.total}"
                    backingUp -> "备份中"
                    else -> "${refs.size} 张照片"
                },
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Muted,
            )
            if (!busy) {
                val backedUp = record?.isBackedUp == true
                Text(
                    text = if (backedUp) "已备份" else "仅本机",
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(DayTaleColors.Raised)
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                    style = MaterialTheme.typography.labelSmall,
                    color = if (backedUp) DayTaleColors.Muted else DayTaleColors.Ink,
                )
            }
        }
        record?.details?.takeIf { it.isNotBlank() }?.let { details ->
            Text(
                text = details,
                style = MaterialTheme.typography.bodyMedium,
                color = DayTaleColors.Muted,
            )
        }
        val failed = refs.filter { it.backupState == BackupState.FAILED }
        if (failed.isNotEmpty()) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = "${failed.size} 张备份失败：${failed.first().failureReason ?: "上传失败"}",
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Danger,
                )
                TextButton(onClick = onRetry) { Text("重试", color = DayTaleColors.Accent) }
            }
        }
    }
}
