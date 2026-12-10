package top.luckysuxin.daytale.feature.moment

import android.os.Build
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.animation.core.Animatable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.view.WindowCompat
import androidx.compose.ui.window.DialogWindowProvider
import top.luckysuxin.daytale.BuildConfig
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.design.rememberWindowNavigationBarInset
import kotlinx.coroutines.delay
import top.luckysuxin.daytale.glass.GlassBackdropHost
import top.luckysuxin.daytale.glass.GlassMonitor
import top.luckysuxin.daytale.glass.GlassSettings
import top.luckysuxin.daytale.glass.GlassTier

/**
 * Full-screen pager shared by local and cloud moments. The caller supplies the
 * page content and, when it has actions, the bottom bar, so this file never
 * needs to know where the bytes live.
 *
 * It is a dialog rather than an overlay inside the tab: the tab bar and the
 * album's header must disappear entirely while a photo is open (`fullScreenCover`
 * on iOS), and a child composable cannot reach outside its own tab.
 *
 * One tap on the photo takes the chrome away, the next brings it back — the
 * photo is the subject, the controls are furniture (`PhotoViewerView.swift`).
 */
@Composable
fun PhotoPager(
    count: Int,
    startIndex: Int,
    onClose: () -> Unit,
    trailing: @Composable (() -> Unit)? = null,
    bottom: (@Composable (Int) -> Unit)? = null,
    page: @Composable (index: Int) -> Unit,
) {
    val pagerState = rememberPagerState(
        initialPage = startIndex.coerceIn(0, (count - 1).coerceAtLeast(0)),
        pageCount = { count },
    )
    var chromeShown by remember { mutableStateOf(true) }
    // Zoom lives in the page content; the pager only needs to stop paging while
    // it is zoomed, otherwise a pinch would also swipe.
    var zoomed by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val pull = remember { Animatable(0f) }
    val pullThreshold = with(LocalDensity.current) { 140.dp.toPx() }
    Dialog(
        onDismissRequest = onClose,
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false,
        ),
    ) {
        // A dialog window is its own window and MIUI still hands its decor view the
        // status-bar inset, even though the properties above ask for edge-to-edge:
        // the whole viewer then sat ~55dp low and a landscape photo was centred in
        // what was left, not on the screen. Clear the decor inset on the window
        // itself — the only place this window can be told.
        val view = LocalView.current
        DisposableEffect(Unit) {
            val window = (view.parent as? DialogWindowProvider)?.window
            if (window != null) {
                WindowCompat.setDecorFitsSystemWindows(window, false)
                if (Build.VERSION.SDK_INT >= 30) {
                    // MIUI lays the decor out below the status bar even with the
                    // flag above; clear the window's fit insets, which is what
                    // actually moves it.
                    window.attributes = window.attributes.apply { fitInsetsTypes = 0 }
                }
            }
            onDispose { }
        }

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(DayTaleColors.Paper),
        ) {
            // The photo *is* the backdrop the chrome refracts, so the two slots stay
            // separate: the pager is recorded, the header and rail draw on top of it.
            // One host means one full-screen capture, shared by every disc here.
            GlassBackdropHost(
                modifier = Modifier.fillMaxSize(),
                tier = GlassSettings.resolve(),
                backdropContent = {
                    // Drag down to close while fit; a zoomed photo keeps its pan instead.
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .graphicsLayer { translationY = pull.value }
                            .pointerInput(zoomed) {
                                if (zoomed) return@pointerInput
                                detectVerticalDragGestures(
                                    onDragCancel = { scope.launch { pull.animateTo(0f) } },
                                    onDragEnd = {
                                        if (pull.value > pullThreshold) {
                                            onClose()
                                        } else {
                                            scope.launch { pull.animateTo(0f) }
                                        }
                                    },
                                ) { change, amount ->
                                    change.consume()
                                    scope.launch {
                                        pull.snapTo((pull.value + amount).coerceAtLeast(0f))
                                    }
                                }
                            },
                    ) {
                        HorizontalPager(
                            state = pagerState,
                            modifier = Modifier.fillMaxSize(),
                            userScrollEnabled = !zoomed,
                            // One page either side, so the next photo is already signed
                            // and decoded before the swipe lands (`preloadNeighbours`).
                            beyondViewportPageCount = 1,
                        ) { index ->
                            ZoomablePhoto(
                                onTap = { chromeShown = !chromeShown },
                                onZoomed = { if (it != zoomed) zoomed = it },
                            ) {
                                page(index)
                            }
                        }
                    }
                },
                content = {
                    AnimatedVisibility(
                        visible = chromeShown,
                        enter = fadeIn(),
                        exit = fadeOut(),
                        modifier = Modifier.align(Alignment.TopStart),
                    ) {
                        Column(modifier = Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .windowInsetsPadding(WindowInsets.statusBars)
                                    .padding(horizontal = DayTaleDimens.screenPadding)
                                    .padding(top = 12.dp),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                // Close on the left, the count on the right: the page
                                // number is a status, not a label for the close button.
                                GlassDisc(onClick = onClose) {
                                    Icon(
                                        imageVector = PhosphorIcons.X,
                                        contentDescription = null,
                                        tint = DayTaleColors.Ink,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                                Box(modifier = Modifier.weight(1f))
                                Text(
                                    text = "${pagerState.currentPage + 1} / $count",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = DayTaleColors.Muted,
                                )
                                // Tuning aid, off in release: long-press the glass
                                // switch in Settings to bring the chip back.
                                if (GlassSettings.debugOverlay) {
                                    GlassTierChip()
                                }
                                trailing?.invoke()
                            }
                        }
                    }

                    if (bottom != null) {
                        AnimatedVisibility(
                            visible = chromeShown,
                            enter = fadeIn(),
                            exit = fadeOut(),
                            modifier = Modifier.align(Alignment.BottomCenter),
                        ) {
                            // A dialog is its own window and does not always get the
                            // navigation-bar inset dispatched to it — on those devices
                            // the rail landed on the gesture pill. Prefer the activity's
                            // inset (always correct) and fall back to the dialog's.
                            //
                            // The 76dp of air is deliberate and larger than iOS's 24:
                            // the rail is the bottom-most thing on screen with nothing
                            // under it, so it reads as floating only when the gap clearly
                            // clears the system gesture region on every ROM, including the
                            // ones that report a small or zero inset. Without any number
                            // at all the margin is a flat 108dp.
                            val dialogInset = WindowInsets.navigationBars
                                .asPaddingValues()
                                .calculateBottomPadding()
                            val windowInset = rememberWindowNavigationBarInset()
                            val inset = if (windowInset > dialogInset) windowInset else dialogInset
                            val clearance = if (inset > 0.dp) inset + 76.dp else 108.dp
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(
                                        bottom = clearance,
                                        start = DayTaleDimens.screenPadding,
                                        end = DayTaleDimens.screenPadding,
                                    ),
                                contentAlignment = Alignment.Center,
                            ) {
                                bottom(pagerState.currentPage)
                            }
                        }
                    }

                },
            )
        }
    }
}

/**
 * Debug-only: cycles the forced tier (`Full → Frosted → Flat`) and shows the last
 * frame time, so the three renders can be compared on one device. Gated by
 * `GlassSettings.debugOverlay`, which no shipped build turns on.
 */
@Composable
private fun GlassTierChip(modifier: Modifier = Modifier) {
    val current = GlassSettings.forcedTier ?: GlassSettings.resolve()
    // Poll instead of observing: the frame time changes every frame and nothing
    // outside this debug badge should recompose because of it.
    var frameMillis by remember { mutableStateOf(0f) }
    LaunchedEffect(Unit) {
        while (true) {
            frameMillis = GlassMonitor.lastFrameMillis
            delay(500)
        }
    }
    val next = when (current) {
        GlassTier.Full -> GlassTier.Frosted
        GlassTier.Frosted -> GlassTier.Flat
        GlassTier.Flat -> GlassTier.Full
    }
    Text(
        text = "${current.name} ${frameMillis.toInt()}ms",
        style = MaterialTheme.typography.labelSmall,
        color = DayTaleColors.Ink,
        modifier = modifier
            .clip(RoundedCornerShape(6.dp))
            .background(Color(0xFF6D4AFF))
            .clickable { GlassSettings.forcedTier = next }
            .padding(horizontal = 8.dp, vertical = 4.dp),
    )
}

/**
 * Pinch to inspect, double-tap to jump between fit and 2.5×, one tap to hide
 * the chrome. Panning is only allowed while zoomed, and the pager stops
 * scrolling as soon as [onZoomed] reports scale > 1 so a pinch cannot swipe.
 */
@Composable
private fun ZoomablePhoto(
    onTap: () -> Unit,
    onZoomed: (Boolean) -> Unit,
    content: @Composable () -> Unit,
) {
    var scale by remember { mutableStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    var box by remember { mutableStateOf(IntSize.Zero) }

    fun clamp() {
        val maxX = (box.width * (scale - 1f)) / 2f
        val maxY = (box.height * (scale - 1f)) / 2f
        offset = Offset(
            offset.x.coerceIn(-maxX, maxX),
            offset.y.coerceIn(-maxY, maxY),
        )
        if (scale <= 1.01f) {
            scale = 1f
            offset = Offset.Zero
        }
        onZoomed(scale > 1.01f)
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .onSizeChanged { box = it }
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
                translationX = offset.x
                translationY = offset.y
            }
            .pointerInput(Unit) {
                detectTapGestures(
                    onTap = { onTap() },
                    onDoubleTap = {
                        scale = if (scale > 1f) 1f else 2.5f
                        if (scale == 1f) offset = Offset.Zero
                        clamp()
                    },
                )
            }
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false)
                    do {
                        val event = awaitPointerEvent()
                        if (event.changes.count { it.pressed } >= 2) {
                            val zoom = event.calculateZoom()
                            val pan = event.calculatePan()
                            if (zoom != 1f || pan != Offset.Zero) {
                                scale = (scale * zoom).coerceIn(1f, 5f)
                                if (scale > 1f) offset += pan
                                event.changes.forEach { it.consume() }
                            }
                        }
                    } while (event.changes.any { it.pressed })
                    clamp()
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        content()
    }
}
