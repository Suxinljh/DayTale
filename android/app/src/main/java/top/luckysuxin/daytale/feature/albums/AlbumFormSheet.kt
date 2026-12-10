package top.luckysuxin.daytale.feature.albums

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.core.support.TextLimit
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.DayTaleField
import top.luckysuxin.daytale.design.FormSheetHeader
import top.luckysuxin.daytale.feature.common.appContainer

/**
 * Create or rename an album — two fields, the same pair the web form and the
 * iOS `AlbumFormView` submit (`shared/schemas/album.ts`).
 *
 * A half sheet over the wall instead of a page of its own: creating an album is
 * two fields of typing, and the wall behind the scrim keeps the answer to "where
 * will this land?" on screen.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AlbumFormSheet(
    album: AlbumSummary?,
    onDismiss: () -> Unit,
    onSaved: () -> Unit,
) {
    val container = appContainer()
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val editing = album != null
    var title by remember(album?.id) { mutableStateOf(album?.title.orEmpty()) }
    var description by remember(album?.id) { mutableStateOf(album?.description.orEmpty()) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val canSave = title.isNotBlank() && !saving

    fun save() {
        if (!canSave) return
        saving = true
        error = null
        scope.launch {
            runCatching {
                val cleanDescription = description.trim().ifEmpty { null }
                if (album == null) {
                    container.library.createAlbum(title.trim(), cleanDescription)
                } else {
                    container.library.updateAlbum(
                        albumId = album.id,
                        title = title.trim(),
                        description = cleanDescription,
                    )
                }
            }.onSuccess {
                saving = false
                onSaved()
            }.onFailure {
                saving = false
                error = it.message ?: "保存失败，请重试。"
            }
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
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
                title = if (editing) "编辑相册" else "新建相册",
                confirmLabel = when {
                    saving -> "保存中…"
                    editing -> "保存"
                    else -> "创建"
                },
                confirmEnabled = canSave,
                onCancel = onDismiss,
                onConfirm = ::save,
            )
            DayTaleField(
                value = title,
                // Clipped as it is typed, matching `albumTitleSchema`.
                onValueChange = { title = TextLimit.truncate(it, TextLimit.titleUnits) },
                placeholder = "相册名称",
                rim = false,
            )
            DayTaleField(
                value = description,
                onValueChange = {
                    description = TextLimit.truncate(it, TextLimit.descriptionUnits)
                },
                placeholder = "描述（可选）",
                singleLine = false,
                rim = false,
            )
            error?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = DayTaleColors.Danger)
            }
        }
    }
}
