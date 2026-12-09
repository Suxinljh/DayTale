package top.luckysuxin.daytale.core.support

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.glassDataStore by preferencesDataStore(name = "glass")

/**
 * The one device-local glass switch.
 *
 * Device-local, not account-level: whether this phone can hold 60fps with
 * refraction is a property of the phone, and a second phone signed into the same
 * account should make up its own mind. Defaults to on — the shipped look.
 */
class GlassPreferences(private val context: Context) {

    private object Keys {
        val Enabled = booleanPreferencesKey("glass_enabled")
    }

    val enabled: Flow<Boolean> = context.glassDataStore.data.map { it[Keys.Enabled] ?: true }

    suspend fun setEnabled(enabled: Boolean) {
        context.glassDataStore.edit { it[Keys.Enabled] = enabled }
    }
}
