import SwiftUI

/// Design tokens lifted from `src/styles/index.css` + `design-tokens/*.css`.
/// The Web app is a dark, photo-first surface: void black paper, signal white
/// ink, one violet accent. Values are duplicated here on purpose — the native
/// client has no build step that could compile the CSS custom properties.
enum Theme {
    static let paper = Color(red: 0, green: 0, blue: 0)
    /// iOS intentionally deviates from the Web `--color-paper-raised: #0f0f0f`:
    /// on a pure-black paper that gray melts into the background, so cards sit
    /// at #212121 instead — clearly elevated while staying neutral.
    static let raised = Color(white: 0.13)
    static let ink = Color.white
    static let muted = Color(red: 0.459, green: 0.459, blue: 0.459)
    static let line = Color(red: 0.902, green: 0.902, blue: 0.902).opacity(0.1)
    static let accent = Color(red: 0.678, green: 0.365, blue: 0.957)
    /// Destructive actions and inline failures (matches the Web `destructive`).
    static let danger = Color(red: 1, green: 0.271, blue: 0.227)

    static let corner: CGFloat = 18
    static let cardGap: CGFloat = 20
}

extension Font {
    /// Montserrat is the Latin and numeric face on both clients; it carries no
    /// Chinese glyphs, so CoreText falls back to PingFang and Chinese copy stays
    /// on the system face. A display serif (`.serif`, i.e. Songti for Chinese)
    /// was tried and dropped: Chinese set in Songti reads heavy at title sizes.
    static func display(_ style: Font.TextStyle) -> Font {
        .montserrat("Montserrat-SemiBold", style)
    }

    /// Body copy and prose: same family, regular cut, scaled with Dynamic Type.
    static func text(_ style: Font.TextStyle) -> Font {
        .montserrat("Montserrat-Regular", style)
    }

    /// Figures that must line up (storage sizes, counts, dates).
    static func figure(_ style: Font.TextStyle) -> Font {
        .montserrat("Montserrat-SemiBold", style)
    }

    private static func montserrat(_ name: String, _ style: Font.TextStyle) -> Font {
        .custom(name, size: UIFont.preferredFont(forTextStyle: style.ui).pointSize, relativeTo: style)
    }

    /// The wordmark is Montserrat Bold, the Web's `--font-sans` face. The Web
    /// pulls it from Google Fonts; the bundle carries the cut so the brand mark
    /// renders identically offline (Info.plist `UIAppFonts`).
    static func brand(_ size: CGFloat = 34) -> Font {
        .custom("Montserrat-Bold", size: size)
    }
}

private extension Font.TextStyle {
    /// `Font.TextStyle` has no public size, so ask UIKit once per style.
    var ui: UIFont.TextStyle {
        switch self {
        case .largeTitle: return .largeTitle
        case .title: return .title1
        case .title2: return .title2
        case .title3: return .title3
        case .headline: return .headline
        case .subheadline: return .subheadline
        case .body: return .body
        case .callout: return .callout
        case .footnote: return .footnote
        case .caption: return .caption1
        case .caption2: return .caption2
        @unknown default: return .body
        }
    }
}

extension View {
    func card() -> some View {
        self
            .background(Theme.raised)
            .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
    }
}
