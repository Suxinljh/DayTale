import XCTest
@testable import DayTale

/// PRD §8.3: thumbnails keep their 200 MB, originals their 300 MB, the two
/// together stay under 500 MB, and eviction is least-recently-used first.
@MainActor
final class ImageCacheEvictionTests: XCTestCase {
    private var directory: URL!

    override func setUpWithError() throws {
        directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("daytale-cache-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: directory)
    }

    func testOriginalsOverBudgetDropTheOldestFirst() throws {
        var budgets = ImageCacheBudgets()
        budgets.thumbnails = 10_000
        budgets.originals = 300
        budgets.total = 10_000
        let pipeline = ImagePipeline(directory: directory, budgets: budgets)

        try write("acct_originals_old.jpg", bytes: 200, age: 300)
        try write("acct_originals_new.jpg", bytes: 200, age: 5)

        pipeline.enforceBudgets(force: true)

        XCTAssertEqual(try cachedNames(), ["acct_originals_new.jpg"])
    }

    func testThumbnailsSurviveWhenOnlyTheTotalIsOverBudget() throws {
        var budgets = ImageCacheBudgets()
        budgets.thumbnails = 10_000
        budgets.originals = 10_000
        budgets.total = 500
        let pipeline = ImagePipeline(directory: directory, budgets: budgets)

        try write("acct_thumbnails_a.jpg", bytes: 100, age: 30)
        try write("acct_thumbnails_b.jpg", bytes: 100, age: 20)
        try write("acct_originals_big.jpg", bytes: 400, age: 10)

        pipeline.enforceBudgets(force: true)

        // The original is what gives way; PRD §8.3 evicts it before thumbnails.
        XCTAssertEqual(
            Set(try cachedNames()),
            ["acct_thumbnails_a.jpg", "acct_thumbnails_b.jpg"]
        )
    }

    func testThumbnailsAreEvictedOnlyWhenTheyAloneCannotFit() throws {
        var budgets = ImageCacheBudgets()
        budgets.thumbnails = 150
        budgets.originals = 10_000
        budgets.total = 10_000
        let pipeline = ImagePipeline(directory: directory, budgets: budgets)

        try write("acct_thumbnails_old.jpg", bytes: 100, age: 300)
        try write("acct_thumbnails_new.jpg", bytes: 100, age: 5)

        pipeline.enforceBudgets(force: true)

        XCTAssertEqual(try cachedNames(), ["acct_thumbnails_new.jpg"])
    }

    // MARK: - Helpers

    private func write(_ name: String, bytes: Int, age: TimeInterval) throws {
        let url = directory.appendingPathComponent(name)
        try Data(repeating: 0x41, count: bytes).write(to: url)
        try FileManager.default.setAttributes(
            [.modificationDate: Date(timeIntervalSinceNow: -age)],
            ofItemAtPath: url.path
        )
    }

    private func cachedNames() throws -> [String] {
        try FileManager.default
            .contentsOfDirectory(atPath: directory.path)
            .sorted()
    }
}
