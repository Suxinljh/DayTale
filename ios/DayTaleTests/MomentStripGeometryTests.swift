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

    /// At rest (offset 0) the first frame's own centre is the viewport centre —
    /// no half-of-a-slot error, whatever the frame's width.
    func testFirstFrameCentresItselfAtRest() {
        for first in [90, 117, 200, 281] as [CGFloat] {
            let widths: [CGFloat] = [first, 281, 150]
            let pads = filmPads(viewport: viewport, widths: widths, gap: gap)
            let centers = filmCenters(widths: widths, lead: pads.lead + gap, gap: gap)
            XCTAssertEqual(centers[0], viewport / 2, accuracy: 0.001, "first \(first)")
        }
    }

    /// At the end of the scroll the last frame is centred too, so a narrow last
    /// frame is not left stranded against the trailing edge.
    func testLastFrameCentresItselfAtEndOfScroll() {
        for last in [90, 117, 200, 281] as [CGFloat] {
            let widths: [CGFloat] = [281, 150, last]
            let pads = filmPads(viewport: viewport, widths: widths, gap: gap)
            let centers = filmCenters(widths: widths, lead: pads.lead + gap, gap: gap)
            let content = pads.lead + gap + widths.reduce(0, +)
                + gap * CGFloat(widths.count - 1) + gap + pads.trail
            let offset = content - viewport
            XCTAssertEqual(centers[2] - offset, viewport / 2, accuracy: 0.001, "last \(last)")
        }
    }

    /// Neighbouring centres are half of each frame's own width plus the gap
    /// apart — never a shared slot width.
    func testCentresFollowEachFrameWidth() {
        let widths: [CGFloat] = [117, 281, 90]
        let pads = filmPads(viewport: viewport, widths: widths, gap: gap)
        let centers = filmCenters(widths: widths, lead: pads.lead + gap, gap: gap)
        XCTAssertEqual(centers[1] - centers[0], 117 / 2 + gap + 281 / 2, accuracy: 0.001)
        XCTAssertEqual(centers[2] - centers[1], 281 / 2 + gap + 90 / 2, accuracy: 0.001)
    }

    /// A frame wider than the viewport gets no pad and no negative inset.
    func testPadsClampToZeroForOversizedFrames() {
        let pads = filmPads(viewport: viewport, widths: [420, 420], gap: gap)
        XCTAssertEqual(pads.lead, 0, accuracy: 0.001)
        XCTAssertEqual(pads.trail, 0, accuracy: 0.001)
    }

    /// A gentle flick moves exactly one frame even though the deceleration is
    /// projected far past the finger.
    func testAGentleFlickMovesOneFrame() {
        let centers: [CGFloat] = [100, 300, 500, 700, 900]
        // Released on frame 1 (centered at 300), projected landing at 900.
        let index = filmSnapIndex(centers: centers, aim: 900, releasedAt: 300, maxSkip: 1)
        XCTAssertEqual(index, 2)
    }

    /// A hard flick may carry a few frames, but never the whole film.
    func testAHardFlickIsStillCapped() {
        let centers: [CGFloat] = [100, 300, 500, 700, 900]
        let index = filmSnapIndex(centers: centers, aim: 900, releasedAt: 300, maxSkip: 3)
        XCTAssertEqual(index, 4)
        // Released on frame 0: three frames of travel puts it on frame 3, even
        // though the projection reached frame 4.
        let capped = filmSnapIndex(centers: centers, aim: 900, releasedAt: 100, maxSkip: 3)
        XCTAssertEqual(capped, 3)
    }

    /// Without a recorded release position the snap still lands on the frame
    /// nearest the projection — the old behaviour, kept as the fallback.
    func testWithoutAReleasePositionItStillSnaps() {
        let centers: [CGFloat] = [100, 300, 500]
        XCTAssertEqual(filmSnapIndex(centers: centers, aim: 420, releasedAt: nil, maxSkip: 1), 2)
    }

    /// Speeds map to travel: a nudge is one frame, a firm flick two, a hard one
    /// three.
    func testFlickTravelFollowsSpeed() {
        XCTAssertEqual(filmFlickSkip(velocity: -120), 1)
        XCTAssertEqual(filmFlickSkip(velocity: 600), 1)
        XCTAssertEqual(filmFlickSkip(velocity: 1200), 2)
        XCTAssertEqual(filmFlickSkip(velocity: -2600), 3)
    }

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
}
