package top.luckysuxin.daytale.feature.albums

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.DayTaleField
import top.luckysuxin.daytale.feature.common.appContainer

/**
 * Create or rename an album — two fields, the same pair the web form and the
 * iOS `AlbumFormView` submit (`shared/schemas/album.ts`).
 */
@Composable
fun AlbumFormScreen(
    album: AlbumSummary?,
    onCancel: () -> Unit,
    onSaved: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val container = appContainer()
    val scope = rememberCoroutineScope()
    val editing = album != null
    var title by remember { mutableStateOf(album?.title.orEmpty()) }
    var description by remember { mutableStateOf(album?.description.orEmpty()) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val canSave = title.isNotBlank() && !saving

    Column(modifier = modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = DayTaleDimens.screenPadding)
                .padding(top = 10.dp, bottom = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TextButton(onClick = onCancel) { Text("取消", color = DayTaleColors.Muted) }
            Text(
                text = if (editing) "编辑相册" else "新建相册",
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
            }) {
                Text(
                    text = when {
                        saving -> "保存中…"
                        editing -> "保存"
                        else -> "创建"
                    },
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
                placeholder = "相册名称",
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
    }
}
