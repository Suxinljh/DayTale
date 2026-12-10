package top.luckysuxin.daytale.feature.cloud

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
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.core.support.DayFormat
import top.luckysuxin.daytale.core.support.TextLimit
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.DayTaleField
import top.luckysuxin.daytale.design.DayTaleMenu
import top.luckysuxin.daytale.design.DayTaleMenuDivider
import top.luckysuxin.daytale.design.DayTaleMenuItem
import top.luckysuxin.daytale.design.EventDateRow
import top.luckysuxin.daytale.design.FormSheetHeader
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.feature.common.appContainer

/**
 * The cloud moment's toolbar menu: the two writes that do not touch assets.
 *
 * The trigger is the caller's, because it now shares a glass capsule with the
 * layout switch; this only draws the panel, anchored under that capsule.
 */
@Composable
fun MomentMenu(
    expanded: Boolean,
    onDismiss: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
    onAddPhotos: (() -> Unit)? = null,
    onSelect: (() -> Unit)? = null,
) {
    DayTaleMenu(expanded = expanded, onDismissRequest = onDismiss) {
        DayTaleMenuItem(text = "编辑瞬间", icon = PhosphorIcons.PencilSimple) {
            onDismiss()
            onEdit()
        }
        if (onAddPhotos != null) {
            DayTaleMenuItem(text = "添加照片", icon = PhosphorIcons.Plus) {
                onDismiss()
                onAddPhotos()
            }
        }
        if (onSelect != null) {
            DayTaleMenuItem(text = "多选移除", icon = PhosphorIcons.CheckCircleFill) {
                onDismiss()
                onSelect()
            }
        }
        DayTaleMenuDivider()
        DayTaleMenuItem(text = "删除瞬间", icon = PhosphorIcons.Trash, danger = true) {
            onDismiss()
            onDelete()
        }
    }
}

/**
 * Title, note and event date — the update schema's three text fields, as a half
 * sheet over the moment. The date is edited as a calendar day because
 * `eventDate` is a `YYYY-MM-DD` string, not a timestamp (`Technical-Spec §7.1`).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EditMomentSheet(
    moment: MomentSummary,
    onDismiss: () -> Unit,
    onSaved: (MomentSummary) -> Unit,
) {
    val container = appContainer()
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var title by remember(moment.id) { mutableStateOf(moment.title) }
    var description by remember(moment.id) { mutableStateOf(moment.description.orEmpty()) }
    var eventDate by remember(moment.id) { mutableStateOf(moment.eventDate) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val canSave = title.isNotBlank() && !saving

    fun save() {
        if (!canSave) return
        saving = true
        error = null
        scope.launch {
            runCatching {
                container.library.updateMoment(
                    momentId = moment.id,
                    title = title.trim(),
                    eventDate = eventDate,
                    description = description.trim().ifEmpty { null },
                )
            }.onSuccess {
                saving = false
                onSaved(it)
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
                title = "编辑瞬间",
                confirmLabel = if (saving) "保存中…" else "保存",
                confirmEnabled = canSave,
                onCancel = onDismiss,
                onConfirm = ::save,
            )
            DayTaleField(
                value = title,
                // `updateMomentSchema` enforces the same 16 units; clipping here
                // turns a rejected PATCH into a field that simply stops growing.
                onValueChange = { title = TextLimit.truncate(it, TextLimit.titleUnits) },
                placeholder = "瞬间名称",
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
            EventDateRow(
                dateText = eventDate,
                selectedMillis = DayFormat.toMillis(eventDate),
                onPick = { eventDate = DayFormat.of(it) },
                label = "发生日期",
                rim = false,
            )
        }
    }
}
