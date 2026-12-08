package top.luckysuxin.daytale.feature.cloud

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.core.support.DayFormat
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleField
import top.luckysuxin.daytale.design.EventDateRow
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.feature.common.appContainer

/** The cloud moment's toolbar menu: the two writes that do not touch assets. */
@Composable
fun MomentMenu(
    onEdit: () -> Unit,
    onDelete: () -> Unit,
    onAddPhotos: (() -> Unit)? = null,
) {
    var open by remember { mutableStateOf(false) }

    Box {
        GlassDisc(onClick = { open = true }) {
            Icon(
                imageVector = PhosphorIcons.DotsThree,
                contentDescription = null,
                tint = DayTaleColors.Ink,
                modifier = Modifier.size(18.dp),
            )
        }
        DropdownMenu(
            expanded = open,
            onDismissRequest = { open = false },
            containerColor = DayTaleColors.Raised,
        ) {
            DropdownMenuItem(
                text = { Text("编辑瞬间", color = DayTaleColors.Ink) },
                leadingIcon = {
                    Icon(
                        imageVector = PhosphorIcons.PencilSimple,
                        contentDescription = null,
                        tint = DayTaleColors.Ink,
                        modifier = Modifier.size(18.dp),
                    )
                },
                onClick = {
                    open = false
                    onEdit()
                },
            )
            if (onAddPhotos != null) {
                DropdownMenuItem(
                    text = { Text("添加照片", color = DayTaleColors.Ink) },
                    leadingIcon = {
                        Icon(
                            imageVector = PhosphorIcons.Plus,
                            contentDescription = null,
                            tint = DayTaleColors.Ink,
                            modifier = Modifier.size(18.dp),
                        )
                    },
                    onClick = {
                        open = false
                        onAddPhotos()
                    },
                )
            }
            DropdownMenuItem(
                text = { Text("删除瞬间", color = DayTaleColors.Danger) },
                leadingIcon = {
                    Icon(
                        imageVector = PhosphorIcons.Trash,
                        contentDescription = null,
                        tint = DayTaleColors.Danger,
                        modifier = Modifier.size(18.dp),
                    )
                },
                onClick = {
                    open = false
                    onDelete()
                },
            )
        }
    }
}

/**
 * Title, event date and description — the update schema's three text fields.
 * The date is edited as a calendar day because `eventDate` is a `YYYY-MM-DD`
 * string, not a timestamp (`Technical-Spec §7.1`).
 */
@Composable
fun EditMomentDialog(
    moment: MomentSummary,
    onDismiss: () -> Unit,
    onSaved: (MomentSummary) -> Unit,
) {
    val container = appContainer()
    val scope = rememberCoroutineScope()
    var title by remember { mutableStateOf(moment.title) }
    var description by remember { mutableStateOf(moment.description.orEmpty()) }
    var eventDate by remember { mutableStateOf(moment.eventDate) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val canSave = title.isNotBlank() && !saving

    Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(18.dp))
                .background(DayTaleColors.Raised)
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "编辑瞬间",
                style = MaterialTheme.typography.titleLarge,
                color = DayTaleColors.Ink,
            )
            Column(
                modifier = Modifier
                    .heightIn(max = 360.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                DayTaleField(
                    value = title,
                    onValueChange = { title = it },
                    placeholder = "瞬间名称",
                )
                EventDateRow(
                    dateText = eventDate,
                    selectedMillis = DayFormat.toMillis(eventDate),
                    onPick = { eventDate = DayFormat.of(it) },
                    label = "发生日期",
                )
                DayTaleField(
                    value = description,
                    onValueChange = { description = it },
                    placeholder = "描述（可选）",
                    singleLine = false,
                )
                error?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = DayTaleColors.Danger)
                }
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth(),
                contentAlignment = Alignment.CenterEnd,
            ) {
                androidx.compose.foundation.layout.Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    TextButton(onClick = onDismiss) {
                        Text("取消", color = DayTaleColors.Muted)
                    }
                    TextButton(
                        onClick = {
                            if (!canSave) return@TextButton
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
                        },
                    ) {
                        Text(
                            text = if (saving) "保存中…" else "保存",
                            color = if (canSave) DayTaleColors.Accent else DayTaleColors.Muted,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
    }
}
