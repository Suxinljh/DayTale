import SwiftUI

/// The round surface the system's own controls wear on iOS 26: Liquid Glass,
/// with the press feedback that comes with it. Older systems have no glass, so
/// they fall back to the raised disc — the closest thing the palette offers.
private struct GlassCircle: ViewModifier {
    var interactive: Bool

    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            if interactive {
                content.glassEffect(.regular.interactive(), in: .circle)
            } else {
                content.glassEffect(.regular, in: .circle)
            }
        } else {
            content.background(Theme.raised, in: Circle())
        }
    }
}

extension View {
    /// Round glass control surface. Pass `interactive: false` for non-buttons.
    func glassCircle(interactive: Bool = true) -> some View {
        modifier(GlassCircle(interactive: interactive))
    }
}
