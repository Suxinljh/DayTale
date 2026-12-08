import SwiftUI

/// Shared timing for the insert-a-moment choreography (Web Animation-PRD §12,
/// mirrored on iOS): the add button flies into the strip, the dashed slot
/// opens after the focused card, everything rewinds faster on cancel.
enum InsertMotion {
    /// Delay before the slot's decoration (border, placeholder, hint) fades in.
    static let revealDelayMilliseconds = 200
    /// Scroll-position id of the slot: opening centres it, closing returns to
    /// the anchor moment. A landscape cover can fill the strip's width, so
    /// "after the focused card" is not guaranteed to be on screen otherwise.
    static let slotId = "insert-slot"

    /// Takeoff and the cards making way. A spring instead of a fixed-duration
    /// curve: the button arrives with a little weight and settles, rather than
    /// stopping dead at the end of a linear-ish ease.
    static var open: Animation {
        reducesMotion
            ? .linear(duration: 0)
            : .spring(response: 0.46, dampingFraction: 0.86, blendDuration: 0.15)
    }

    /// Rewind: shorter and tighter, so cancelling reads as decisive even when
    /// it interrupts a flight already in the air.
    static var close: Animation {
        reducesMotion ? .linear(duration: 0) : .spring(response: 0.34, dampingFraction: 0.9)
    }

    /// The slot's decoration, one beat behind the flight.
    static var reveal: Animation {
        reducesMotion ? .linear(duration: 0) : .easeOut(duration: 0.3)
    }

    private static var reducesMotion: Bool {
        UIAccessibility.isReduceMotionEnabled
    }
}

/// Which frame a gesture lands on.
///
/// Ported from CenteredCollectionView / SnappingLayout: take the frame nearest
/// the projected landing, then — when the flick has real speed — make sure the
/// film moves at least one frame *in the direction the finger went*, and never
/// backwards. That is what "one page per flick" actually is; a distance budget
/// cannot express it, because a frame's width depends on the cover.
func filmSnapIndex(
    centers: [CGFloat],
    aim: CGFloat,
    releasedAt: CGFloat?,
    velocity: CGFloat
) -> Int? {
    guard !centers.isEmpty else { return nil }
    func nearest(to x: CGFloat) -> Int {
        centers.enumerated().min { abs($0.element - x) < abs($1.element - x) }?.offset ?? 0
    }

    let landed = nearest(to: aim)
    guard let releasedAt else { return landed }
    let from = nearest(to: releasedAt)

    // A flick that barely moved is not a flick: it settles on the nearest frame,
    // which is the one it started on.
    guard abs(velocity) >= filmFlickVelocity else { return landed }
    if velocity > 0 {
        return min(max(landed, from + 1), centers.count - 1)
    }
    return max(min(landed, from - 1), 0)
}

/// Points per second below which a release is treated as coming to rest rather
/// than as a flick. `SnappingLayout` uses 0.3 on UIKit's normalised velocity;
/// this is the same idea in points.
let filmFlickVelocity: CGFloat = 300

/// A frame's size from its cover's own ratio: landscape fills the width up to
/// the budget, portrait fills the shared height. Only the ratio and the two
/// clamps decide, so two covers of the same shape always render the same size
/// and nothing is ever cropped to match a neighbour.
func filmFrameSize(ratio: CGFloat, height: CGFloat, maxWidth: CGFloat) -> CGSize {
    let ratio = max(ratio, 0.4)
    if ratio >= 1 {
        let width = min(height * ratio, maxWidth)
        return CGSize(width: width, height: width / ratio)
    }
    return CGSize(width: height * ratio, height: height)
}

/// Half of whatever a frame does not cover, so the first and last frame can put
/// their own centre on the middle instead of being stopped by the content edge.
/// The reel hands this to the collection view as its section inset; the ends
/// then line up with the scroll view's own limits, no padding views needed.
func filmEdgeInset(viewport: CGFloat, width: CGFloat) -> CGFloat {
    max((viewport - width) / 2, 0)
}

/// What the strip needs from a moment, whichever side of the backup line it
/// lives on.
///
/// The featured page shows local moments and cloud moments in the same film, so
/// the strip cannot take `MomentSummary` directly: the newest moment of a fresh
/// album has no server row at all. Both sides project onto this.
struct StripMoment: Identifiable {
    let id: String
    let title: String
    let eventDate: String
    let photoCount: Int
    let cover: AssetSource?
    let coverWidth: Int?
    let coverHeight: Int?
    /// True when nothing of this moment is in the cloud yet, so the page can say
    /// so instead of letting it look like a backup that failed.
    let isLocalOnly: Bool
}

/// Filmstrip of a single album's moments: one frame dead-centre at reduced
/// size, neighbours shrinking and fading away, snapping frame by frame.
///
/// The focused frame is capped at ~70% of the strip's width and centred with
/// symmetric side margins, so the previous and next cards always keep a real
/// slice of space on either side — a card is never cropped.
struct MomentStrip: View {
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    let moments: [StripMoment]
    /// The card the page is "on" — reported back so the heading can track it.
    @Binding var focusedId: String?
    /// When set, a dashed insertion slot opens right after this moment and the
    /// strip locks — the page owns the choreography (see `InsertMotion`).
    var insertAfterId: String?
    /// Decoration reveal, one beat behind the flight.
    var insertContentShown = false
    /// The add tile is the flight's landing pad: hidden (with its 48pt slot
    /// kept) until the strip has parked, so the flight has a fixed target.
    var insertTileShown = true
    /// The whole slot is the tap target; the tile inside is decoration.
    var onInsertTap: (() -> Void)?
    /// Where the slot's tile sits on screen, reported while it is still a
    /// placeholder: the page flies the add button to exactly this box, which a
    /// hosted cell cannot be the destination of by itself.
    var onSlotTileFrame: ((CGRect) -> Void)?
    /// Cards are a scrub surface only; opening one is the page's job (the
    /// 「查看」 button), so a stray tap while scrolling cannot leave the page.
    var onReachEnd: (() -> Void)?

    private var isCompact: Bool { verticalSizeClass == .compact }

    private var height: CGFloat {
        // Landscape phones get a compact film so the heading and actions still
        // fit; portrait keeps the tuned metrics. The long side is used instead
        // of `bounds.height` so the value cannot flip mid-rotation.
        if isCompact { return 210 }
        let screen = UIScreen.main.bounds.size
        // A floor, not just a share of the long side: the stage is centred in
        // the page, so a taller film is what lifts the album heading and drops
        // the action pair into the empty space they were leaving behind.
        return min(max(max(screen.width, screen.height) * 0.38, 330), 380)
    }

    /// Fixed black gap between neighbouring frames in the landscape film.
    static let gap: CGFloat = 4

    /// Depth falloff, ported from the web film (`strip-metrics.ts`): distance
    /// decays exponentially, so the third and fourth frames keep receding
    /// instead of every neighbour parking at the same size after one step.
    /// `reach` is the same ~37%-per-reach curve, in points this time.
    static let reach: CGFloat = 700
    static let minScale: CGFloat = 0.58
    static let minOpacity: CGFloat = 0.42

    /// Scale and opacity of a frame `distance` points from the viewport centre.
    static func falloff(distance: CGFloat) -> (scale: CGFloat, opacity: CGFloat) {
        let near = exp(-distance / reach)
        return (
            minScale + (1 - minScale) * near,
            minOpacity + (1 - minOpacity) * near
        )
    }

    /// The spotlight's black scrim, read off the same distance.
    ///
    /// Opacity alone cannot do this job: it fades a frame into the void instead
    /// of darkening it, so a neighbour keeps its colours and reads as bright as
    /// the focused frame. A scrim sits on top of the picture, so the focused
    /// frame is the only thing at full light and everything else recedes.
    /// A shorter reach than the size falloff makes the drop-off immediate — the
    /// frame right beside the focus is already clearly behind the light.
    static let scrimMax: CGFloat = 0.72
    static let scrimReach: CGFloat = 200

    static func scrim(distance: CGFloat) -> CGFloat {
        guard distance > 0 else { return 0 }
        return scrimMax * (1 - exp(-distance / scrimReach))
    }

    /// One cell of the film: a moment's frame, or the insertion slot that opens
    /// after the focused one. The reel takes frames in scroll order, so the slot
    /// is simply the next item — no `if` inside the layout.
    private enum FilmFrame: Identifiable {
        case moment(StripMoment)
        case slot

        var id: String {
            switch self {
            case .moment(let moment): return moment.id
            case .slot: return InsertMotion.slotId
            }
        }
    }

    private var frames: [FilmFrame] {
        var frames: [FilmFrame] = []
        for moment in moments {
            frames.append(.moment(moment))
            if moment.id == insertAfterId { frames.append(.slot) }
        }
        return frames
    }

    /// Cover ratio per frame, parallel to `frames`. The slot is as tall as the
    /// film and 72% as wide, which is its ratio.
    private var ratios: [CGFloat] {
        frames.map { frame in
            switch frame {
            case .moment(let moment): return coverRatio(moment)
            case .slot: return 0.72
            }
        }
    }

    var body: some View {
        FilmReel(
            items: frames,
            ratios: ratios,
            widthFraction: isCompact ? 1 : 0.7,
            height: height,
            gap: Self.gap,
            focus: $focusedId,
            isScrollEnabled: insertAfterId == nil
        ) { frame in
            switch frame {
            case .moment(let moment):
                plate(moment)
                    .onAppear {
                        if moment.id == moments.last?.id { onReachEnd?() }
                    }
            case .slot:
                insertionSlot
            }
        }
        .frame(height: height)
    }

    /// The cover alone. Size and depth belong to the reel: it sizes each cell from
    /// this cover's ratio and paints the distance falloff, so a frame never
    /// carries a second opinion about how wide it is.
    private func plate(_ moment: StripMoment) -> some View {
        Color.clear
            .overlay { RemoteImage(source: moment.cover) }
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private func coverRatio(_ moment: StripMoment) -> CGFloat {
        guard let width = moment.coverWidth,
              let coverHeight = moment.coverHeight,
              width > 0, coverHeight > 0 else { return 1 }
        return max(CGFloat(width) / CGFloat(coverHeight), 0.4)
    }

    /// The dashed drop zone. Left column: an example image plate above the add
    /// tile (the flight's landing pad); right: the hint, two characters a line.
    /// Decoration fades in one beat late; the tile never fades — it is the
    /// matched-geometry destination and must exist for the whole flight.
    private var insertionSlot: some View {
        Button {
            onInsertTap?()
        } label: {
            ZStack {
                // strokeBorder keeps the dash inside the slot's bounds — a
                // centred stroke loses its outer half to the scroll view's clip.
                RoundedRectangle(cornerRadius: 24, style: .continuous)
                    .strokeBorder(
                        Theme.muted.opacity(0.55),
                        style: StrokeStyle(lineWidth: 1.2, lineCap: .round, dash: [3, 5])
                    )
                    .opacity(insertContentShown ? 1 : 0)

                HStack(spacing: 22) {
                    // Example plate up top, add tile down below — they bracket
                    // the three text lines instead of huddling in its middle,
                    // and the pair stays as tall as the text block, not the box.
                    VStack(spacing: 16) {
                        Image(systemName: "photo")
                            .font(.system(size: 22))
                            .foregroundStyle(Theme.muted)
                            .frame(width: 56, height: 56)
                            .background(
                                Theme.raised,
                                in: RoundedRectangle(cornerRadius: 16, style: .continuous)
                            )
                            .opacity(insertContentShown ? 1 : 0)

                        insertTile
                    }

                    VStack(alignment: .leading, spacing: 2) {
                        Text("在此")
                        Text("添加")
                        Text("瞬间")
                    }
                    .font(.display(.body))
                    .foregroundStyle(Theme.muted)
                    .opacity(insertContentShown ? 1 : 0)
                }
            }
            // The reel's cell already is the slot's box; filling it keeps the
            // dashed border on the cell's edge instead of a box inside a box.
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("添加瞬间")
    }

    @ViewBuilder
    private var insertTile: some View {
        if !insertTileShown {
            // Holds the tile's box while the page is still flying the add button
            // toward it, and tells the page where that box ended up.
            Color.clear
                .frame(width: InsertTilePlate.side, height: InsertTilePlate.side)
                .background {
                    GeometryReader { proxy in
                        Color.clear
                            .onChange(of: proxy.frame(in: .global), initial: true) { _, rect in
                                onSlotTileFrame?(rect)
                            }
                    }
                }
        } else {
            InsertTilePlate()
        }
    }
}

/// The add tile: the strip's slot and the page's flight both draw this, so the
/// hand-off lands on a pixel-identical square.
struct InsertTilePlate: View {
    static let side: CGFloat = 48

    var body: some View {
        Image(systemName: "plus")
            .font(.system(size: 18, weight: .regular))
            .foregroundStyle(Theme.ink)
            .frame(width: Self.side, height: Self.side)
            .background(
                Theme.raised,
                in: RoundedRectangle(cornerRadius: 12, style: .continuous)
            )
    }
}