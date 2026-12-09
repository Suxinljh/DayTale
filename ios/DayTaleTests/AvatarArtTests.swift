import SwiftUI
import XCTest

@testable import DayTale

/// The avatar and the nickname are seeded by the account id, so both clients
/// have to agree on the result: the same account must look the same on an
/// iPhone and on Android. The expected values below were printed by the Android
/// implementation (`ParityDumpTest`) for the same seeds; if a word is added or
/// the hash changes, this test is what catches the drift.
final class AvatarArtTests: XCTestCase {

    private func hex(_ swatch: BeamAvatar.Swatch) -> String {
        String(
            format: "%02X%02X%02X",
            Int((swatch.red * 255).rounded()),
            Int((swatch.green * 255).rounded()),
            Int((swatch.blue * 255).rounded())
        )
    }

    func testMatchesTheAndroidClient() {
        let expected: [(seed: String, name: String, background: String, wrapper: String, ink: String,
                        tx: Double, ty: Double, rotate: Double, scale: Double, circle: Bool,
                        mouthOpen: Bool, mouthSpread: Int, eyeSpread: Int, faceRotate: Double,
                        faceX: Double, faceY: Double)] = [
            ("user-1", "薄雾独角兽", "999F84", "FFDD00", "000000", -1, -1, 225, 1.0, true,
             true, 0, 0, 5, -1, -6),
            ("u_9fJ2kQ", "迷糊玻璃球", "D6E68A", "999F84", "000000", -3, 7, 147, 1.0, true,
             false, 0, 2, -7, -3, 3.5),
            ("account-42", "冒泡乌龟", "D6E68A", "865298", "FFFFFF", 8, 8, 274, 1.1, false,
             false, 1, 4, -4, 4, 4),
            ("f3b2c1a4-5d6e-4f70-8a9b-0c1d2e3f4a5b", "松绿糖纸", "865298", "D6E68A", "000000",
             1, 7, 223, 1.1, true, false, 1, 3, -3, -7, 3.5),
            ("suxin", "笨拙水杯", "D6E68A", "999F84", "000000", -3, 7, 147, 1.0, true,
             false, 0, 2, 7, -3, 3.5),
        ]

        for row in expected {
            XCTAssertEqual(Nickname.of(row.seed), row.name, "nickname for \(row.seed)")
            let face = BeamAvatar.face(row.seed)
            XCTAssertEqual(hex(face.background), row.background, "background for \(row.seed)")
            XCTAssertEqual(hex(face.wrapper), row.wrapper, "wrapper for \(row.seed)")
            XCTAssertEqual(face.ink, row.ink == "000000" ? .black : .white, "ink for \(row.seed)")
            XCTAssertEqual(face.translateX, row.tx, accuracy: 0.001)
            XCTAssertEqual(face.translateY, row.ty, accuracy: 0.001)
            XCTAssertEqual(face.rotate, row.rotate, accuracy: 0.001)
            XCTAssertEqual(face.scale, row.scale, accuracy: 0.001)
            XCTAssertEqual(face.isCircle, row.circle)
            XCTAssertEqual(face.mouthOpen, row.mouthOpen)
            XCTAssertEqual(face.mouthSpread, row.mouthSpread)
            XCTAssertEqual(face.eyeSpread, row.eyeSpread)
            XCTAssertEqual(face.faceRotate, row.faceRotate, accuracy: 0.001)
            XCTAssertEqual(face.faceTranslateX, row.faceX, accuracy: 0.001)
            XCTAssertEqual(face.faceTranslateY, row.faceY, accuracy: 0.001)
        }
    }

    func testSameSeedDrawsTheSameFace() {
        // The avatar stands in for a photo; it cannot change between launches.
        for index in 0..<40 {
            let seed = "account-\(index)"
            XCTAssertEqual(BeamAvatar.face(seed), BeamAvatar.face(seed))
            XCTAssertEqual(Nickname.of(seed), Nickname.of(seed))
        }
    }

    func testColoursStayInsideThePalette() {
        let palette = BeamAvatar.palette
        for index in 0..<200 {
            let face = BeamAvatar.face("acc_\(index)")
            XCTAssertTrue(palette.contains(face.background))
            XCTAssertTrue(palette.contains(face.wrapper))
            XCTAssertNotEqual(face.background, face.wrapper)
            XCTAssertTrue(face.ink == .black || face.ink == .white)
        }
    }

    func testNicknameFitsTheRow() {
        for index in 0..<300 {
            let name = Nickname.of("id-\(index)")
            XCTAssertFalse(name.isEmpty)
            XCTAssertLessThanOrEqual(name.utf16.count, 10, name)
        }
    }

    func testDifferentAccountsDoNotShareOneName() {
        let names = Set((0..<300).map { Nickname.of("user-\($0)") })
        XCTAssertGreaterThan(names.count, 200)
    }
}
