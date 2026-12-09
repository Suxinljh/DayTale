package top.luckysuxin.daytale.glass

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.FrameMetrics
import android.view.Window

/**
 * Watches real frame times and drops the tier when the device cannot hold 60fps
 * with glass on screen.
 *
 * Uses [Window.OnFrameMetricsAvailableListener] rather than a Choreographer loop:
 * these are the platform's own per-frame numbers, including GPU work, so they see
 * cost our own instrumentation would miss.
 *
 * Frames are per **window**, and the photo viewer is a `Dialog` — a window of its
 * own. That is why this tracks a set of windows rather than one: a listener on the
 * activity would see nothing while the viewer is open, and the viewer is exactly
 * where glass lives. [attach] is reference counted so two hosts sharing the
 * activity window do not double count.
 *
 * Windows are 5s and only ones with a glass surface on screen count, so scrolling a
 * list on another tab can never cost the viewer its glass. A drop needs a streak of
 * bad windows (see [shouldDegrade]): one page open is janky on any phone.
 */
object GlassMonitor {

    private const val TAG = "GlassMonitor"
    private const val WINDOW_MS = 5_000L

    private class Binding(val listener: Window.OnFrameMetricsAvailableListener) {
        var refs = 0
    }

    private val windows = LinkedHashMap<Window, Binding>()

    /** Last frame's total duration, for the debug overlay only; not Compose state. */
    @Volatile
    var lastFrameMillis: Float = 0f
        private set

    private var windowStartedAt = 0L
    private var frames = 0
    private var jankyFrames = 0
    private var sawGlass = false
    private var badStreak = 0
    private var lastDegradeAt: Long? = null

    /** Idempotent per window; call it from whatever hosts the glass. */
    fun attach(window: Window) {
        val existing = windows[window]
        if (existing != null) {
            existing.refs++
            return
        }
        val listener = Window.OnFrameMetricsAvailableListener { _, metrics, _ -> onFrame(metrics) }
        window.addOnFrameMetricsAvailableListener(listener, Handler(Looper.getMainLooper()))
        windows[window] = Binding(listener).apply { refs = 1 }
        if (windows.size == 1) windowStartedAt = SystemClock.uptimeMillis()
    }

    fun detach(window: Window) {
        val binding = windows[window] ?: return
        binding.refs--
        if (binding.refs > 0) return
        window.removeOnFrameMetricsAvailableListener(binding.listener)
        windows.remove(window)
    }

    /** Forgets the streak and the cooldown, so a fresh verdict can be reached at once. */
    fun forgetPolicy() {
        badStreak = 0
        lastDegradeAt = null
    }

    /** Safety net for activity teardown: listeners must not outlive their windows. */
    fun detachAll() {
        windows.forEach { (window, binding) ->
            window.removeOnFrameMetricsAvailableListener(binding.listener)
        }
        windows.clear()
        badStreak = 0
        windowStartedAt = 0L
        frames = 0
        jankyFrames = 0
        sawGlass = false
    }

    private fun onFrame(metrics: FrameMetrics) {
        if (GlassSettings.glassSurfacesOnScreen > 0) sawGlass = true

        frames++
        val totalNanos = metrics.getMetric(FrameMetrics.TOTAL_DURATION)
        lastFrameMillis = totalNanos / 1_000_000f
        if (totalNanos > GLASS_JANK_BUDGET_NANOS) {
            jankyFrames++
        }

        val now = SystemClock.uptimeMillis()
        if (windowStartedAt == 0L) {
            windowStartedAt = now
            return
        }
        if (now - windowStartedAt < WINDOW_MS) return

        val ratio = if (frames == 0) 0f else jankyFrames.toFloat() / frames
        val bad = sawGlass && ratio > GLASS_JANK_RATIO && frames >= GLASS_MIN_WINDOW_FRAMES
        badStreak = if (bad) badStreak + 1 else 0
        val tier = GlassSettings.resolve()
        val sinceLast = lastDegradeAt?.let { now - it }
        val degrade = shouldDegrade(
            windowJankRatio = ratio,
            badWindowStreak = badStreak,
            sawGlassInWindow = sawGlass,
            windowFrames = frames,
            msSinceLastDegrade = sinceLast,
            currentTier = tier,
        )
        if (degrade) {
            val next = nextTierBelow(tier)
            if (next != null) {
                GlassSettings.degradeTo(next)
                lastDegradeAt = now
                Log.i(
                    TAG,
                    "degraded $tier -> $next (jank ${(ratio * 100).toInt()}% x$badStreak windows)",
                )
            }
        }
        frames = 0
        jankyFrames = 0
        sawGlass = false
        windowStartedAt = now
    }
}
