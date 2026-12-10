package top.luckysuxin.daytale.feature.imports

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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.core.library.MediaLibrary
import top.luckysuxin.daytale.core.library.MomentStore
import top.luckysuxin.daytale.core.support.DayFormat
import top.luckysuxin.daytale.core.support.TextLimit
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.DayTaleField
import top.luckysuxin.daytale.design.DayTaleRowField
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.EventDateRow
import top.luckysuxin.daytale.design.FilledButton
import top.luckysuxin.daytale.design.FormSheetHeader
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.LocalPhoto
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.feature.common.appContainer
import top.luckysuxin.daytale.feature.common.MediaAccessNotice
import top.luckysuxin.daytale.feature.common.rememberMediaAccessState
import top.luckysuxin.daytale.glass.GlassBackdropHost
import top.luckysuxin.daytale.glass.GlassSettings

/**
 * The add-moment form (`ImportSheet.swift`): title, note, photos, then the date.
 *
 * A half sheet over the page that will receive the moment. Picking has two paths
 * on purpose: with gallery access the grid reads MediaStore and stores a URI per
 * photo, so a moment costs no bytes; without it the system Photo Picker returns a
 * transient grant, and those bytes are copied into `DayTaleLibrary/` — the only
 * case where creating a moment duplicates photos (`PRD §3.4-5`).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddMomentSheet(
    albumId: String,
    onDismiss: () -> Unit,
    onCreated: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val container = appContainer()
    val media = container.media
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    var title by remember { mutableStateOf("") }
    var details by remember { mutableStateOf("") }
    var eventDate by remember { mutableStateOf(System.currentTimeMillis()) }
    var picks by remember { mutableStateOf<List<MomentStore.PickedAsset>>(emptyList()) }
    val permission = rememberMediaAccessState(media)
    var picking by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    // Permission is step one of using the gallery, not a fallback after a failed
    // tap: a first visit asks straight away, and a refusal is never re-asked.
    // The beat keeps the system dialog from landing on top of a moving sheet.
    LaunchedEffect(Unit) {
        if (permission.access == MediaLibrary.Access.NOT_DETERMINED) {
            delay(420)
            permission.request()
        }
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
        when (permission.access) {
            MediaLibrary.Access.FULL, MediaLibrary.Access.PARTIAL -> picking = true
            MediaLibrary.Access.NOT_DETERMINED -> permission.request()
            // A refusal still has a way in: the system picker needs no grant and
            // its bytes are copied into DayTale, which is the documented
            // downgrade path rather than a dead end.
            MediaLibrary.Access.DENIED -> systemPicker.launch(
                PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
            )
        }
    }

    val canSave = title.isNotBlank() && picks.isNotEmpty() && !saving

    fun save() {
        if (!canSave) return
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
    }

    // The gallery is its own window, not a page inside the sheet: it needs the
    // whole screen and must cover the tab bar the sheet floats above, while the
    // form keeps every pick in another window below.
    if (picking) {
        Dialog(
            onDismissRequest = { picking = false },
            properties = DialogProperties(
                usePlatformDefaultWidth = false,
                decorFitsSystemWindows = false,
            ),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(DayTaleColors.Paper)
                    .systemBarsPadding(),
            ) {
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
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        modifier = modifier,
        sheetState = sheetState,
        containerColor = DayTaleColors.Paper,
        contentColor = DayTaleColors.Ink,
        scrimColor = Color.Black.copy(alpha = 0.6f),
        dragHandle = { BottomSheetDefaults.DragHandle(color = DayTaleColors.Muted) },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = DayTaleDimens.screenPadding)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            FormSheetHeader(
                title = "添加瞬间",
                confirmLabel = if (saving) "保存中…" else "保存",
                confirmEnabled = canSave,
                onCancel = onDismiss,
                onConfirm = ::save,
            )
            DayTaleField(
                value = title,
                // Same budget as `momentTitleSchema`, clipped as it is typed: a
                // longer title cannot be saved locally and then fail the cloud
                // draft for every backup attempt after that.
                onValueChange = { title = TextLimit.truncate(it, TextLimit.titleUnits) },
                placeholder = "给这段故事起个名字",
                rim = false,
            )
            DayTaleField(
                value = details,
                onValueChange = {
                    details = TextLimit.truncate(it, TextLimit.descriptionUnits)
                },
                placeholder = "写点什么（可选）",
                singleLine = false,
                rim = false,
            )
            // The picker wears the field's own capsule: the form stays one column
            // of shapes, and the photos are chosen where the note ends.
            DayTaleRowField(
                label = "照片",
                value = if (picks.isEmpty()) "选择照片" else "已选 ${picks.size} 张",
                onClick = ::choosePhotos,
                rim = false,
            )
            MediaAccessNotice(state = permission)

            if (picks.isNotEmpty()) {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(picks) { pick ->
                        Box {
                            LocalPhoto(
                                uri = pick.uri,
                                localFile = pick.copiedFileName,
                                width = 84.dp,
                                modifier = Modifier
                                    .size(84.dp)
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

            if (!permission.canRead) {
                Text(
                    text = "没有相册权限时会改用系统选择器，选中的照片会复制一份到 DayTale。",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }
            error?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = DayTaleColors.Danger)
            }
            // The date is the last question: it is the one field with a sane
            // default, so the form asks for the story before it asks for a day.
            EventDateRow(
                dateText = DayFormat.of(eventDate),
                selectedMillis = eventDate,
                onPick = { eventDate = it },
                rim = false,
            )
        }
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

    val permission = rememberMediaAccessState(container.media)

    // Reload after a grant: the grid was built from a permission that has just
    // changed, and the user expects the photos to appear without reopening it.
    LaunchedEffect(permission.access) {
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
                    images.isEmpty() -> Column(
                        modifier = Modifier.fillMaxSize(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        EmptyState(
                            title = if (permission.canRead) "相册里没有照片" else "还不能读取相册",
                            message = if (permission.canRead) {
                                "系统相册里暂时没有可显示的照片。"
                            } else {
                                "允许访问照片后，这里会显示系统相册。"
                            },
                        )
                        if (!permission.canRead) {
                            FilledButton(text = "允许访问照片", onClick = permission::request)
                        }
                    }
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
                                            fontWeight = FontWeight.Medium,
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
            // The grid is the screen where a partial grant hurts most: it silently
            // shows a subset of the album. Remind here, in the same breath as the
            // photos, and never send the user to Settings to find it.
            if (!permission.isFull) {
                MediaAccessNotice(
                    state = permission,
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .padding(horizontal = DayTaleDimens.screenPadding)
                        .padding(bottom = 16.dp),
                )
            }
        },
    )
}
