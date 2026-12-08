import CoreGraphics

/// Which layout a finished pinch asks for, if any.
///
/// Kept out of the view so both directions can be tested without a running
/// gesture: spreading the grid opens the film, closing the film returns to the
/// grid. The thresholds sit well inside the travel of a deliberate pinch, so a
/// hand that merely rests two fingers on the page cannot flip it.
enum MomentLayoutPinch {
    /// A spread shorter than this is not a request for the film. Wide enough to
    /// be a real gesture: a 15% spread used to hand the photo over in the first
    /// third of the pinch, which felt like the page jumping ahead of the hand.
    static let expandThreshold: CGFloat = 1.3
    /// A close shallower than this is not a request for the grid.
    static let collapseThreshold: CGFloat = 0.8

    /// The layout to switch to, or nil when the pinch said nothing — a no-op,
    /// the wrong direction for the layout on screen, or too small to count.
    static func resolve(layout: String, scale: CGFloat) -> String? {
        if layout == "grid", scale >= expandThreshold { return "timeline" }
        if layout == "timeline", scale <= collapseThreshold { return "grid" }
        return nil
    }
}
