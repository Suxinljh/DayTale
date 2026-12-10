package top.luckysuxin.daytale.app

import android.content.Context
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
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
import top.luckysuxin.daytale.core.backup.BackupNudge
import top.luckysuxin.daytale.core.backup.BackupService
import top.luckysuxin.daytale.core.backup.BackupSettings
import top.luckysuxin.daytale.core.backup.ImageNormalizer
import top.luckysuxin.daytale.core.networking.ApiClient
import top.luckysuxin.daytale.core.support.GlassPreferences
import top.luckysuxin.daytale.core.support.OfflineCache
import top.luckysuxin.daytale.core.support.PhotoLayoutPreference
import top.luckysuxin.daytale.core.update.ApkDownloader
import top.luckysuxin.daytale.core.update.UpdateCenter
import top.luckysuxin.daytale.core.update.UpdateService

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

    /**
     * The account's default photo layout. Cached for the session so opening a
     * moment never waits on `/api/settings`.
     */
    val photoLayout = PhotoLayoutPreference { auth.photoLayout() }

    /** Signed `/img` URLs; set at sign-in, cleared with the session. */
    val accessUrls = AccessUrlStore(client)

    /**
     * Side-load updates. The manifest is public, so this needs no session; the
     * APK lands in external files, which is what the FileProvider exposes.
     */
    val updateCenter = UpdateCenter(UpdateService(client))

    val updateDownloads = ApkDownloader(
        http = client.http,
        directory = File(context.getExternalFilesDir(null) ?: context.filesDir, "updates"),
    )

    val images = ImagePipeline(
        client = client.http,
        cacheRoot = File(context.cacheDir, "images"),
        // `/img/*` answers on the API host too, so an image host that a carrier
        // cannot reach still has a second address.
        fallbackHost = BuildConfig.API_BASE_URL.toHttpUrlOrNull()?.host,
    )

    /** Backup: settings, normalizer, one-moment coordinator and the pump. */
    val backupSettings = BackupSettings(context)

    /** The once-in-a-while prompt; the featured page is its only caller. */
    val nudge = BackupNudge(context)

    /** Device-local glass switch; see `GlassPreferences` for why it is not synced. */
    val glassPrefs = GlassPreferences(context)

    private val appContext = context.applicationContext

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

    /**
     * The bytes DayTale itself owns: the sandbox library for no-grant picks and
     * the upload staging directory. The system gallery is never measured here.
     */
    fun localCopyBytes(): Long =
        directorySize(media.libraryDirectory()) + directorySize(stagingDirectory())

    fun stagingDirectory(): File = File(appContext.filesDir, "staging")

    /** Account deletion: staged uploads are the user's bytes, and they are gone. */
    fun purgeStaging() {
        runCatching { stagingDirectory().deleteRecursively() }
    }

    /**
     * The whole deletion sequence: server first, then local rows and staged
     * files, then the normal sign-out cleanup through [bindAccount].
     */
    suspend fun deleteAccount(password: String) {
        session.deleteAccount(password) {
            moments.deleteEverything()
            purgeStaging()
        }
    }

    private fun directorySize(directory: File): Long {
        if (!directory.exists()) return 0
        return directory.walkTopDown().filter { it.isFile }.sumOf { it.length() }
    }
}
