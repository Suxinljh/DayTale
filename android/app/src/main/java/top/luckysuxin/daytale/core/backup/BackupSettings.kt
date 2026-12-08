package top.luckysuxin.daytale.core.backup

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.backupDataStore by preferencesDataStore(name = "backup")

/**
 * The two switches the pump honours. Both default to on, which is the product
 * decision: photos are backed up automatically over Wi-Fi until the user says
 * otherwise (`PRD §6`, Play compliance item 5).
 */
class BackupSettings(private val context: Context) {

    private object Keys {
        val Enabled = booleanPreferencesKey("auto_backup_enabled")
        val WifiOnly = booleanPreferencesKey("wifi_only")
        val LastSuccess = longPreferencesKey("last_success_at")
    }

    val autoBackupEnabled: Flow<Boolean> =
        context.backupDataStore.data.map { it[Keys.Enabled] ?: true }

    val wifiOnly: Flow<Boolean> =
        context.backupDataStore.data.map { it[Keys.WifiOnly] ?: true }

    suspend fun setAutoBackupEnabled(enabled: Boolean) {
        context.backupDataStore.edit { it[Keys.Enabled] = enabled }
    }

    suspend fun setWifiOnly(wifiOnly: Boolean) {
        context.backupDataStore.edit { it[Keys.WifiOnly] = wifiOnly }
    }

    /** The sheet's "上次备份" line; 0 means never since this install. */
    val lastBackupAt: Flow<Long> =
        context.backupDataStore.data.map { it[Keys.LastSuccess] ?: 0L }

    suspend fun recordBackupSuccess() {
        context.backupDataStore.edit { it[Keys.LastSuccess] = System.currentTimeMillis() }
    }
}
