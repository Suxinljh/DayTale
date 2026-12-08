import XCTest
@testable import DayTale

/// The budget the API validates on: 8 Chinese characters and 16 Latin ones must
/// be the same number of units, and truncation must never halve an emoji.
final class TextLimitTests: XCTestCase {
    func testChineseCharacterCostsTwoUnits() {
        XCTAssertEqual(TextLimit.units(in: "海边的一天"), 10)
    }

    func testLatinCharacterCostsOneUnit() {
        XCTAssertEqual(TextLimit.units(in: "A day by the sea"), 16)
    }

    func testMixedScriptAddsUp() {
        XCTAssertEqual(TextLimit.units(in: "cookie 饼干"), 11)
    }

    func testTruncatesAtTheChineseBudget() {
        XCTAssertEqual(
            TextLimit.truncate("一二三四五六七八九十", to: TextLimit.titleUnits),
            "一二三四五六七八"
        )
    }

    func testTruncatesAtTheLatinBudget() {
        XCTAssertEqual(
            TextLimit.truncate("A day by the seashore", to: TextLimit.titleUnits),
            "A day by the sea"
        )
    }

    func testKeepsSurrogatePairsWhole() {
        XCTAssertEqual(TextLimit.truncate("海边🌊的一天", to: 5), "海边")
    }
}
