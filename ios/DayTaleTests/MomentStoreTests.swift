import SwiftData
import XCTest
@testable import DayTale

/// Phase C: creating a moment must be a local write, and the merged list must
/// keep one row per moment no matter which side its photos are on.
@MainActor
final class MomentStoreTests: XCTestCase {
    private func makeStore() throws -> (MomentStore, ModelContainer) {
        let schema = Schema([ImportRecord.self, MomentRecord.self, PhotoRef.self])
        let container = try ModelContainer(
            for: schema,
            configurations: [ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)]
        )
        return (MomentStore(context: ModelContext(container)), container)
    }

    func testCreateWritesMomentAndRefs() throws {
        let (store, _) = try makeStore()
        let assets = [
            PickedAsset(
                localIdentifier: "A1",
                filename: "a.heic",
                pixelWidth: 100,
                pixelHeight: 200,
                capturedAt: Date()
            ),
            PickedAsset(
                localIdentifier: "A2",
                filename: "b.heic",
                pixelWidth: 200,
                pixelHeight: 100,
                capturedAt: Date()
            ),
        ]

        let record = try store.create(
            albumId: "album-1",
            title: "海边的下午",
            eventDate: Date(),
            details: nil,
            assets: assets
        )

        XCTAssertNil(record.remoteMomentId, "A fresh moment must not claim a cloud twin")
        XCTAssertEqual(store.moments(inAlbum: "album-1").count, 1)
        let refs = store.refs(momentLocalId: record.localId)
        XCTAssertEqual(refs.count, 2)
        XCTAssertEqual(refs.map(\.sortIndex), [0, 1])
        XCTAssertEqual(refs.first?.localIdentifier, "A1")
        XCTAssertTrue(store.coverSources(for: record).isEmpty == false)
    }

    func testRemoveRefKeepsTheMoment() throws {
        let (store, _) = try makeStore()
        let record = try store.create(
            albumId: "album-1",
            title: "标题",
            eventDate: Date(),
            details: nil,
            assets: [
                PickedAsset(
                    localIdentifier: "A1",
                    filename: "a.heic",
                    pixelWidth: 1,
                    pixelHeight: 1,
                    capturedAt: nil
                )
            ]
        )
        let ref = try XCTUnwrap(store.refs(momentLocalId: record.localId).first)

        try store.removeRef(ref)

        XCTAssertTrue(store.refs(momentLocalId: record.localId).isEmpty)
        XCTAssertEqual(store.moments(inAlbum: "album-1").count, 1)
    }

    func testAppendingToACloudMomentCreatesOneTwin() throws {
        let (store, _) = try makeStore()
        let summary = MomentSummary(
            id: "remote-1",
            albumId: "album-1",
            title: "云端的瞬间",
            description: nil,
            eventDate: "2026-12-01",
            coverAssetId: nil,
            coverUrl: nil,
            coverImages: [],
            coverWidth: nil,
            coverHeight: nil,
            photoCount: 3,
            status: "active",
            createdAt: 1,
            updatedAt: 1
        )
        let asset = PickedAsset(
            localIdentifier: "A1",
            filename: "a.heic",
            pixelWidth: 1,
            pixelHeight: 1,
            capturedAt: nil
        )

        try store.append([asset], toLocalTwinOfMoment: summary)
        try store.append([asset], toLocalTwinOfMoment: summary)

        let twins = store.moments(inAlbum: "album-1")
        XCTAssertEqual(twins.count, 1, "Appending twice must reuse the same twin")
        XCTAssertEqual(twins.first?.remoteMomentId, "remote-1")
        XCTAssertEqual(store.refs(momentLocalId: twins[0].localId).count, 2)
    }

    func testMergeReplacesTheCloudRowWithItsTwin() throws {
        let (store, _) = try makeStore()
        let summary = MomentSummary(
            id: "remote-1",
            albumId: "album-1",
            title: "云端的瞬间",
            description: nil,
            eventDate: "2026-12-01",
            coverAssetId: nil,
            coverUrl: nil,
            coverImages: [],
            coverWidth: nil,
            coverHeight: nil,
            photoCount: 3,
            status: "active",
            createdAt: 1,
            updatedAt: 1
        )
        try store.append(
            [
                PickedAsset(
                    localIdentifier: "A1",
                    filename: "a.heic",
                    pixelWidth: 1,
                    pixelHeight: 1,
                    capturedAt: nil
                )
            ],
            toLocalTwinOfMoment: summary
        )

        let merged = TimelineEntry.merge(
            local: store.moments(inAlbum: "album-1"),
            remote: [summary]
        )

        XCTAssertEqual(merged.count, 1)
        guard case .local = merged[0] else {
            return XCTFail("The twin must win, so the new photo is visible")
        }
    }

    func testMergeOrdersByTheServerTuple() throws {
        let (store, _) = try makeStore()
        _ = try store.create(
            albumId: "album-1",
            title: "十二月三日",
            eventDate: try XCTUnwrap(MomentStore.date(fromDayString: "2026-12-03")),
            details: nil,
            assets: []
        )
        _ = try store.create(
            albumId: "album-1",
            title: "十二月一日",
            eventDate: try XCTUnwrap(MomentStore.date(fromDayString: "2026-12-01")),
            details: nil,
            assets: []
        )

        let remote = [
            MomentSummary(
                id: "r-2",
                albumId: "album-1",
                title: "十二月二日",
                description: nil,
                eventDate: "2026-12-02",
                coverAssetId: nil,
                coverUrl: nil,
                coverImages: [],
                coverWidth: nil,
                coverHeight: nil,
                photoCount: 1,
                status: "active",
                createdAt: 1,
                updatedAt: 1
            )
        ]

        let merged = TimelineEntry.merge(
            local: store.moments(inAlbum: "album-1"),
            remote: remote
        )

        XCTAssertEqual(merged.map(\.title), ["十二月一日", "十二月二日", "十二月三日"])
    }
}
