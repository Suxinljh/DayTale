package top.luckysuxin.daytale.core.library

import org.junit.Assert.assertEquals
import org.junit.Test
import top.luckysuxin.daytale.core.db.MomentRecord
import top.luckysuxin.daytale.core.model.MomentSummary

class TimelineMergeTest {

    private fun local(
        id: String,
        date: String,
        createdAt: Long = 0,
        sortOrder: Int = 0,
        remoteId: String? = null,
    ) = TimelineEntry.Local(
        MomentRecord(
            localId = id,
            remoteMomentId = remoteId,
            albumId = "album",
            title = id,
            eventDate = date,
            sortOrder = sortOrder,
            createdAt = createdAt,
            updatedAt = createdAt,
        ),
        photoCount = 1,
    )

    private fun cloud(id: String, date: String, createdAt: Long = 0) =
        MomentSummary(id = id, albumId = "album", title = id, eventDate = date, createdAt = createdAt)

    private fun ids(entries: List<TimelineEntry>) = entries.map {
        when (it) {
            is TimelineEntry.Local -> "local:${it.record.localId}"
            is TimelineEntry.Cloud -> "cloud:${it.moment.id}"
        }
    }

    @Test
    fun `local twin replaces its cloud row`() {
        val merged = mergeTimeline(
            local = listOf(local("l1", "2025-03-02", remoteId = "m1")),
            cloud = listOf(cloud("m1", "2025-03-02")),
        )
        assertEquals(listOf("local:l1"), ids(merged))
    }

    @Test
    fun `orders by event date across both sources`() {
        val merged = mergeTimeline(
            local = listOf(local("l1", "2025-03-02")),
            cloud = listOf(cloud("m1", "2025-01-01"), cloud("m2", "2025-05-01")),
        )
        assertEquals(listOf("cloud:m1", "local:l1", "cloud:m2"), ids(merged))
    }

    @Test
    fun `same date keeps the local row first`() {
        val merged = mergeTimeline(
            local = listOf(local("l1", "2025-03-02", createdAt = 100)),
            cloud = listOf(cloud("m1", "2025-03-02", createdAt = 100)),
        )
        assertEquals(listOf("local:l1", "cloud:m1"), ids(merged))
    }

    @Test
    fun `cloud sortOrder is pinned to zero`() {
        // A negative local sortOrder must beat the cloud row on the same day,
        // which only holds if the cloud side really compares as 0.
        val merged = mergeTimeline(
            local = listOf(local("l1", "2025-03-02", sortOrder = -1, createdAt = 500)),
            cloud = listOf(cloud("m1", "2025-03-02", createdAt = 0)),
        )
        assertEquals(listOf("local:l1", "cloud:m1"), ids(merged))
    }

    @Test
    fun `strings compare ordinally like sqlite`() {
        // 'Z' (0x5A) sorts before 'a' (0x61) in SQLite's BINARY collation too.
        val merged = mergeTimeline(
            local = emptyList(),
            cloud = listOf(cloud("m1", "2025-03-02"), cloud("m2", "2025-03-02Z")),
        )
        assertEquals(listOf("cloud:m1", "cloud:m2"), ids(merged))
    }

    @Test
    fun `empty local list passes cloud rows through`() {
        val merged = mergeTimeline(emptyList(), listOf(cloud("m1", "2025-01-01")))
        assertEquals(listOf("cloud:m1"), ids(merged))
    }
}
