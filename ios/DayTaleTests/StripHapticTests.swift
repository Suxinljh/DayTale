import XCTest
@testable import DayTale

/// The featured strip ticks when it lands on another moment — never on the
/// initial focus, never on the insertion slot's own id, and never more than
/// once per 100ms.
final class StripHapticTests: XCTestCase {
    private let start = Date(timeIntervalSinceReferenceDate: 1_000)

    func testSwitchingBetweenMomentsTicks() {
        XCTAssertTrue(
            StripHaptic.allowsSwitch(
                from: "a", to: "b", lastTick: .distantPast, now: start
            )
        )
    }

    func testFirstFocusAfterLoadIsNotASwitch() {
        XCTAssertFalse(
            StripHaptic.allowsSwitch(
                from: nil, to: "a", lastTick: .distantPast, now: start
            )
        )
    }

    func testEnteringTheInsertionSlotIsNotASwitch() {
        XCTAssertFalse(
            StripHaptic.allowsSwitch(
                from: "a", to: InsertMotion.slotId, lastTick: .distantPast, now: start
            )
        )
    }

    func testLeavingTheInsertionSlotIsNotASwitch() {
        XCTAssertFalse(
            StripHaptic.allowsSwitch(
                from: InsertMotion.slotId, to: "a", lastTick: .distantPast, now: start
            )
        )
    }

    func testRepeatedFocusDoesNotTick() {
        XCTAssertFalse(
            StripHaptic.allowsSwitch(
                from: "a", to: "a", lastTick: .distantPast, now: start
            )
        )
    }

    func testTicksAreThrottledToOncePer100ms() {
        XCTAssertFalse(
            StripHaptic.allowsSwitch(
                from: "b", to: "c", lastTick: start, now: start.addingTimeInterval(0.05)
            )
        )
        XCTAssertTrue(
            StripHaptic.allowsSwitch(
                from: "b", to: "c", lastTick: start, now: start.addingTimeInterval(0.1)
            )
        )
    }
}
