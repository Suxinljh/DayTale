package top.luckysuxin.daytale.feature.common

import android.Manifest
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import top.luckysuxin.daytale.core.library.MediaLibrary
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.design.TextLink

/**
 * The gallery grant, plus the two ways to improve it, in one place.
 *
 * Permission belongs to the screen that needs the photos — asking from Settings
 * would be asking in the wrong room. Every screen that reads the gallery shows
 * [MediaAccessNotice] and opens the system dialog itself.
 */
class MediaAccessState(
    val access: MediaLibrary.Access,
    private val askSystem: () -> Unit,
    private val openSettings: () -> Unit,
    private val alreadyAsked: () -> Boolean,
) {
    val isFull: Boolean get() = access == MediaLibrary.Access.FULL
    val canRead: Boolean get() = access.canRead

    /**
     * The system dialog while it can still help; app settings once it cannot.
     * A refusal is remembered by the system, so re-asking there is a no-op tap —
     * and a ROM that silently downgrades a re-request to "partial" would
     * otherwise trap the user in a dialog that never grants anything.
     */
    fun request() {
        val stuck = access == MediaLibrary.Access.DENIED ||
            (access == MediaLibrary.Access.PARTIAL && alreadyAsked())
        if (stuck) openSettings() else askSystem()
    }
}

@Composable
fun rememberMediaAccessState(media: MediaLibrary): MediaAccessState {
    val context = LocalContext.current
    var access by remember { mutableStateOf(media.access()) }
    var asked by remember { mutableStateOf(false) }

    val launcher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) {
        media.markAsked()
        access = media.access()
    }

    // Returning from app settings is the only way a permanent refusal changes.
    LifecycleResumeEffect(Unit) {
        access = media.access()
        onPauseOrDispose { }
    }

    val permissions = remember { requestedPermissions() }
    return MediaAccessState(
        access = access,
        askSystem = {
            asked = true
            launcher.launch(permissions)
        },
        openSettings = { context.startActivity(appSettingsIntent(context)) },
        alreadyAsked = { asked },
    )
}

/**
 * API 34 only offers the "selected photos" option when both media permissions
 * are requested together; asking for the images permission alone silently
 * downgrades the dialog to a two-way allow/deny.
 */
private fun requestedPermissions(): Array<String> = when {
    Build.VERSION.SDK_INT >= 34 -> arrayOf(
        Manifest.permission.READ_MEDIA_IMAGES,
        Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED,
    )
    Build.VERSION.SDK_INT >= 33 -> arrayOf(Manifest.permission.READ_MEDIA_IMAGES)
    else -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
}

fun appSettingsIntent(context: Context): Intent = Intent(
    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
    Uri.fromParts("package", context.packageName, null),
)

/**
 * One muted line, not a card: the form must stay a column of fields, and this is
 * a reminder, not a blocker. Hidden the moment access is full.
 */
@Composable
fun MediaAccessNotice(state: MediaAccessState, modifier: Modifier = Modifier) {
    if (state.isFull) return

    val (message, action) = when (state.access) {
        MediaLibrary.Access.PARTIAL ->
            "只允许访问部分照片，拍摄时间等信息可能不完整。" to "允许全部"
        MediaLibrary.Access.DENIED ->
            "未授权访问相册，只能从系统选择器取照片。" to "去开启"
        else -> "浏览相册需要照片权限。" to "允许"
    }

    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(DayTaleShapes.control)
            .background(DayTaleColors.Raised)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(
            imageVector = PhosphorIcons.Info,
            contentDescription = null,
            tint = DayTaleColors.Muted,
            modifier = Modifier.size(14.dp),
        )
        Text(
            text = message,
            style = MaterialTheme.typography.labelSmall,
            color = DayTaleColors.Muted,
            modifier = Modifier.weight(1f),
        )
        TextLink(text = action, onClick = state::request)
    }
}
