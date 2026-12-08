import XCTest
@testable import DayTale

/// The pinch moves one photo between two boxes: its grid tile and the frame the
/// film will give it. These are the numbers behind that flight.
final class MomentPinchMorphTests: XCTestCase {
    // MARK: - Progress

    func testARestingPinchHasTravelledNowhere() {
        XCTAssertEqual(MomentPinchMorph.progress(layout: "grid", scale: 1), 0)
        XCTAssertEqual(MomentPinchMorph.progress(layout: "timeline", scale: 1), 0)
    }

    func testTheThresholdIsAFullJourney() {
        XCTAssertEqual(
            MomentPinchMorph.progress(layout: "grid", scale: MomentLayoutPinch.expandThreshold),
            1,
            accuracy: 0.001
        )
        XCTAssertEqual(
            MomentPinchMorph.progress(
                layout: "timeline",
                scale: MomentLayoutPinch.collapseThreshold
            ),
            1,
            accuracy: 0.001
        )
    }

    func testTheJourneyIsContinuous() {
        // Halfway through the pinch is halfway through the flight: a smoothstep
        // passes through its own middle, and never moves backwards on the way.
        let middle = 1 + (MomentLayoutPinch.expandThreshold - 1) / 2
        XCTAssertEqual(
            MomentPinchMorph.progress(layout: "grid", scale: middle),
            0.5,
            accuracy: 0.001
        )
        XCTAssertLessThan(
            MomentPinchMorph.progress(layout: "grid", scale: 1.05),
            MomentPinchMorph.progress(layout: "grid", scale: 1.2)
        )
    }

    /// The photo leaves its tile gently: a tenth of the pinch barely lifts it,
    /// which is what stops the hand-over from reading as a jump.
    func testTheFlightLeavesTheTileGently() {
        let early = 1 + (MomentLayoutPinch.expandThreshold - 1) * 0.1
        XCTAssertLessThan(MomentPinchMorph.progress(layout: "grid", scale: early), 0.05)
    }

    /// And it settles into the frame rather than stopping dead, so the last
    /// tenth of the pinch is slower than the middle of it.
    func testTheFlightSettlesIntoTheFrame() {
        let range = MomentLayoutPinch.expandThreshold - 1
        let late = MomentPinchMorph.progress(layout: "grid", scale: 1 + range * 0.9)
            - MomentPinchMorph.progress(layout: "grid", scale: 1 + range * 0.8)
        let middle = MomentPinchMorph.progress(layout: "grid", scale: 1 + range * 0.55)
            - MomentPinchMorph.progress(layout: "grid", scale: 1 + range * 0.45)
        XCTAssertLessThan(late, middle)
    }

    /// Past the threshold the hero keeps following, but heavily damped — a hard
    /// pinch stretches it, it does not fling it.
    func testAHardPinchOnlyCreepsPastTheEnd() {
        let hard = MomentPinchMorph.progress(layout: "grid", scale: 2)
        XCTAssertGreaterThan(hard, 1)
        XCTAssertLessThan(hard, 1.2)
    }

    func testPinchingTheWrongWayDoesNotMoveThePhoto() {
        XCTAssertEqual(MomentPinchMorph.progress(layout: "grid", scale: 0.8), 0)
        XCTAssertEqual(MomentPinchMorph.progress(layout: "timeline", scale: 1.2), 0)
    }

    // MARK: - Where the film will put the frame

    func testTheFilmFrameIsCentredHorizontally() {
        let rect = MomentPinchMorph.filmRect(
            viewport: CGSize(width: 393, height: 852),
            headerHeight: 110,
            blurbHeight: 0,
            filmSize: CGSize(width: 275, height: 367)
        )
        XCTAssertEqual(rect.midX, 196.5, accuracy: 0.5)
        XCTAssertEqual(rect.width, 275, accuracy: 0.5)
        XCTAssertEqual(rect.height, 367, accuracy: 0.5)
    }

    /// Not the viewport's middle: the header sits above the film, and the two
    /// spacers split what it leaves, so the frame ends up half a header lower.
    func testTheFilmFrameSitsBelowTheViewportsMiddle() {
        let rect = MomentPinchMorph.filmRect(
            viewport: CGSize(width: 393, height: 852),
            headerHeight: 110,
            blurbHeight: 0,
            filmSize: CGSize(width: 275, height: 367)
        )
        XCTAssertGreaterThan(rect.midY, 426)
        // 110 + 14 + (852 - 110 - 367 - 42) / 2 + 183.5
        XCTAssertEqual(rect.midY, 474, accuracy: 0.5)
    }

    /// Landscape carries the blurb below the film, which pushes the frame up.
    func testTheBlurbLiftsTheFilmFrame() {
        let without = MomentPinchMorph.filmRect(
            viewport: CGSize(width: 852, height: 393),
            headerHeight: 90,
            blurbHeight: 0,
            filmSize: CGSize(width: 210, height: 210)
        )
        let with = MomentPinchMorph.filmRect(
            viewport: CGSize(width: 852, height: 393),
            headerHeight: 90,
            blurbHeight: 44,
            filmSize: CGSize(width: 210, height: 210)
        )
        XCTAssertLessThan(with.midY, without.midY)
    }

    // MARK: - The flight

    func testTheHeroStartsOnItsTileAndLandsOnTheFilmFrame() {
        let tile = CGRect(x: 2, y: 200, width: 194, height: 260)
        let film = CGRect(x: 59, y: 290, width: 275, height: 367)

        XCTAssertEqual(MomentPinchMorph.rect(from: tile, to: film, progress: 0), tile)
        XCTAssertEqual(MomentPinchMorph.rect(from: tile, to: film, progress: 1), film)

        let halfway = MomentPinchMorph.rect(from: tile, to: film, progress: 0.5)
        XCTAssertEqual(halfway.midX, (tile.midX + film.midX) / 2, accuracy: 0.5)
        XCTAssertEqual(halfway.midY, (tile.midY + film.midY) / 2, accuracy: 0.5)
        XCTAssertEqual(halfway.width, (tile.width + film.width) / 2, accuracy: 0.5)
    }

    /// The damped overshoot must not push the hero past the frame it is heading
    /// for: the rect clamps at the destination.
    func testTheHeroNeverOvershootsTheFrame() {
        let tile = CGRect(x: 2, y: 200, width: 194, height: 260)
        let film = CGRect(x: 59, y: 290, width: 275, height: 367)
        XCTAssertEqual(MomentPinchMorph.rect(from: tile, to: film, progress: 1.1), film)
    }
}
