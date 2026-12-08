package top.luckysuxin.daytale.core.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

/**
 * All local-library reads and writes. Every method is small on purpose: the
 * rules (what a delete means, what a cover is) live in `MomentStore`, which is
 * plain Kotlin and testable without an emulator.
 */
@Dao
interface MomentDao {

    @Insert
    suspend fun insertMoment(record: MomentRecord)

    @Insert
    suspend fun insertRefs(refs: List<PhotoRef>)

    @Insert
    suspend fun insertRef(ref: PhotoRef)

    @Update
    suspend fun updateMoment(record: MomentRecord)

    @Query("DELETE FROM photo_refs WHERE refId = :refId")
    suspend fun deleteRef(refId: String)

    @Query("DELETE FROM photo_refs WHERE momentLocalId = :localId")
    suspend fun deleteRefsOfMoment(localId: String)

    @Query("DELETE FROM moment_records WHERE localId = :localId")
    suspend fun deleteMoment(localId: String)

    @Query("SELECT * FROM moment_records WHERE localId = :localId")
    suspend fun moment(localId: String): MomentRecord?

    @Query("SELECT * FROM moment_records WHERE remoteMomentId = :remoteId LIMIT 1")
    suspend fun momentByRemoteId(remoteId: String): MomentRecord?

    @Query("SELECT * FROM moment_records ORDER BY eventDate, createdAt, localId")
    fun allMoments(): Flow<List<MomentRecord>>

    /** Snapshot for the backup summary; the screen wants one number, not a stream. */
    @Query("SELECT * FROM moment_records")
    suspend fun allMomentsOnce(): List<MomentRecord>

    @Query("SELECT COUNT(*) FROM photo_refs WHERE backupState != 'DONE'")
    suspend fun pendingPhotoCountOnce(): Int

    @Query("SELECT COUNT(*) FROM moment_records")
    fun momentCount(): Flow<Int>

    @Query(
        "SELECT * FROM moment_records WHERE albumId = :albumId " +
            "ORDER BY eventDate, createdAt, localId",
    )
    fun momentsInAlbum(albumId: String): Flow<List<MomentRecord>>

    @Query("SELECT * FROM photo_refs WHERE momentLocalId = :localId ORDER BY sortIndex")
    fun refsOf(localId: String): Flow<List<PhotoRef>>

    @Query("SELECT * FROM photo_refs WHERE momentLocalId = :localId ORDER BY sortIndex")
    suspend fun refsOfOnce(localId: String): List<PhotoRef>

    @Query("SELECT * FROM photo_refs WHERE momentLocalId = :localId ORDER BY sortIndex LIMIT 1")
    suspend fun firstRef(localId: String): PhotoRef?

    /** The three photos the cover stack fans; the first one is the front tile. */
    @Query("SELECT * FROM photo_refs WHERE momentLocalId = :localId ORDER BY sortIndex LIMIT 3")
    suspend fun coverRefs(localId: String): List<PhotoRef>

    @Query("SELECT COUNT(*) FROM photo_refs WHERE momentLocalId = :localId")
    suspend fun refCount(localId: String): Int

    @Query("SELECT COUNT(*) FROM photo_refs WHERE momentLocalId = :localId AND backupState = 'DONE'")
    suspend fun doneCount(localId: String): Int

    @Query("SELECT COUNT(*) FROM photo_refs WHERE momentLocalId = :localId AND backupState = 'FAILED'")
    suspend fun failedCount(localId: String): Int

    @Query("SELECT MAX(sortIndex) FROM photo_refs WHERE momentLocalId = :localId")
    suspend fun maxSortIndex(localId: String): Int?

    @Query("SELECT * FROM photo_refs WHERE refId = :refId")
    suspend fun ref(refId: String): PhotoRef?

    @Query("UPDATE photo_refs SET backupState = :state, failureReason = :reason WHERE refId = :refId")
    suspend fun setBackupState(refId: String, state: BackupState, reason: String? = null)

    @Query("UPDATE photo_refs SET remoteAssetId = :assetId, backupState = 'DONE', failureReason = NULL WHERE refId = :refId")
    suspend fun markBackedUp(refId: String, assetId: String)

    @Query("UPDATE moment_records SET remoteMomentId = :remoteId WHERE localId = :localId")
    suspend fun setRemoteMomentId(localId: String, remoteId: String)

    /** "Keep it here": the drift is settled, and the row stops being audited. */
    @Query("UPDATE moment_records SET remoteMomentId = NULL WHERE localId = :localId")
    suspend fun clearRemoteMomentId(localId: String)

    @Query("UPDATE moment_records SET updatedAt = :at WHERE localId = :localId")
    suspend fun touchMoment(localId: String, at: Long)

    /**
     * Unbacked refs oldest first: the queue order the pump promises. A row is
     * pending whenever it is not DONE, which is exactly what the resume scan
     * needs after a kill (`Technical-Spec §9.3`).
     */
    @Query(
        """
        SELECT * FROM photo_refs
        WHERE backupState != 'DONE'
        ORDER BY sortIndex
        """,
    )
    suspend fun pendingRefs(): List<PhotoRef>

    /** Moments with anything left to upload, oldest first — the pump's order. */
    @Query(
        """
        SELECT DISTINCT m.* FROM moment_records m
        JOIN photo_refs r ON r.momentLocalId = m.localId
        WHERE r.backupState != 'DONE'
        ORDER BY m.createdAt ASC
        """,
    )
    suspend fun momentsWithPendingRefs(): List<MomentRecord>

    /** Backup bookkeeping for the settings screen. */
    @Query("SELECT COUNT(*) FROM photo_refs WHERE backupState != 'DONE'")
    fun pendingPhotoCount(): Flow<Int>

    @Query("SELECT COUNT(*) FROM moment_records WHERE remoteMomentId IS NOT NULL")
    fun backedUpMomentCount(): Flow<Int>

    /** Refused picks must not leave rows behind; called after a failed insert. */
    @Transaction
    suspend fun insertMomentWithRefs(record: MomentRecord, refs: List<PhotoRef>) {
        insertMoment(record)
        insertRefs(refs)
    }

    /** Account deletion: the rows are the user's, and the account is gone. */
    @Query("DELETE FROM photo_refs")
    suspend fun clearRefs()

    @Query("DELETE FROM moment_records")
    suspend fun clearMoments()
}
