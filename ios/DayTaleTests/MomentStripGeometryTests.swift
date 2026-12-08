import XCTest
@testable import DayTale

/// The film's geometry contract: frames keep their cover's own ratio, and the
/// pads let the first and last frame put their own centre on the viewport's
/// centre. Both are pure functions so the rule can be held still here instead
/// of only in a screenshot.
final class MomentStripGeometryTests: XCTestCase {
    private let height: CGFloat = 255.6
    private let budget: CGFloat = 281
    private let viewport: CGFloat = 402
    private let gap: CGFloat = 4

    func testPortraitCoverKeepsSharedHeight() {
        let size = filmFrameSize(ratio: 0.6, height: height, maxWidth: budget)
        XCTAssertEqual(size.height, height, accuracy: 0.001)
        XCTAssertEqual(size.width, height * 0.6, accuracy: 0.001)
    }

    func testLandscapeCoverFillsBudgetAndShrinksHeight() {
        let size = filmFrameSize(ratio: 1.9, height: height, maxWidth: budget)
        XCTAssertEqual(size.width, budget, accuracy: 0.001)
        XCTAssertEqual(size.height, budget / 1.9, accuracy: 0.001)
    }

    func testSquareCoverStaysSquare() {
        let size = filmFrameSize(ratio: 1, height: height, maxWidth: budget)
        XCTAssertEqual(size.width, size.height, accuracy: 0.001)
        XCTAssertEqual(size.height, height, accuracy: 0.001)
    }

    func testUltraWideCoverIsClampedToBudget() {
        let size = filmFrameSize(ratio: 3.4, height: height, maxWidth: budget)
        XCTAssertEqual(size.width, budget, accuracy: 0.001)
        XCTAssertEqual(size.width / size.height, 3.4, accuracy: 0.001)
    }

    func testVeryTallCoverStopsAtMinimumRatio() {
        let size = filmFrameSize(ratio: 0.12, height: height, maxWidth: budget)
        XCTAssertEqual(size.width, height * 0.4, accuracy: 0.001)
        XCTAssertEqual(size.height, height, accuracy: 0.001)
    }

    /// The end inset is half of what the end frame does not cover, so the first
    /// and last frame can put their own centre on the middle — whatever their
    /// width — instead of being stopped by the content edge.
    func testEndInsetCentresAnEndFrame() {
        XCTAssertEqual(filmEdgeInset(viewport: 402, width: 281), 60.5, accuracy: 0.001)
        XCTAssertEqual(filmEdgeInset(viewport: 402, width: 90), 156, accuracy: 0.001)
        XCTAssertEqual(filmEdgeInset(viewport: 874, width: 315), 279.5, accuracy: 0.001)
    }

    /// A frame wider than the viewport needs no inset, and a negative one would
    /// push the content out of reach.
    func testEndInsetNeverGoesNegative() {
        XCTAssertEqual(filmEdgeInset(viewport: 402, width: 402), 0, accuracy: 0.001)
        XCTAssertEqual(filmEdgeInset(viewport: 402, width: 520), 0, accuracy: 0.001)
    }

    // MARK: - Snapping

    /// A flick forwards always moves at least one frame forwards, even when the
    /// projection would land back on the frame it started from.
    func testAForwardFlickAlwaysAdvancesOneFrame() {
        let centers: [CGFloat] = [160, 479, 798, 1117]
        let index = filmSnapIndex(centers: centers, aim: 500, releasedAt: 479, velocity: 900)
        XCTAssertEqual(index, 2)
    }

    /// A flick backwards never lands forwards — the film does not rebound
    /// against the finger.
    func testABackwardFlickNeverLandsForwards() {
        let centers: [CGFloat] = [160, 479, 798, 1117]
        let index = filmSnapIndex(centers: centers, aim: 780, releasedAt: 479, velocity: -900)
        XCTAssertEqual(index, 0)
    }

    /// A hard flick may carry more than one frame, still in the same direction.
    func testAHardFlickCanCarryFurther() {
        let centers: [CGFloat] = [160, 479, 798, 1117]
        let index = filmSnapIndex(centers: centers, aim: 1117, releasedAt: 479, velocity: 2600)
        XCTAssertEqual(index, 3)
    }

    /// A release with almost no speed is not a flick: it settles on the nearest.
    func testASlowReleaseSettlesWhereItIs() {
        let centers: [CGFloat] = [160, 479, 798]
        let index = filmSnapIndex(centers: centers, aim: 500, releasedAt: 479, velocity: 120)
        XCTAssertEqual(index, 1)
    }

    /// At either end the film stops on the end frame instead of leaving the
    /// content.
    func testTheEndsClamp() {
        let centers: [CGFloat] = [160, 479, 798]
        XCTAssertEqual(filmSnapIndex(centers: centers, aim: 900, releasedAt: 798, velocity: 2000), 2)
        XCTAssertEqual(filmSnapIndex(centers: centers, aim: 0, releasedAt: 160, velocity: -2000), 0)
    }

    /// Without a release position the snap still lands on the frame nearest the
    /// projection.
    func testWithoutAReleasePositionItStillSnaps() {
        let centers: [CGFloat] = [100, 300, 500]
        XCTAssertEqual(filmSnapIndex(centers: centers, aim: 420, releasedAt: nil, velocity: 0), 2)
    }

    // MARK: - Depth

    /// Depth falloff: full size at the centre, the floor far away, and strictly
    /// decreasing in between — the web film's curve, ported.
    func testDepthFalloffRecedesWithDistance() {
        let centre = MomentStrip.falloff(distance: 0)
        XCTAssertEqual(centre.scale, 1, accuracy: 0.001)
        XCTAssertEqual(centre.opacity, 1, accuracy: 0.001)

        let neighbour = MomentStrip.falloff(distance: 230)
        XCTAssertLessThan(neighbour.scale, 1)
        XCTAssertGreaterThan(neighbour.scale, MomentStrip.minScale)

        let far = MomentStrip.falloff(distance: 5000)
        XCTAssertEqual(far.scale, MomentStrip.minScale, accuracy: 0.001)
        XCTAssertEqual(far.opacity, MomentStrip.minOpacity, accuracy: 0.001)

        XCTAssertGreaterThan(
            MomentStrip.falloff(distance: 200).scale,
            MomentStrip.falloff(distance: 600).scale
        )
    }

    /// The spotlight scrim: nothing on the focused frame, a real darkening on the
    /// frame right beside it, a ceiling far away, and monotonic in between.
    func testSpotlightScrimLeavesOnlyTheFocusLit() {
        XCTAssertEqual(MomentStrip.scrim(distance: 0), 0, accuracy: 0.0001)

        // One frame away on a 393pt-wide portrait phone: the neighbour must
        // already read as clearly behind the light.
        XCTAssertGreaterThan(MomentStrip.scrim(distance: 279), 0.35)

        let far = MomentStrip.scrim(distance: 5000)
        XCTAssertEqual(far, MomentStrip.scrimMax, accuracy: 0.001)

        // The scrim only ever gets darker with distance, never lighter.
        XCTAssertLessThan(
            MomentStrip.scrim(distance: 200),
            MomentStrip.scrim(distance: 600)
        )
    }
}
