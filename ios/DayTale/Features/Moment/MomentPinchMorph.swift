import CoreGraphics

/// The geometry behind the pinch between the two readings of a moment.
///
/// The page does not zoom. The photo under the fingers is what moves: it grows
/// out of its grid tile into the frame the film will give it, and on the way
/// back it shrinks from that frame into its tile. Everything else is only
/// scenery that recedes — which is why these are two rectangles and never a
/// scale factor for the whole page.
enum MomentPinchMorph {
    /// 0 at rest, 1 once the fingers have travelled the whole way to the other
    /// layout, and a little past 1 beyond that, heavily damped: the hero keeps
    /// following a hard pinch without letting it fly off the screen.
    ///
    /// The travel inside that range is a smoothstep, not a straight line. Linear
    /// hands the photo to the film in the first tenth of the pinch and then
    /// leaves the rest of the gesture with nothing to do, which reads as a jump.
    /// A smoothstep leaves the tile gently, moves most while the hand moves
    /// most, and settles into the frame instead of stopping there.
    static func progress(layout: String, scale: CGFloat) -> CGFloat {
        let raw: CGFloat
        switch layout {
        case "grid":
            raw = (scale - 1) / (MomentLayoutPinch.expandThreshold - 1)
        case "timeline":
            raw = (1 - scale) / (1 - MomentLayoutPinch.collapseThreshold)
        default:
            return 0
        }
        guard raw > 0 else { return 0 }
        guard raw > 1 else { return raw * raw * (3 - 2 * raw) }
        // Past the threshold the hero keeps leaning, but toward a ceiling a
        // hair over 1: the fingers can always see it is past the point of no
        // return, and can never drag it more than a few points further.
        return 1 + 0.1 * (1 - exp(-(raw - 1) * 0.5))
    }

    /// Where the timeline layout will park the focused frame.
    ///
    /// The timeline reads header → film, with the film centred in whatever the
    /// header leaves over (its two spacers split the remainder), so the frame's
    /// centre does not sit on the viewport's middle but half a header below it.
    /// A hero that grew to the viewport's middle would visibly hop when the
    /// film takes over.
    static func filmRect(
        viewport: CGSize,
        headerHeight: CGFloat,
        blurbHeight: CGFloat,
        filmSize: CGSize
    ) -> CGRect {
        let spacing: CGFloat = 14
        let gaps = blurbHeight > 0 ? spacing * 4 : spacing * 3
        let fixed = headerHeight + filmSize.height + blurbHeight + gaps
        let slack = max(viewport.height - fixed, 0)
        let centreY = headerHeight + spacing + slack / 2 + filmSize.height / 2
        return CGRect(
            x: (viewport.width - filmSize.width) / 2,
            y: centreY - filmSize.height / 2,
            width: filmSize.width,
            height: filmSize.height
        )
    }

    /// The hero's box at a point in the gesture.
    static func rect(from start: CGRect, to end: CGRect, progress: CGFloat) -> CGRect {
        let t = min(max(progress, 0), 1)
        return CGRect(
            x: start.minX + (end.minX - start.minX) * t,
            y: start.minY + (end.minY - start.minY) * t,
            width: start.width + (end.width - start.width) * t,
            height: start.height + (end.height - start.height) * t
        )
    }
}
