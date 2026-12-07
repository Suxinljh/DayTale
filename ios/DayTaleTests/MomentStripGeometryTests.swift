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

    /// A frame is ~281pt wide on a 402pt portrait screen, so one screenful of
    /// travel carries exactly one frame — the tight portrait feel.
    func testAPortraitFlickCarriesOneFrame() {
        let centers: [CGFloat] = [100, 385, 670, 955]
        let index = filmSnapIndex(centers: centers, aim: 955, releasedAt: 385, maxTravel: 382)
        XCTAssertEqual(index, 2)
    }

    /// The same travel on a landscape screen, where frames are only ~315pt
    /// wide, carries several — the film actually moves.
    func testALandscapeFlickCarriesSeveralFrames() {
        let centers: [CGFloat] = stride(from: 160.0, through: 1600.0, by: 319.0).map { $0 }
        // 319pt per frame: two steps (638) fit an 830pt budget, three do not.
        let index = filmSnapIndex(centers: centers, aim: 1600, releasedAt: 160, maxTravel: 830)
        XCTAssertEqual(index, 2)
    }

    /// However small the budget, a flick always advances at least one frame.
    func testTheFirstStepIsAlwaysAllowed() {
        let centers: [CGFloat] = [100, 385, 670]
        let index = filmSnapIndex(centers: centers, aim: 670, releasedAt: 100, maxTravel: 1)
        XCTAssertEqual(index, 1)
    }

    /// Without a release position the snap still lands on the frame nearest the
    /// projection.
    func testWithoutAReleasePositionItStillSnaps() {
        let centers: [CGFloat] = [100, 300, 500]
        XCTAssertEqual(filmSnapIndex(centers: centers, aim: 420, releasedAt: nil, maxTravel: 100), 2)
    }

    /// Travel follows speed, and scales with the viewport: one screenful is the
    /// ordinary flick, whatever the screen.
    func testFlickTravelFollowsSpeedAndViewport() {
        XCTAssertEqual(filmFlickTravel(viewport: 402, velocity: 120), 402 * 0.55, accuracy: 0.001)
        XCTAssertEqual(filmFlickTravel(viewport: 402, velocity: 900), 402 * 0.95, accuracy: 0.001)
        XCTAssertEqual(filmFlickTravel(viewport: 874, velocity: 900), 874 * 0.95, accuracy: 0.001)
        XCTAssertEqual(filmFlickTravel(viewport: 874, velocity: -2600), 874 * 1.5, accuracy: 0.001)
    }

}
