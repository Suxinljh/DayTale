import SwiftUI

/// Three photos fanned as a stack, ported from the Web `CoverStack`: one flat in
/// front, one tucked to each side and turned ±7°. Every size and offset is the
/// Web's percentage of the frame, so the composition scales with the card
/// instead of needing a second set of numbers per size.
struct CoverStack: View {
    /// Front first, then the two that peek out behind; missing slots stay empty
    /// (an album created a minute ago, a moment whose photos were just removed).
    let urls: [URL?]
    /// Frame radius; the inner cards take a smaller radius derived from it.
    var cornerRadius: CGFloat = 18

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
                tile(urls[safe: 1] ?? nil, size: behind, radius: side * 0.035)
                    .rotationEffect(.degrees(-7))
                    .offset(x: -spread, y: drop)
                tile(urls[safe: 2] ?? nil, size: behind, radius: side * 0.035)
                    .rotationEffect(.degrees(7))
                    .offset(x: spread, y: drop)
                tile(urls[safe: 0] ?? nil, size: front, radius: side * 0.035)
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

    private func tile(_ url: URL?, size: CGFloat, radius: CGFloat) -> some View {
        RemoteImage(url: url)
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            // Only a loaded photo needs an edge to separate it from the tray;
            // an empty slot is just tray, not a ghost outline.
            .overlay {
                if url != nil {
                    RoundedRectangle(cornerRadius: radius, style: .continuous)
                        .stroke(Color.white.opacity(0.16), lineWidth: 1)
                }
            }
            .shadow(color: .black.opacity(0.35), radius: 7, x: 0, y: 4)
    }
}

private extension Array {
    /// Tolerates a short `coverImages` without forcing every call site to pad.
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}
