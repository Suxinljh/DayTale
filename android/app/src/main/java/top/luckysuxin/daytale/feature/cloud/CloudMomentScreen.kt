package top.luckysuxin.daytale.feature.cloud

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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridItemSpan
import androidx.compose.foundation.lazy.staggeredgrid.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import top.luckysuxin.daytale.core.library.Page
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.core.model.PhotoAsset
import top.luckysuxin.daytale.core.networking.ImageVariant
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.ErrorState
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.GlassGroup
import top.luckysuxin.daytale.design.GlassGroupAction
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.design.PhotoLayout
import top.luckysuxin.daytale.design.PhotoSelectionMark
import top.luckysuxin.daytale.design.RemotePhoto
import top.luckysuxin.daytale.design.layoutPinch
import top.luckysuxin.daytale.feature.common.appContainer
import top.luckysuxin.daytale.glass.GlassBackdropHost
import top.luckysuxin.daytale.feature.moment.PhotoExport
import top.luckysuxin.daytale.feature.moment.PhotoInfo
import top.luckysuxin.daytale.feature.moment.PhotoInfoSheet
import top.luckysuxin.daytale.feature.moment.LocalMomentScreen
import top.luckysuxin.daytale.feature.moment.PhotoViewerRail
import top.luckysuxin.daytale.feature.moment.PhotoPager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * A moment that lives in the cloud: the grid and the pager plus the two writes
 * the API accepts without touching assets — title/date/description and delete.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CloudMomentScreen(
    moment: MomentSummary,
    onBack: () -> Unit,
    onChanged: () -> Unit,
    onDeleted: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val container = appContainer()
    val scope = rememberCoroutineScope()
    val context = androidx.compose.ui.platform.LocalContext.current
    var detail by remember { mutableStateOf(moment) }
    var reload by remember { mutableIntStateOf(0) }
    val result by produceState<Result<Page<PhotoAsset>>?>(null, moment.id, reload) {
        value = runCatching { container.library.momentAssets(moment.id) }
    }
    var viewing by remember { mutableStateOf<Int?>(null) }
    var editing by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    var confirmingDelete by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var actionMessage by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var info by remember { mutableStateOf<PhotoInfo?>(null) }
    var infoLoading by remember { mutableStateOf(false) }
    var showingInfo by remember { mutableStateOf(false) }
    var deletingAsset by remember { mutableStateOf<PhotoAsset?>(null) }
    var addingPhotos by remember { mutableStateOf(false) }
    var layout by rememberSaveable(moment.id) { mutableStateOf(container.photoLayout.known()) }
    val shape = layout ?: PhotoLayout.GRID
    LaunchedEffect(moment.id) {
        if (layout == null) layout = container.photoLayout.current()
    }
    var refreshing by remember { mutableStateOf(false) }
    // Multi-select removal (`MomentView.swift`): the same flow the local page
    // runs, so the two detail pages behave like one.
    var selecting by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<Set<String>>(emptySet()) }
    var confirmingBulkRemoval by remember { mutableStateOf(false) }
    var bulkRemoving by remember { mutableStateOf(false) }
    val haptics = androidx.compose.ui.platform.LocalHapticFeedback.current
    var twinId by remember { mutableStateOf<String?>(null) }
    val assets = result?.getOrNull()?.items.orEmpty()
    LaunchedEffect(result) { if (result != null) refreshing = false }

    // The twin and the picker take over the whole screen: both edit this same
    // moment, so keeping them here leaves one back path.
    twinId?.let { localId ->
        LocalMomentScreen(
            localId = localId,
            onBack = {
                twinId = null
                reload++
                onChanged()
            },
            onDeleted = {
                twinId = null
                reload++
                onChanged()
            },
            modifier = modifier,
        )
        return
    }
    if (addingPhotos) {
        AddPhotosScreen(
            moment = detail,
            onCancel = { addingPhotos = false },
            onDone = { localId ->
                addingPhotos = false
                twinId = localId
                onChanged()
            },
            modifier = modifier,
        )
        return
    }

    fun originalUrl(asset: PhotoAsset): String? =
        container.accessUrls.url(asset.id, ImageVariant.ORIGINAL, asset.originalUrl)

    fun share(asset: PhotoAsset) {
        if (busy) return
        busy = true
        actionMessage = null
        scope.launch {
            val url = originalUrl(asset)
            val bytes = url?.let { container.images.data(it) }
            if (bytes == null) {
                busy = false
                actionMessage = "原图还没有下载完成，请稍后再试。"
                return@launch
            }
            val file = PhotoExport.temporaryFile(context.applicationContext, bytes, asset.filename)
            busy = false
            if (file == null) {
                actionMessage = "无法准备分享文件。"
            } else {
                PhotoExport.share(context.applicationContext, file, asset.mimeType)
            }
        }
    }

    fun save(asset: PhotoAsset) {
        if (busy) return
        busy = true
        actionMessage = null
        scope.launch {
            val url = originalUrl(asset)
            val bytes = url?.let { container.images.data(it) }
            if (bytes == null) {
                busy = false
                actionMessage = "原图还没有下载完成，请稍后再试。"
                return@launch
            }
            val saved = PhotoExport.saveToGallery(
                context.applicationContext,
                bytes,
                asset.filename,
                asset.mimeType,
            )
            busy = false
            actionMessage = if (saved) "已保存到相册" else "保存失败，请稍后重试。"
        }
    }

    fun showInfo(asset: PhotoAsset) {
        info = PhotoInfo.read(asset, null)
        infoLoading = true
        showingInfo = true
        scope.launch {
            val url = originalUrl(asset)
            val bytes = url?.let { container.images.data(it) }
            if (bytes != null) info = PhotoInfo.read(asset, bytes)
            infoLoading = false
        }
    }

    fun deleteAsset(asset: PhotoAsset) {
        scope.launch {
            busy = true
            runCatching { container.library.deleteAsset(asset.id) }
                .onSuccess {
                    // Every cached copy of this asset — and the moment's covers —
                    // is stale the moment the server accepts the delete.
                    container.images.invalidate(asset.id)
                    container.images.invalidate(detail.id)
                    detail = detail.copy(photoCount = (detail.photoCount - 1).coerceAtLeast(0))
                    reload++
                    onChanged()
                    viewing = null
                    actionMessage = null
                }
                .onFailure { actionMessage = it.message ?: "删除失败，请稍后重试。" }
            busy = false
        }
    }

    fun endSelection() {
        selecting = false
        selected = emptySet()
    }

    fun toggle(assetId: String) {
        selected = if (selected.contains(assetId)) selected - assetId else selected + assetId
    }

    fun removeSelected() {
        val ids = selected
        if (ids.isEmpty() || bulkRemoving) return
        bulkRemoving = true
        scope.launch {
            var failed = 0
            for (id in ids) {
                runCatching { container.library.deleteAsset(id) }
                    .onSuccess { container.images.invalidate(id) }
                    .onFailure { failed += 1 }
            }
            // One cover invalidation for the whole batch: every delete makes the
            // moment's covers stale, and none of them are worth a request each.
            container.images.invalidate(detail.id)
            if (failed < ids.size) {
                val removed = ids.size - failed
                detail = detail.copy(
                    photoCount = (detail.photoCount - removed).coerceAtLeast(0),
                )
                reload++
                onChanged()
            }
            bulkRemoving = false
            endSelection()
            if (failed > 0) actionMessage = "有 $failed 张没有移除成功，请稍后再试。"
        }
    }

    fun switchLayout(next: PhotoLayout) {
        if (next == layout) return
        layout = next
        haptics.performHapticFeedback(
            androidx.compose.ui.hapticfeedback.HapticFeedbackType.TextHandleMove,
        )
    }

    // The photo grid is the thing the bar bends; the bar never refracts itself.
    GlassBackdropHost(
        modifier = modifier.fillMaxSize(),
        backdropContent = {
            PullToRefreshBox(
                isRefreshing = refreshing,
                onRefresh = {
                    refreshing = true
                    reload++
                },
                modifier = Modifier.fillMaxSize(),
            ) {
                when {
                    result == null -> Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(color = DayTaleColors.Muted, strokeWidth = 2.dp)
                    }
                    result?.isFailure == true -> Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(top = 72.dp),
                    ) {
                        ErrorState(message = "照片加载失败，请检查网络。", onRetry = { reload++ })
                    }
                    assets.isEmpty() -> Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(top = 72.dp),
                    ) {
                        EmptyState(
                            title = "这个瞬间没有照片",
                            message = "云端记录还在，但照片可能已被清理。",
                        )
                    }
                    shape == PhotoLayout.GRID -> LazyVerticalStaggeredGrid(
                        columns = StaggeredGridCells.Fixed(2),
                        modifier = Modifier
                            .fillMaxSize()
                            .layoutPinch(shape) { next -> switchLayout(next) },
                        // 76dp clears the floating bar; the hero scrolls under it,
                        // exactly like the local page and the iOS header.
                        contentPadding = PaddingValues(
                            start = 2.dp,
                            end = 2.dp,
                            top = 76.dp,
                            bottom = 32.dp,
                        ),
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        verticalItemSpacing = 4.dp,
                    ) {
                        item(
                            key = "hero",
                            span = StaggeredGridItemSpan.FullLine,
                        ) {
                            MomentHero(
                                moment = detail,
                                count = assets.size,
                                error = error,
                                modifier = Modifier.padding(bottom = 14.dp),
                            )
                        }
                        itemsIndexed(assets, key = { _, asset -> asset.id }) { index, asset ->
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .aspectRatio(asset.aspect())
                                    .clip(RoundedCornerShape(4.dp))
                                    .clickable {
                                        if (selecting) toggle(asset.id) else viewing = index
                                    },
                            ) {
                                RemotePhoto(
                                    url = asset.thumbnailUrl,
                                    width = 160.dp,
                                    modifier = Modifier.fillMaxSize(),
                                    contentScale = ContentScale.Crop,
                                )
                                if (selecting) {
                                    PhotoSelectionMark(
                                        picked = selected.contains(asset.id),
                                        modifier = Modifier.fillMaxSize(),
                                    )
                                }
                            }
                        }
                    }
                    else -> Column(modifier = Modifier.fillMaxSize()) {
                        Spacer(Modifier.height(64.dp))
                        MomentHero(moment = detail, count = assets.size, error = error)
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxWidth()
                                .layoutPinch(shape) { next -> switchLayout(next) },
                            contentAlignment = Alignment.Center,
                        ) {
                            CloudPhotoFilm(
                                assets = assets,
                                selecting = selecting,
                                selected = selected,
                                onOpen = { index ->
                                    val asset = assets.getOrNull(index)
                                    if (selecting) {
                                        asset?.let { toggle(it.id) }
                                    } else {
                                        viewing = index
                                    }
                                },
                            )
                        }
                    }
                }
            }
        },
        content = {
            // The bar floats over the page: translucent discs on a soft scrim, so a
            // photo can run underneath without the buttons losing their edge.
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
                    // Layout switch and the menu are peers, so they share one
                    // capsule: two separate discs read as two unrelated toolbars.
                    GlassGroup {
                        GlassGroupAction(
                            onClick = {
                                switchLayout(
                                    if (shape == PhotoLayout.GRID) {
                                        PhotoLayout.FILM
                                    } else {
                                        PhotoLayout.GRID
                                    },
                                )
                            },
                        ) {
                            Icon(
                                imageVector = if (shape == PhotoLayout.FILM) {
                                    PhosphorIcons.SquaresFour
                                } else {
                                    PhosphorIcons.Slideshow
                                },
                                contentDescription = "切换排列",
                                tint = DayTaleColors.Ink,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                        GlassGroupAction(onClick = { menuOpen = true }) {
                            Icon(
                                imageVector = PhosphorIcons.DotsThree,
                                contentDescription = "更多",
                                tint = DayTaleColors.Ink,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                    MomentMenu(
                        expanded = menuOpen,
                        onDismiss = { menuOpen = false },
                        onEdit = { editing = true },
                        onDelete = { confirmingDelete = true },
                        onAddPhotos = { addingPhotos = true },
                        onSelect = {
                            selecting = true
                            selected = emptySet()
                        },
                    )
                }
            }
        },
    )

    if (editing) {
        EditMomentSheet(
            moment = detail,
            onDismiss = { editing = false },
            onSaved = { updated ->
                editing = false
                detail = updated
                onChanged()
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
                    "照片会从瞬间里移出并进入回收站，保留 7 天。",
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
                Text(
                    text = "删除这个瞬间？",
                    style = MaterialTheme.typography.titleLarge,
                    color = DayTaleColors.Ink,
                )
            },
            text = {
                Text(
                    text = "瞬间和它的照片会进入回收站，保留 7 天。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmingDelete = false
                    scope.launch {
                        runCatching { container.library.deleteMoment(detail.id) }
                            .onSuccess {
                                onChanged()
                                onDeleted()
                            }
                            .onFailure { error = it.message ?: "删除失败，请重试。" }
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

    viewing?.let { start ->
        PhotoPager(
            count = assets.size,
            startIndex = start,
            onClose = { viewing = null },
            bottom = { index ->
                val asset = assets.getOrNull(index)
                PhotoViewerRail(
                    message = actionMessage,
                    enabled = asset != null && !busy,
                    onShare = { asset?.let(::share) },
                    onSave = { asset?.let(::save) },
                    onInfo = { asset?.let(::showInfo) },
                    onDelete = { asset?.let { deletingAsset = it } },
                )
            },
        ) { index ->
            assets.getOrNull(index)?.let { asset ->
                RemotePhoto(
                    url = asset.originalUrl,
                    width = 1080.dp,
                    assetId = asset.id,
                    variant = ImageVariant.ORIGINAL,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Fit,
                    background = DayTaleColors.Paper,
                )
            }
        }
    }

    if (showingInfo) {
        PhotoInfoSheet(
            info = info,
            loading = infoLoading,
            onDismiss = { showingInfo = false },
        )
    }

    deletingAsset?.let { asset ->
        AlertDialog(
            onDismissRequest = { deletingAsset = null },
            containerColor = DayTaleColors.Raised,
            title = {
                Text("删除这张照片？", style = MaterialTheme.typography.titleLarge, color = DayTaleColors.Ink)
            },
            text = {
                Text(
                    "照片会进入回收站，保留 7 天。",
                    style = MaterialTheme.typography.bodySmall,
                    color = DayTaleColors.Muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    deletingAsset = null
                    deleteAsset(asset)
                }) { Text("删除", color = DayTaleColors.Danger) }
            },
            dismissButton = {
                TextButton(onClick = { deletingAsset = null }) {
                    Text("取消", color = DayTaleColors.Muted)
                }
            },
        )
    }
}

/**
 * Date, serif title, count and blurb, flush left (`MomentView.header` on iOS).
 * It scrolls with the grid, so the page starts with the story rather than a
 * toolbar that eats the top third of the screen.
 */
@Composable
private fun MomentHero(
    moment: MomentSummary,
    count: Int,
    modifier: Modifier = Modifier,
    error: String? = null,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = DayTaleDimens.screenPadding)
            .padding(top = 4.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            text = moment.eventDate,
            style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.4.sp),
            color = DayTaleColors.Muted,
        )
        Text(
            text = moment.title,
            style = MaterialTheme.typography.displayLarge,
            color = DayTaleColors.Ink,
        )
        Text(
            text = "$count 张照片",
            style = MaterialTheme.typography.bodySmall,
            color = DayTaleColors.Muted,
        )
        moment.description?.takeIf { it.isNotBlank() }?.let { description ->
            Text(
                text = description,
                style = MaterialTheme.typography.bodyMedium,
                color = DayTaleColors.Muted,
            )
        }
        error?.let { message ->
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Danger,
            )
        }
    }
}
