package top.luckysuxin.daytale.app

import android.content.Context
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import top.luckysuxin.daytale.BuildConfig
import top.luckysuxin.daytale.core.auth.AuthService
import top.luckysuxin.daytale.core.auth.SessionManager
import top.luckysuxin.daytale.core.auth.TokenStore
import top.luckysuxin.daytale.core.db.DayTaleDatabase
import top.luckysuxin.daytale.core.images.ImagePipeline
import top.luckysuxin.daytale.core.library.LibraryService
import top.luckysuxin.daytale.core.library.MediaLibrary
import top.luckysuxin.daytale.core.library.MomentStore
import top.luckysuxin.daytale.core.networking.AccessUrlStore
import top.luckysuxin.daytale.core.backup.AutoBackupEngine
import top.luckysuxin.daytale.core.backup.BackupCoordinator
import top.luckysuxin.daytale.core.backup.BackupService
import top.luckysuxin.daytale.core.backup.BackupSettings
import top.luckysuxin.daytale.core.backup.ImageNormalizer
import top.luckysuxin.daytale.core.networking.ApiClient
import top.luckysuxin.daytale.core.support.OfflineCache

/**
 * Manual dependency container, the counterpart of `AppModel`'s `init`.
 *
 * Hand-wired on purpose: one process, one graph. If the graph outgrows this file
 * the switch to Hilt is mechanical.
 */
class AppContainer(context: Context) {

    val client = ApiClient(BuildConfig.API_BASE_URL)

    private val tokenStore = TokenStore(context)
    private val auth = AuthService(client)

    val session = SessionManager(tokenStore, auth, client)

    private val database = DayTaleDatabase.open(context)

    val media = MediaLibrary(context)

    val moments = MomentStore(database, media)

    val library = LibraryService(client)

    /** Signed `/img` URLs; set at sign-in, cleared with the session. */
    val accessUrls = AccessUrlStore(client)

    val images = ImagePipeline(
        client = client.http,
        cacheRoot = File(context.cacheDir, "images"),
    )

    /** Backup: settings, normalizer, one-moment coordinator and the pump. */
    val backupSettings = BackupSettings(context)

    private val backupScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    val backup = BackupCoordinator(
        dao = database.moments(),
        service = BackupService(client),
        normalizer = ImageNormalizer(context),
    )

    val autoBackup = AutoBackupEngine(
        context = context,
        scope = backupScope,
        dao = database.moments(),
        settings = backupSettings,
        coordinator = backup,
    )

    init {
        moments.onPersisted = { autoBackup.pump() }
    }

    /** Last list payloads, so a cold network still shows the library. */
    val offline = OfflineCache(
        directory = File(context.cacheDir, "offline"),
        json = client.json,
    )

    /**
     * Everything that is per-account. Mirrors `AppModel.signIn`: caches belong to
     * one user, and a signed URL is a bearer token for one object.
     */
    fun bindAccount(userId: String?) {
        // Signed in: listen for the network and drain whatever is pending. Signed
        // out: stop, so a deleted account never re-uploads on a stray callback.
        if (userId != null) {
            autoBackup.start()
        } else {
            autoBackup.stop()
        }
        images.setAccount(userId)
        accessUrls.reset(userId)
        if (userId == null) {
            images.reset()
            offline.clear()
        }
    }

    /** Legal pages are served by the Web app, the same text App Review reads. */
    fun legalUrl(path: String): String = "${BuildConfig.API_BASE_URL.trimEnd('/')}/$path"
}
