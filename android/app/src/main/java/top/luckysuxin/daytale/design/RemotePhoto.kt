package top.luckysuxin.daytale.design

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import top.luckysuxin.daytale.DayTaleApplication

/**
 * A cloud image with the app's own cache behind it. Deliberately not Coil: the
 * disk key has to be `{accountId}_{path}` so a re-signed URL is a hit
 * (`Technical-Spec §10.2`), and that rule belongs to us, not a library.
 */
@Composable
fun RemotePhoto(
    url: String?,
    width: Dp,
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Crop,
    background: Color = DayTaleColors.Raised,
) {
    val context = LocalContext.current
    val pipeline = (context.applicationContext as DayTaleApplication).container.images
    val targetPx = with(LocalDensity.current) { width.roundToPx() }
    val bitmap by produceState<Bitmap?>(initialValue = null, url, targetPx) {
        value = url?.let { pipeline.load(it, targetPx) }
    }

    Box(modifier = modifier.background(background)) {
        bitmap?.let {
            Image(
                bitmap = it.asImageBitmap(),
                contentDescription = null,
                modifier = Modifier.fillMaxSize(),
                contentScale = contentScale,
            )
        }
    }
}
