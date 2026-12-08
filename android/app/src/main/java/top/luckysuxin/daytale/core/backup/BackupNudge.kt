package top.luckysuxin.daytale.core.backup

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.first
import top.luckysuxin.daytale.core.library.MomentStore

private val Context.nudgeDataStore by preferencesDataStore(name = "backup_nudge")

/**
 * Decides whether it is fair to mention backup yet (`BackupNudge.swift`).
 *
 * The prompt is the only way a user who never taps a backup button learns the
 * feature exists, so it has to stay rare, explainable and permanently
 * dismissible. All three rules live here; screens only ask.
 */
class BackupNudge(private val context: Context) {

    private object Keys {
        val ShownCount = intPreferencesKey("shown_count")
        val LastShownAt = longPreferencesKey("last_shown_at")
        val Disabled = booleanPreferencesKey("disabled")
    }

    /**
     * True only when every guard passes: something exists to lose, the user has
     * not opted out, the ceiling is not reached, and enough time has passed.
     */
    suspend fun shouldPrompt(summary: MomentStore.BackupSummary): Boolean {
        val prefs = context.nudgeDataStore.data.first()
        if (prefs[Keys.Disabled] == true) return false
        val shown = prefs[Keys.ShownCount] ?: 0
        if (shown >= MAX_PROMPTS) return false
        if (summary.totalMoments == 0 || summary.backedUpMoments >= summary.totalMoments) {
            return false
        }
        // The first moment is the one worth explaining; afterwards it takes volume.
        if (shown > 0 && summary.pendingPhotos < PENDING_THRESHOLD) return false
        val last = prefs[Keys.LastShownAt] ?: 0L
        return System.currentTimeMillis() - last >= COOLDOWN_MILLIS
    }

    suspend fun recordPrompt() {
        context.nudgeDataStore.edit { prefs ->
            prefs[Keys.ShownCount] = (prefs[Keys.ShownCount] ?: 0) + 1
            prefs[Keys.LastShownAt] = System.currentTimeMillis()
        }
    }

    suspend fun dismissForever() {
        context.nudgeDataStore.edit { it[Keys.Disabled] = true }
    }

    private companion object {
        /** Past three it reads as nagging and invites a complaint, not a backup. */
        const val MAX_PROMPTS = 3
        const val COOLDOWN_MILLIS = 14L * 24 * 3600 * 1000
        const val PENDING_THRESHOLD = 30
    }
}
