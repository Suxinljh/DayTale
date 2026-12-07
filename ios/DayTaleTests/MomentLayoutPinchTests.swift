import XCTest
@testable import DayTale

/// The moment page changes how it reads, not what it holds: spread the grid and
/// the film opens, close the film and the grid comes back — and neither happens
/// on a pinch that was only resting on the page.
final class MomentLayoutPinchTests: XCTestCase {
    func testSpreadingTheGridOpensTheFilm() {
        XCTAssertEqual(MomentLayoutPinch.resolve(layout: "grid", scale: 1.4), "timeline")
    }

    func testClosingTheFilmReturnsToTheGrid() {
        XCTAssertEqual(MomentLayoutPinch.resolve(layout: "timeline", scale: 0.7), "grid")
    }

    func testASmallSpreadLeavesTheGridAlone() {
        XCTAssertNil(MomentLayoutPinch.resolve(layout: "grid", scale: 1.05))
    }

    func testAShallowCloseLeavesTheFilmAlone() {
        XCTAssertNil(MomentLayoutPinch.resolve(layout: "timeline", scale: 0.95))
    }

    func testTheWrongDirectionDoesNothing() {
        XCTAssertNil(MomentLayoutPinch.resolve(layout: "grid", scale: 0.7))
        XCTAssertNil(MomentLayoutPinch.resolve(layout: "timeline", scale: 1.4))
    }

    func testAStillPinchDoesNothing() {
        XCTAssertNil(MomentLayoutPinch.resolve(layout: "grid", scale: 1))
        XCTAssertNil(MomentLayoutPinch.resolve(layout: "timeline", scale: 1))
    }

    func testTheThresholdsThemselvesCount() {
        XCTAssertEqual(
            MomentLayoutPinch.resolve(layout: "grid", scale: MomentLayoutPinch.expandThreshold),
            "timeline"
        )
        XCTAssertEqual(
            MomentLayoutPinch.resolve(
                layout: "timeline",
                scale: MomentLayoutPinch.collapseThreshold
            ),
            "grid"
        )
    }
}
