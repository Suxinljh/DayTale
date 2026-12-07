import SwiftUI

/// Three photos fanned as a stack, ported from the Web `CoverStack`: one flat in
/// front, one tucked to each side and turned ±7°. Every size and offset is the
/// Web's percentage of the frame, so the composition scales with the card
/// instead of needing a second set of numbers per size.
struct CoverStack: View {
    /// Front first, then the two that peek out behind; missing slots stay empty
    /// (an album created a minute ago, a moment whose photos were just removed).
    let sources: [AssetSource?]
    /// Frame radius; the inner cards take a smaller radius derived from it.
    var cornerRadius: CGFloat = 18

    /// Transitional URL entry point; Phase C moves the call sites onto `sources:`
    /// so a cover can mix a local asset and a backed-up one.
    init(urls: [URL?], cornerRadius: CGFloat = 18) {
        self.sources = urls.map { AssetSource.remoteURL($0) }
        self.cornerRadius = cornerRadius
    }

    init(sources: [AssetSource?], cornerRadius: CGFloat = 18) {
        self.sources = sources
        self.cornerRadius = cornerRadius
    }

    /// Slots without a photo still need to look like a photo surface, so they
    /// borrow the same tinted placeholder the Web uses instead of an icon or a
    /// bare tray-coloured hole.
    private static let placeholderURL = URL(string: "https://cdn.luckysuxin.top/example-phone.jpg")!

    private static var placeholder: AssetSource {
        .direct(url: placeholderURL)
    }

    var body: some View {
        GeometryReader { proxy in
            let side = min(proxy.size.width, proxy.size.height)
            let behind = side * 0.36
            let front = side * 0.46
            // Centre of each back card sits 23% of the frame off-centre, and a
            // touch below the middle, as on the Web.
            let spread = side * 0.23
            let drop = side * 0.06

            ZStack {
                tile(sources[safe: 1] ?? nil, size: behind, radius: side * 0.035)
                    .rotationEffect(.degrees(-7))
                    .offset(x: -spread, y: drop)
                tile(sources[safe: 2] ?? nil, size: behind, radius: side * 0.035)
                    .rotationEffect(.degrees(7))
                    .offset(x: spread, y: drop)
                tile(sources[safe: 0] ?? nil, size: front, radius: side * 0.035)
            }
            .frame(width: proxy.size.width, height: proxy.size.height)
        }
        // Same tray grey as the settings cards, so covers sit on the same
        // surface language as the rest of the app instead of a 3.5% white
        // wash that reads as near-black on the OLED paper.
        .background(
            RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                .fill(Theme.raised)
        )
        .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
    }

    /// No drop shadow: on the raised tray the cards read as one surface, and the
    /// hairline is what separates a photo from the grey behind it.
    private func tile(_ source: AssetSource?, size: CGFloat, radius: CGFloat) -> some View {
        RemoteImage(source: source ?? Self.placeholder)
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            // The hairline is what separates a photo from the tray; the
            // placeholder already has its own tint, so it needs no edge.
            .overlay {
                if source != nil {
                    RoundedRectangle(cornerRadius: radius, style: .continuous)
                        .stroke(Color.white.opacity(0.22), lineWidth: 2)
                }
            }
    }
}

private extension Array {
    /// Tolerates a short `coverImages` without forcing every call site to pad.
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}
