import XCTest
@testable import DayTale

/// Phase A: the provider is the only place that decides which source answers.
/// These tests pin the routing contract so Phase B can add PhotoKit behind it
/// without any view changing.
final class AssetSourceTests: XCTestCase {
    func testIdentityIgnoresSignature() {
        let signed = URL(string: "https://daytale.test/img/a/m/thumbnails/x1.jpg?exp=1&sig=aaa")!
        let resigned = URL(string: "https://daytale.test/img/a/m/thumbnails/x1.jpg?exp=999&sig=bbb")!

        let first = AssetSource.remote(assetId: "x1", url: signed)
        let second = AssetSource.remote(assetId: "x1", url: resigned)

        XCTAssertEqual(first.identity, second.identity)
        XCTAssertEqual(first.id, "rm:x1")
    }

    func testLocalSourcesReportThemselvesAsLocal() {
        XCTAssertTrue(AssetSource.photoKit(localIdentifier: "ABC").isLocal)
        XCTAssertTrue(AssetSource.sandbox(fileName: "copy.jpg").isLocal)
        XCTAssertFalse(AssetSource.remote(assetId: "x1", url: nil).isLocal)
    }

    func testGatewayURLKeepsItsAssetId() throws {
        let url = URL(string: "https://daytale.test/img/albums/a/moments/m/thumbnails/x1.webp?exp=1")!
        let source = try XCTUnwrap(AssetSource.remoteURL(url))

        guard case let .remote(assetId, fallback) = source else {
            return XCTFail("Gateway URL must parse into a remote source")
        }
        XCTAssertEqual(assetId, "x1")
        XCTAssertEqual(fallback, url)
    }

    func testNonGatewayURLStaysDirect() throws {
        let url = URL(string: "https://cdn.luckysuxin.top/example-phone.jpg")!
        let source = try XCTUnwrap(AssetSource.remoteURL(url))

        guard case .direct = source else {
            return XCTFail("A CDN asset must never be signed by our worker")
        }
    }

    func testNilURLProducesNoSource() {
        XCTAssertNil(AssetSource.remoteURL(nil))
    }

    func testProviderReturnsNilForLocalSourcesUntilPhaseB() async {
        let thumbnail = await AssetImageProvider.shared.image(
            for: .photoKit(localIdentifier: "ABC"),
            kind: .thumbnail
        )
        XCTAssertNil(thumbnail)
    }
}
