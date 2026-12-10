package top.luckysuxin.daytale.core.support

import top.luckysuxin.daytale.design.PhotoLayout

/**
 * The account's default layout (`/api/settings.photoLayout`), read once and kept
 * for the session.
 *
 * The preference is the server's, not this phone's (the settings page is the only
 * writer), but opening a moment must not wait on a round trip: the first moment
 * after sign-in fetches it, every moment after that reads the value already here,
 * and the settings screen pushes its own choice in so the next open is right too.
 */
class PhotoLayoutPreference(private val load: suspend () -> String?) {

    private var cached: PhotoLayout? = null

    /** What the session already knows, or null before the first read. */
    fun known(): PhotoLayout? = cached

    /** The default for a freshly opened moment; the grid if the request fails. */
    suspend fun current(): PhotoLayout {
        cached?.let { return it }
        val layout = runCatching { load() }.getOrNull().toLayout()
        cached = layout
        return layout
    }

    /** Called by the settings page, so a change takes effect without a reload. */
    fun remember(layout: PhotoLayout) {
        cached = layout
    }

    private fun String?.toLayout(): PhotoLayout =
        if (this == "timeline") PhotoLayout.FILM else PhotoLayout.GRID
}
