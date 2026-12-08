package top.luckysuxin.daytale.core.library

import java.util.UUID
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import top.luckysuxin.daytale.core.db.BackupState
import top.luckysuxin.daytale.core.db.DayTaleDatabase
import top.luckysuxin.daytale.core.db.MomentRecord
import top.luckysuxin.daytale.core.db.PhotoRef
import top.luckysuxin.daytale.core.db.RefSource
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.core.support.DayFormat

/**
 * Creates and edits moments that live on this phone (`MomentStore.swift`).
 *
 * Everything here is local and offline: no network, no transcode, no upload. A
 * library pick costs one row, and only the Photo Picker fallback copies bytes
 * into [MediaLibrary.LIBRARY_DIR] — that copy is the user's only one, so it is
 * written before the row exists.
 */
class MomentStore(
    private val database: DayTaleDatabase,
    private val media: MediaLibrary,
) {
    private val dao = database.moments()

    /** A photo the user just picked, before it becomes a [PhotoRef]. */
    data class PickedAsset(
        val uri: String?,
        val copiedFileName: String?,
        val filename: String,
        val width: Int,
        val height: Int,
        val capturedAt: Long?,
    )

    /** One local moment plus the count the cards show. */
    data class LocalMoment(
        val record: MomentRecord,
        val photoCount: Int,
        /** The first photo, which the timeline card uses as its cover. */
        val cover: PhotoRef?,
        /** Up to three photos, front first, for the card's cover stack. */
        val covers: List<PhotoRef> = emptyList(),
        /** Backed-up photos, so the card can tell "partly" from "not at all". */
        val doneCount: Int = 0,
        val failedCount: Int = 0,
    )

    /** Called after any local write so the backup pump can pick the queue up. */
    var onPersisted: (() -> Unit)? = null

    /**
     * What the badge, the backup sheet and the settings row read: how many local
     * moments exist, how many have a cloud twin, and how many photos still need
     * bytes. Derived from facts, never stored — there is no sync-state column
     * (`PRD §4.2-1`).
     */
    data class BackupSummary(
        val totalMoments: Int,
        val backedUpMoments: Int,
        val pendingPhotos: Int,
    ) {
        val pendingMoments: Int get() = (totalMoments - backedUpMoments).coerceAtLeast(0)
    }

    val backupSummary: Flow<BackupSummary> =
        combine(dao.allMoments(), dao.pendingPhotoCount()) { records, pending ->
            BackupSummary(
                totalMoments = records.size,
                backedUpMoments = records.count { it.remoteMomentId != null },
                pendingPhotos = pending,
            )
        }

    suspend fun backupSummaryOnce(): BackupSummary {
        val records = dao.allMomentsOnce()
        return BackupSummary(
            totalMoments = records.size,
            backedUpMoments = records.count { it.remoteMomentId != null },
            pendingPhotos = dao.pendingPhotoCountOnce(),
        )
    }

    fun momentsInAlbum(albumId: String): Flow<List<LocalMoment>> =
        dao.momentsInAlbum(albumId).map { records -> records.map { withCount(it) } }

    fun allMoments(): Flow<List<LocalMoment>> =
        dao.allMoments().map { records -> records.map { withCount(it) } }

    fun refs(momentLocalId: String): Flow<List<PhotoRef>> = dao.refsOf(momentLocalId)

    suspend fun refsOnce(momentLocalId: String): List<PhotoRef> = dao.refsOfOnce(momentLocalId)

    suspend fun moment(localId: String): MomentRecord? = dao.moment(localId)

    suspend fun momentForRemote(remoteId: String): MomentRecord? = dao.momentByRemoteId(remoteId)

    /**
     * Writes a moment and its references. Picks that came through the system
     * picker are copied first; a pick with neither bytes nor a URI is skipped
     * rather than failing the whole moment.
     */
    suspend fun create(
        albumId: String,
        title: String,
        eventDateMillis: Long,
        details: String?,
        picks: List<PickedAsset>,
    ): MomentRecord {
        val now = System.currentTimeMillis()
        val record = MomentRecord(
            localId = UUID.randomUUID().toString(),
            albumId = albumId,
            title = title,
            eventDate = DayFormat.of(eventDateMillis),
            details = details,
            createdAt = now,
            updatedAt = now,
        )
        val refs = buildRefs(record.localId, picks, 0)
        dao.insertMomentWithRefs(record, refs)
        // The pump listens here: a brand-new moment is the normal backup trigger
        // (`Technical-Spec §9.4`) and this costs no network by itself.
        onPersisted?.invoke()
        return record
    }

    private suspend fun buildRefs(
        localId: String,
        picks: List<PickedAsset>,
        startIndex: Int,
    ): List<PhotoRef> = picks.mapIndexed { offset, pick ->
        val copied = pick.copiedFileName ?: pick.uri?.let { uri ->
            // The picker's grant is transient; the copy is what survives a
            // reboot and a revoked permission (`PRD §3.4-5`).
            media.copyIntoLibrary(android.net.Uri.parse(uri), pick.filename)
        }
        PhotoRef(
            refId = UUID.randomUUID().toString(),
            momentLocalId = localId,
            source = if (pick.uri != null) RefSource.MEDIA_STORE.name else RefSource.SANDBOX.name,
            mediaUri = pick.uri,
            localFile = copied.takeIf { pick.copiedFileName == null },
            backupState = BackupState.NONE,
            pixelWidth = pick.width,
            pixelHeight = pick.height,
            capturedAt = pick.capturedAt,
            sortIndex = startIndex + offset,
        )
    }

    /** Adds photos to an existing local moment; the new refs re-enter the queue. */
    suspend fun append(localId: String, picks: List<PickedAsset>): Int {
        if (picks.isEmpty()) return 0
        val start = (dao.maxSortIndex(localId) ?: -1) + 1
        val refs = buildRefs(localId, picks, start)
        dao.insertRefs(refs)
        dao.touchMoment(localId, System.currentTimeMillis())
        onPersisted?.invoke()
        return refs.size
    }

    /**
     * Appending to a moment that came from the cloud: it needs a local twin
     * first, otherwise the new photos would have nowhere to live. The twin keeps
     * `remoteMomentId`, so the merged list shows one moment, not two
     * (`PRD §4.1-4`). Returns the local id to navigate to.
     */
    suspend fun appendToLocalTwin(moment: MomentSummary, picks: List<PickedAsset>): String {
        val existing = dao.momentByRemoteId(moment.id)
        val localId = existing?.localId ?: run {
            val now = System.currentTimeMillis()
            val record = MomentRecord(
                localId = UUID.randomUUID().toString(),
                albumId = moment.albumId,
                title = moment.title,
                eventDate = moment.eventDate,
                details = moment.description,
                createdAt = now,
                updatedAt = now,
                remoteMomentId = moment.id,
            )
            dao.insertMoment(record)
            record.localId
        }
        append(localId, picks)
        return localId
    }

    /**
     * Removes one photo from the moment. The system asset is untouched: that is
     * the only correct meaning of "delete" for a reference (`PRD §4.3-3`).
     */
    /** Puts a failed photo back in the queue; the bytes are re-read on the retry. */
    suspend fun retry(ref: PhotoRef) {
        dao.setBackupState(ref.refId, BackupState.QUEUED, null)
    }

    suspend fun removeRef(ref: PhotoRef) {
        media.deleteLibraryFile(ref.localFile)
        dao.deleteRef(ref.refId)
    }

    /**
     * Drops the local moment and its refs. Backed-up bytes are not deleted here;
     * that is the backup coordinator's call.
     */
    suspend fun delete(localId: String) {
        dao.refsOfOnce(localId).forEach { media.deleteLibraryFile(it.localFile) }
        dao.deleteRefsOfMoment(localId)
        dao.deleteMoment(localId)
    }

    /**
     * Drift, "keep it here": detach the row from a cloud copy that no longer
     * exists. The photos stay, and the moment stops being audited as missing.
     */
    suspend fun keepLocal(localId: String) {
        dao.clearRemoteMomentId(localId)
    }

    /**
     * Account deletion only: the account and everything it owned are gone, so the
     * local rows and the copied files go too (`PRD §6.6-3`). Sign-out never
     * calls this — local moments survive a sign-out.
     */
    suspend fun deleteEverything() {
        dao.allMomentsOnce().forEach { record ->
            dao.refsOfOnce(record.localId).forEach { media.deleteLibraryFile(it.localFile) }
        }
        dao.clearRefs()
        dao.clearMoments()
    }

    suspend fun update(
        localId: String,
        title: String? = null,
        eventDateMillis: Long? = null,
        details: String? = null,
    ) {
        val record = dao.moment(localId) ?: return
        dao.updateMoment(
            record.copy(
                title = title ?: record.title,
                eventDate = eventDateMillis?.let(DayFormat::of) ?: record.eventDate,
                details = details ?: record.details,
                updatedAt = System.currentTimeMillis(),
            ),
        )
    }

    /** Photos whose system asset vanished, kept as refs and rendered as holes. */
    suspend fun missingRefIds(momentLocalId: String): Set<String> {        if (!media.access().canRead) return emptySet()
        return refsOnce(momentLocalId)
            .filter { ref -> ref.mediaUri?.let { !media.exists(android.net.Uri.parse(it)) } ?: false }
            .map { it.refId }
            .toSet()
    }

    private suspend fun withCount(record: MomentRecord): LocalMoment {
        val covers = dao.coverRefs(record.localId)
        return LocalMoment(
            record = record,
            photoCount = dao.refCount(record.localId),
            cover = covers.firstOrNull(),
            covers = covers,
            doneCount = dao.doneCount(record.localId),
            failedCount = dao.failedCount(record.localId),
        )
    }
}
