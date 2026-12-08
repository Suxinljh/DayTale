package top.luckysuxin.daytale.feature.cloud

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.core.library.MomentStore
import top.luckysuxin.daytale.core.library.MediaLibrary
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.LocalPhoto
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.design.TextLink
import top.luckysuxin.daytale.feature.common.appContainer
import top.luckysuxin.daytale.feature.imports.LibraryPickerScreen

/**
 * Adding photos to a moment that lives in the cloud (`PRD §4.1-4`).
 *
 * The new picks need somewhere local to live, so saving creates a local twin
 * that carries `remoteMomentId`; the merged timeline still shows one moment and
 * the next backup uploads the photos into the existing cloud record.
 */
@Composable
fun AddPhotosScreen(
    moment: MomentSummary,
    onCancel: () -> Unit,
    onDone: (localId: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val container = appContainer()
    val media = container.media
    val scope = rememberCoroutineScope()

    var picks by remember { mutableStateOf<List<MomentStore.PickedAsset>>(emptyList()) }
    var access by remember { mutableStateOf(media.access()) }
    var picking by remember { mutableStateOf(false) }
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

    val canSave = picks.isNotEmpty() && !saving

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
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "添加照片",
                    style = MaterialTheme.typography.headlineSmall,
                    color = DayTaleColors.Ink,
                )
                Text(
                    text = moment.title,
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }
            TextButton(onClick = {
                if (!canSave) return@TextButton
                saving = true
                error = null
                scope.launch {
                    runCatching { container.moments.appendToLocalTwin(moment, picks) }
                        .onSuccess { localId ->
                            saving = false
                            onDone(localId)
                        }
                        .onFailure {
                            saving = false
                            error = "保存失败，请重试。"
                        }
                }
            }) {
                Text(
                    text = if (saving) "保存中…" else "加入",
                    color = if (canSave) DayTaleColors.Accent else DayTaleColors.Muted,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = DayTaleDimens.screenPadding),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "新照片会先存成这个瞬间的本机副本，下次备份时增量上传到云端。",
                style = MaterialTheme.typography.bodySmall,
                color = DayTaleColors.Muted,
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
                    title = "还没有选择照片",
                    message = "从相册选几张，它们会加入这个瞬间。",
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

            error?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = DayTaleColors.Danger)
            }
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
