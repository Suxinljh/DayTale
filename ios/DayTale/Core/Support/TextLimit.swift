import Foundation
import SwiftUI

/// The one text budget the API and both clients share: a CJK character costs
/// two units and anything else one, so "8 Chinese or 16 Latin characters" is a
/// single number. Mirrors `shared/schemas/text.ts`.
enum TextLimit {
    static let titleUnits = 16
    static let descriptionUnits = 200

    static func units(in text: String) -> Int {
        text.unicodeScalars.reduce(0) { $0 + width(of: $1) }
    }

    /// Drops the tail that would cross the budget. Iterating scalars keeps a
    /// surrogate pair (an emoji) whole instead of halving it.
    static func truncate(_ text: String, to units: Int) -> String {
        guard units > 0 else { return "" }
        var used = 0
        var kept = String.UnicodeScalarView()
        for scalar in text.unicodeScalars {
            let size = width(of: scalar)
            if used + size > units { break }
            used += size
            kept.append(scalar)
        }
        return String(kept)
    }

    /// Full-width punctuation, CJK ideographs, Hangul and the emoji planes.
    private static func width(of scalar: Unicode.Scalar) -> Int {
        switch scalar.value {
        case 0x1100...0x115F,
             0x2E80...0xA4CF,
             0xA960...0xA97F,
             0xAC00...0xD7A3,
             0xF900...0xFAFF,
             0xFE10...0xFE19,
             0xFE30...0xFE6F,
             0xFF00...0xFF60,
             0xFFE0...0xFFE6,
             0x1F300...0x1FAFF,
             0x1FF00...0x1FFFF,
             0x20000...0x3FFFD:
            return 2
        default:
            return 1
        }
    }
}

extension View {
    /// Clips the bound text on every change. A truncating `Binding` setter looks
    /// tidier but the field keeps its own editing buffer: writes that shorten
    /// the value mid-edit are not pushed back to the keyboard, so the user can
    /// type past the budget and only see it after committing.
    func textLimit(_ text: Binding<String>, _ units: Int) -> some View {
        onChange(of: text.wrappedValue) { _, new in
            let clipped = TextLimit.truncate(new, to: units)
            if clipped != new { text.wrappedValue = clipped }
        }
    }
}
