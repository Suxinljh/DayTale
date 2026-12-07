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
}
