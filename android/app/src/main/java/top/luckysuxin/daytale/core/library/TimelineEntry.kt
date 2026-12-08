package top.luckysuxin.daytale.core.library

import top.luckysuxin.daytale.core.db.MomentRecord
import top.luckysuxin.daytale.design.CoverImage
import top.luckysuxin.daytale.core.model.MomentSummary

/**
 * One row of a timeline: either a moment this phone owns, or a cloud moment the
 * server returned. The two are merged, never stored together (`TimelineEntry.merge`
 * on iOS; Technical-Spec §7.4).
 */
sealed interface TimelineEntry {
    /** `YYYY-MM-DD`; the primary sort key on both sides. */
    val eventDate: String

    /** Photos in this moment, for the card's count line and the header total. */
    val photoCount: Int

    data class Local(
        val record: MomentRecord,
        override val photoCount: Int,
        /** Front-first covers for the card's stack; empty for a moment with no photos. */
        val covers: List<CoverImage> = emptyList(),
        val doneCount: Int = 0,
        val failedCount: Int = 0,
        /** The cover's pixel size, when the reference knows it: the reel's aspect. */
        val coverWidth: Int? = null,
        val coverHeight: Int? = null,
    ) : TimelineEntry {
        override val eventDate: String get() = record.eventDate
    }

    data class Cloud(val moment: MomentSummary) : TimelineEntry {
        override val eventDate: String get() = moment.eventDate
        override val photoCount: Int get() = moment.photoCount
    }
}

/** Stable identity across both sides: the local row's id or the cloud id. */
val TimelineEntry.id: String
    get() = when (this) {
        is TimelineEntry.Local -> record.localId
        is TimelineEntry.Cloud -> moment.id
    }

/**
 * Merges a page of cloud moments into the local rows, both already sorted.
 *
 * Rules, in order:
 * 1. A local record with `remoteMomentId` replaces its cloud row (the local twin
 *    is where a new photo would land, so it must be the one on screen).
 * 2. Cloud rows sort as `(eventDate, 0, createdAt, id)` — the server's DTO has
 *    no `sortOrder`, so it is always 0, not the moment's real position.
 * 3. Ties keep the local row first: it is the user's own copy.
 * 4. Strings compare ordinally, matching SQLite's BINARY collation.
 */
fun mergeTimeline(
    local: List<TimelineEntry.Local>,
    cloud: List<MomentSummary>,
): List<TimelineEntry> {
    val covered = local.mapNotNull { it.record.remoteMomentId }.toSet()
    val result = ArrayList<TimelineEntry>(local.size + cloud.size)
    var i = 0
    var j = 0
    while (i < local.size || j < cloud.size) {
        val localEntry = local.getOrNull(i)
        val cloudEntry = cloud.getOrNull(j)
        when {
            localEntry == null -> {
                if (cloudEntry!!.id !in covered) result += TimelineEntry.Cloud(cloudEntry)
                j++
            }
            cloudEntry == null -> {
                result += localEntry
                i++
            }
            cloudEntry.id in covered -> j++
            compareLocalToCloud(localEntry, cloudEntry) <= 0 -> {
                result += localEntry
                i++
            }
            else -> {
                result += TimelineEntry.Cloud(cloudEntry)
                j++
            }
        }
    }
    return result
}

/**
 * The four-tuple from §7.4, compared left to right:
 * `(eventDate, sortOrder, createdAt, id)`, with the cloud side's `sortOrder`
 * pinned to 0 because the DTO does not carry one.
 */
private fun compareLocalToCloud(local: TimelineEntry.Local, cloud: MomentSummary): Int {
    val record = local.record
    val byDate = record.eventDate.compareTo(cloud.eventDate)
    if (byDate != 0) return byDate
    val byOrder = record.sortOrder.compareTo(0)
    if (byOrder != 0) return byOrder
    val byCreated = record.createdAt.compareTo(cloud.createdAt)
    if (byCreated != 0) return byCreated
    return record.localId.compareTo(cloud.id)
}
