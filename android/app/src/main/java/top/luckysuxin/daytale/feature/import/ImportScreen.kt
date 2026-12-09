package top.luckysuxin.daytale.feature.imports

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.core.library.MediaLibrary
import top.luckysuxin.daytale.core.library.MomentStore
import top.luckysuxin.daytale.core.support.DayFormat
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.DayTaleField
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.FilledButton
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.LocalPhoto
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.design.TextLink
import top.luckysuxin.daytale.feature.common.appContainer
import top.luckysuxin.daytale.glass.GlassBackdropHost
import top.luckysuxin.daytale.glass.GlassSettings

/**
 * The create-moment flow (`ImportSheet.swift`): title, date, note, photos.
 *
 * Picking has two paths on purpose. With gallery access the grid reads
 * MediaStore and stores a URI per photo, so a moment costs no bytes. Without it
 * the system Photo Picker returns a transient grant, and those bytes are copied
 * into `DayTaleLibrary/` — the only case where creating a moment duplicates
 * photos (`PRD §3.4-5`).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ImportScreen(
    albumId: String,
    onCancel: () -> Unit,
    onCreated: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val container = appContainer()
    val media = container.media
    val scope = rememberCoroutineScope()

    var title by remember { mutableStateOf("") }
    var details by remember { mutableStateOf("") }
    var eventDate by remember { mutableStateOf(System.currentTimeMillis()) }
    var picks by remember { mutableStateOf<List<MomentStore.PickedAsset>>(emptyList()) }
    var access by remember { mutableStateOf(media.access()) }
    var picking by remember { mutableStateOf(false) }
    var showDatePicker by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LifecycleResumeEffect(Unit) {
        access = media.access()
        onPauseOrDispose { }
    }

    val permission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        media.markAsked()
        access = media.access()
        if (granted) picking = true
    }

    val systemPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickMultipleVisualMedia(maxItems = 60),
    ) { uris ->
        if (uris.isEmpty()) return@rememberLauncherForActivityResult
        scope.launch {
            val copied = uris.mapNotNull { uri ->
                val name = uri.lastPathSegment ?: "photo.jpg"
                val file = media.copyIntoLibrary(uri, name) ?: return@mapNotNull null
                MomentStore.PickedAsset(
                    uri = null,
                    copiedFileName = file,
                    filename = name,
                    width = 0,
                    height = 0,
                    capturedAt = null,
                )
            }
            picks = picks + copied
        }
    }

    fun choosePhotos() {
        when {
            access.canRead -> picking = true
            access == MediaLibrary.Access.NOT_DETERMINED -> {
                val permissionName =
                    if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_IMAGES
                    else Manifest.permission.READ_EXTERNAL_STORAGE
                permission.launch(permissionName)
            }
            else -> systemPicker.launch(
                PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
            )
        }
    }

    val canSave = title.isNotBlank() && picks.isNotEmpty() && !saving

    Column(modifier = modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = DayTaleDimens.screenPadding)
                .padding(top = 10.dp, bottom = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            TextButton(onClick = onCancel) { Text("取消", color = DayTaleColors.Muted) }
            Text(
                text = "新建瞬间",
                modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.headlineSmall,
                color = DayTaleColors.Ink,
            )
            TextButton(onClick = {
                if (!canSave) return@TextButton
                saving = true
                error = null
                scope.launch {
                    runCatching {
                        container.moments.create(
                            albumId = albumId,
                            title = title.trim(),
                            eventDateMillis = eventDate,
                            details = details.trim().ifEmpty { null },
                            picks = picks,
                        )
                    }.onSuccess { record ->
                        saving = false
                        onCreated(record.localId)
                    }.onFailure {
                        saving = false
                        error = "保存失败，请重试。"
                    }
                }
            }) {
                Text(
                    text = if (saving) "保存中…" else "保存",
                    color = if (canSave) DayTaleColors.Accent else DayTaleColors.Muted,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = DayTaleDimens.screenPadding),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            DayTaleField(
                value = title,
                onValueChange = { title = it },
                placeholder = "给这段故事起个名字",
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(DayTaleShapes.control)
                    .background(DayTaleColors.Raised)
                    .border(1.dp, DayTaleColors.Line, DayTaleShapes.control)
                    .clickable { showDatePicker = true }
                    .padding(horizontal = 14.dp, vertical = 15.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "日期",
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.bodyLarge,
                    color = DayTaleColors.Muted,
                )
                Text(
                    text = DayFormat.of(eventDate),
                    style = MaterialTheme.typography.bodyLarge,
                    color = DayTaleColors.Ink,
                )
            }
            DayTaleField(
                value = details,
                onValueChange = { details = it },
                placeholder = "写点什么（可选）",
                singleLine = false,
            )

            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = if (picks.isEmpty()) "照片" else "照片 · ${picks.size} 张",
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.bodyLarge,
                    color = DayTaleColors.Ink,
                )
                TextLink(text = "选择照片", onClick = ::choosePhotos)
            }

            if (picks.isEmpty()) {
                EmptyState(
                    title = "还没有照片",
                    message = "从相册选几张，它们会成为这个瞬间的封面与胶片。",
                )
            } else {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(picks) { pick ->
                        Box {
                            LocalPhoto(
                                uri = pick.uri,
                                localFile = pick.copiedFileName,
                                width = 92.dp,
                                modifier = Modifier
                                    .size(92.dp)
                                    .clip(DayTaleShapes.frame),
                            )
                            Box(
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .padding(4.dp)
                                    .size(20.dp)
                                    .clip(CircleShape)
                                    .background(Color.Black.copy(alpha = 0.6f))
                                    .clickable {
                                        picks = picks - pick
                                        pick.copiedFileName?.let(media::deleteLibraryFile)
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = PhosphorIcons.X,
                                    contentDescription = null,
                                    tint = DayTaleColors.Ink,
                                    modifier = Modifier.size(13.dp),
                                )
                            }
                        }
                    }
                }
            }

            if (!access.canRead) {
                Text(
                    text = "未获得相册权限，选照片时会使用系统选择器；选中的照片会复制一份到 DayTale。",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }
            error?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = DayTaleColors.Danger)
            }
            Box(modifier = Modifier.height(24.dp))
        }
    }

    if (showDatePicker) {
        val pickerState = rememberDatePickerState(initialSelectedDateMillis = eventDate)
        DatePickerDialog(
            onDismissRequest = { showDatePicker = false },
            confirmButton = {
                TextButton(onClick = {
                    pickerState.selectedDateMillis?.let { eventDate = it }
                    showDatePicker = false
                }) { Text("确定", color = DayTaleColors.Accent) }
            },
            dismissButton = {
                TextButton(onClick = { showDatePicker = false }) {
                    Text("取消", color = DayTaleColors.Muted)
                }
            },
        ) {
            DatePicker(
                state = pickerState,
                colors = androidx.compose.material3.DatePickerDefaults.colors(
                    containerColor = DayTaleColors.Raised,
                    titleContentColor = DayTaleColors.Ink,
                    headlineContentColor = DayTaleColors.Ink,
                    weekdayContentColor = DayTaleColors.Muted,
                    dayContentColor = DayTaleColors.Ink,
                    selectedDayContainerColor = DayTaleColors.Accent,
                ),
            )
        }
    }

    if (picking) {
        LibraryPickerScreen(
            onDismiss = { picking = false },
            onConfirm = { selected ->
                picks = picks + selected.map {
                    MomentStore.PickedAsset(
                        uri = it.uri.toString(),
                        copiedFileName = null,
                        filename = it.name,
                        width = it.width,
                        height = it.height,
                        capturedAt = it.capturedAt,
                    )
                }
                picking = false
            },
        )
    }
}

/**
 * Multi-select over the system gallery. Deliberately a grid of thumbnails with
 * an index badge: the order the user taps is the order of the film.
 */
@Composable
fun LibraryPickerScreen(
    onDismiss: () -> Unit,
    onConfirm: (List<MediaLibrary.MediaImage>) -> Unit,
) {
    val container = appContainer()
    var images by remember { mutableStateOf<List<MediaLibrary.MediaImage>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var selected by remember { mutableStateOf<List<MediaLibrary.MediaImage>>(emptyList()) }

    LaunchedEffect(Unit) {
        images = container.media.images()
        loading = false
    }

    // A host of its own, because this page is pushed over a tab that stopped
    // capturing: without one the close disc would render in its `Flat` fallback.
    GlassBackdropHost(
        modifier = Modifier
            .fillMaxSize()
            .background(DayTaleColors.Paper),
        tier = GlassSettings.resolve(),
        backdropContent = {
            // The bar owns its own band: photos must not slide under the title, which
            // is plain text with no scrim to hold it apart from a white picture.
            Box(Modifier.fillMaxSize().padding(top = 72.dp)) {
                when {
                    loading -> Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = DayTaleColors.Muted, strokeWidth = 2.dp)
                    }
                    images.isEmpty() -> EmptyState(
                        title = "相册里没有照片",
                        message = "允许访问照片后，这里会显示系统相册。",
                    )
                    else -> LazyVerticalGrid(
                        columns = GridCells.Fixed(4),
                        contentPadding = PaddingValues(3.dp),
                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        items(images, key = { it.uri.toString() }) { image ->
                            val index = selected.indexOfFirst { it.uri == image.uri }
                            Box(
                                modifier = Modifier
                                    .aspectRatio(1f)
                                    .clip(RoundedCornerShape(2.dp))
                                    .clickable {
                                        selected = if (index >= 0) {
                                            selected.filterNot { it.uri == image.uri }
                                        } else {
                                            selected + image
                                        }
                                    },
                            ) {
                                LocalPhoto(
                                    uri = image.uri.toString(),
                                    localFile = null,
                                    width = 96.dp,
                                    modifier = Modifier.fillMaxSize(),
                                )
                                if (index >= 0) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxSize()
                                            .background(DayTaleColors.Accent.copy(alpha = 0.25f))
                                            .border(2.dp, DayTaleColors.Accent),
                                    )
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .padding(4.dp)
                                            .size(20.dp)
                                            .clip(CircleShape)
                                            .background(DayTaleColors.Accent),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = "${index + 1}",
                                            fontSize = 11.sp,
                                            color = DayTaleColors.Ink,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        },
        content = {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .align(Alignment.TopCenter)
                    .padding(horizontal = DayTaleDimens.screenPadding)
                    .padding(top = 10.dp, bottom = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                GlassDisc(onClick = onDismiss) {
                    Icon(
                        imageVector = PhosphorIcons.X,
                        contentDescription = null,
                        tint = DayTaleColors.Ink,
                        modifier = Modifier.size(18.dp),
                    )
                }
                Text(
                    text = if (selected.isEmpty()) "选择照片" else "已选 ${selected.size} 张",
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.headlineSmall,
                    color = DayTaleColors.Ink,
                )
                TextButton(onClick = { if (selected.isNotEmpty()) onConfirm(selected) }) {
                    Text(
                        text = "完成",
                        color = if (selected.isEmpty()) DayTaleColors.Muted else DayTaleColors.Accent,
                    )
                }
            }
        },
    )
}

/** Opened from settings when the gallery grant is missing or partial. */
@Composable
fun PermissionGuide(onDone: () -> Unit) {
    val context = LocalContext.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(DayTaleDimens.screenPadding),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(
            text = "照片访问",
            style = MaterialTheme.typography.displaySmall,
            color = DayTaleColors.Ink,
        )
        Text(
            text = "DayTale 只读取你选中的照片，不会修改或删除系统相册里的内容。没有权限时，仍然可以用系统选择器创建瞬间。",
            style = MaterialTheme.typography.bodyMedium,
            color = DayTaleColors.Muted,
        )
        FilledButton(text = "去系统设置开启", onClick = {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", context.packageName, null),
            )
            context.startActivity(intent)
        })
        TextLink(text = "返回", onClick = onDone)
    }
}
