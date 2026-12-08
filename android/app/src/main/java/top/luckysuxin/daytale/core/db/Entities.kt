package top.luckysuxin.daytale.core.db

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Room is the truth for everything the user created on this phone. The server
 * only learns about a moment when the user backs it up, so `remoteMomentId`
 * being null is the normal case, not a broken one (`LibraryModels.swift`).
 */
@Entity(
    tableName = "moment_records",
    indices = [Index("albumId", "eventDate")],
)
data class MomentRecord(
    @PrimaryKey val localId: String,
    /** Set once a backup creates the cloud draft; never cleared afterwards. */
    val remoteMomentId: String? = null,
    val albumId: String,
    val title: String,
    /** `YYYY-MM-DD`, matching the server so both lists sort on one string. */
    val eventDate: String,
    /** Named `details` on iOS; the web calls it description. */
    val details: String? = null,
    /** Mirrors the server tiebreaker so merged lists stay stable. */
    val sortOrder: Int = 0,
    val createdAt: Long,
    val updatedAt: Long,
) {
    val isBackedUp: Boolean get() = remoteMomentId != null
}

/** Where a backup stands for one photo (`BackupState` on iOS). */
enum class BackupState {
    NONE,
    QUEUED,
    UPLOADING,
    COMPLETING,
    DONE,
    FAILED,
}

/**
 * A separate `refId` per row means the same photo can sit in two moments, and
 * removing it from one never touches the other (PRD §4.2-1).
 */
@Entity(
    tableName = "photo_refs",
    foreignKeys = [
        ForeignKey(
            entity = MomentRecord::class,
            parentColumns = ["localId"],
            childColumns = ["momentLocalId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [Index("momentLocalId"), Index("backupState")],
)
data class PhotoRef(
    @PrimaryKey val refId: String,
    val momentLocalId: String,
    /** `MEDIA_STORE` or `SANDBOX`; local picks carry no bytes. */
    val source: String,
    /** MediaStore content URI, the normal case on Android 13+. */
    val mediaUri: String? = null,
    /** File name under `filesDir/DayTaleLibrary/` for the copied fallback path. */
    val localFile: String? = null,
    val remoteAssetId: String? = null,
    val backupState: BackupState = BackupState.NONE,
    /** Why the last attempt failed, shown on the row; null while fine. */
    val failureReason: String? = null,
    val pixelWidth: Int = 0,
    val pixelHeight: Int = 0,
    val capturedAt: Long? = null,
    val sortIndex: Int = 0,
)

enum class RefSource { MEDIA_STORE, SANDBOX }
