import XCTest
@testable import DayTale

/// PRD §8.1: never treat a signed URL as an identity, sign a page in one
/// request, and replace a URL that is about to expire.
@MainActor
final class AccessURLStoreTests: XCTestCase {
    private var store: AccessURLStore!
    private var counter: Counter!

    override func setUp() async throws {
        store = AccessURLStore.shared
        store.reset(with: nil)
        counter = Counter()
        let counter = self.counter!
        let base = "https://img.luckysuxin.top/img/test"
        store.signOverride = { assetIds, variant in
            counter.increment()
            let expiry = Int(Date().timeIntervalSince1970) + 3_600
            return Dictionary(
                uniqueKeysWithValues: assetIds.map {
                    ($0, "\(base)/\($0)_\(variant.rawValue).jpg?exp=\(expiry)&sig=stub")
                }
            )
        }
    }

    override func tearDown() async throws {
        store.signOverride = nil
        store.reset(with: nil)
        store = nil
        counter = nil
    }

    func testWarmSignsThePageOnceAndReusesTheResult() async {
        await store.warm(["a", "b"], variant: .thumbnail)
        XCTAssertEqual(counter.value, 1)

        await store.warm(["a", "b"], variant: .thumbnail)
        XCTAssertEqual(counter.value, 1, "fresh URLs must not be re-signed")

        XCTAssertEqual(
            store.url(assetId: "b", variant: .thumbnail, fallback: nil)?.lastPathComponent,
            "b_thumbnail.jpg"
        )
    }

    func testVariantsCacheApart() async {
        await store.warm(["a"], variant: .thumbnail)
        await store.warm(["a"], variant: .original)

        XCTAssertEqual(counter.value, 2)
        XCTAssertEqual(
            store.url(assetId: "a", variant: .original, fallback: nil)?.lastPathComponent,
            "a_original.jpg"
        )
    }

    func testExpiredFallbackIsResignedBeforeUse() async {
        let expired = "https://img.luckysuxin.top/img/test/a_thumbnail.jpg?exp=1&sig=old"
        // Asking for the URL counts as a hit on the fallback, so warm() sees a
        // cached-but-dead value and signs it again.
        _ = store.url(assetId: "a", variant: .thumbnail, fallback: expired)

        await store.warm(["a"], variant: .thumbnail)

        XCTAssertEqual(counter.value, 1)
        let url = store.url(assetId: "a", variant: .thumbnail, fallback: expired)
        XCTAssertNotEqual(url?.query, "exp=1&sig=old")
    }

    func testRefreshSignsOnlyTheStraggler() async {
        await store.warm(["a", "b"], variant: .original)
        XCTAssertEqual(counter.value, 1)

        let refreshed = await store.refresh("b", variant: .original)

        XCTAssertEqual(counter.value, 2)
        XCTAssertEqual(refreshed?.lastPathComponent, "b_original.jpg")
    }

    func testSignedExpiryParsing() {
        let url = URL(string: "https://x/img/a.jpg?exp=1700000000&sig=abc")!
        XCTAssertEqual(url.signedImageExpiry, Date(timeIntervalSince1970: 1_700_000_000))
        XCTAssertTrue(url.isExpiringWithin(60))
        XCTAssertNil(URL(string: "https://x/img/a.jpg?sig=abc")!.signedImageExpiry)
    }
}

/// Counts sign requests from a non-isolated closure without sharing actor state.
private final class Counter: @unchecked Sendable {
    private let lock = NSLock()
    private var count = 0

    var value: Int {
        lock.lock()
        defer { lock.unlock() }
        return count
    }

    func increment() {
        lock.lock()
        count += 1
        lock.unlock()
    }
}
