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

    @Query("DELETE FROM moment_records WHERE localId = :localId")
    suspend fun deleteMoment(localId: String)

    @Query("SELECT * FROM moment_records WHERE localId = :localId")
    suspend fun moment(localId: String): MomentRecord?

    @Query("SELECT * FROM moment_records WHERE remoteMomentId = :remoteId LIMIT 1")
    suspend fun momentByRemoteId(remoteId: String): MomentRecord?

    @Query("SELECT * FROM moment_records ORDER BY eventDate, createdAt, localId")
    fun allMoments(): Flow<List<MomentRecord>>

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

    @Query("SELECT * FROM photo_refs WHERE refId = :refId")
    suspend fun ref(refId: String): PhotoRef?

    @Query("UPDATE photo_refs SET backupState = :state WHERE refId = :refId")
    suspend fun setBackupState(refId: String, state: BackupState)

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
}
