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

/// Film snap: park the nearest frame's centre on the viewport's centre.
/// `.viewAligned` can only align a target's leading edge to the margin, so a
/// frame narrower than the margin-to-margin slot lands left of the middle by
/// half the difference — the frame's own width, not the slot, is what has to
/// sit centred. With true-width frames the centres are known analytically.
struct CenteredFilmSnap: ScrollTargetBehavior {
    let centers: [CGFloat]
    /// Each frame's own width, parallel to `centers`, so the target rect is the
    /// frame itself and a centre anchor lands dead on it.
    let widths: [CGFloat]
    let viewport: CGFloat
    /// Live scroll position, so a flick can be judged from where the finger
    /// actually let go. A class, not state: read at the end of a gesture, never
    /// re-rendered.
    let book: FilmScrollBook?

    func updateTarget(_ target: inout ScrollTarget, context: ScrollTargetBehaviorContext) {
        let container = context.containerSize.width
        var originX = target.rect.minX

        if #unavailable(iOS 18.4) {
            // Newer systems are told the scroll is limited (`properties`), so
            // they never coast far in the first place. Older ones rubber-band
            // first and let the delegate sort it out afterwards; clamping the
            // proposal to one screen keeps that bounce from showing.
            let original = context.originalTarget.rect.minX
            if container < abs(original - originX) {
                originX = min(max(original - container, originX), original + container)
            }
        }

        let aim = originX + container / 2
        let released = book.map { $0.offset + container / 2 }
        guard let landed = filmSnapIndex(
            centers: centers,
            aim: aim,
            releasedAt: released,
            velocity: context.velocity.dx
        ) else { return }

        let width = widths.indices.contains(landed) ? widths[landed] : 0
        target.rect = CGRect(x: centers[landed] - width / 2, y: 0, width: width, height: 0)
        target.anchor = .center
    }

    /// The knob SwiftUI's default behaviour does not set: a limited scroll lets
    /// the system decelerate *into* the target instead of projecting a landing
    /// far past the finger and leaving the behaviour to drag it back.
    @available(iOS 18.4, *)
    func properties(context: PropertiesContext) -> Properties {
        var properties = Properties()
        properties.limitsScrolls = true
        return properties
    }
}

/// Where a scroll view is right now. Written on every geometry change and read
/// by the snap behaviour, so it never costs a render.
final class FilmScrollBook {
    var offset: CGFloat = 0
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

/// Side pads that let the first and last frames reach the viewport's centre.
/// Half of whatever the frame does not cover, so the very first flick already
/// has a centre to land on instead of being stopped by the content edge.
func filmPads(viewport: CGFloat, widths: [CGFloat], gap: CGFloat) -> (lead: CGFloat, trail: CGFloat) {
    let first = widths.first ?? 0
    let last = widths.last ?? 0
    return (
        max((viewport - first) / 2, gap) - gap,
        max((viewport - last) / 2, gap) - gap
    )
}

/// Re-asserts the film's single rule at rest: the focused frame's own centre
/// sits on the viewport's centre.
///
/// A park computed once is not enough, because a frame's width is only known
/// after its cover's ratio arrives: a frame that was 275 wide while the ratio
/// was still unknown shrinks to 192 a moment later, and the offset parked for
/// the wider frame leaves the smaller one off centre by half the difference —
/// for good, since nothing scrolls again. So the rule is checked where it can
/// actually drift: whenever the content's width changes, and every time the
/// film comes to rest. Both are cheap — `scrollTo` without animation is a no-op
/// when the frame is already centred — and neither fires mid-gesture.
struct FilmRestCentre: ViewModifier {
    let proxy: ScrollViewProxy
    /// Resolved late: the focused id lives in the page, not in the modifier.
    let target: () -> String?
    /// Off while the page owns the position (insertion slot opening/closing).
    let isEnabled: Bool

    @State private var isScrolling = false
    @State private var isSettling = false

    func body(content: Content) -> some View {
        content
            .onScrollPhaseChange { _, phase in
                isScrolling = phase != .idle
            }
            // Only when the frames' widths change — the covers' ratios landing.
            // Correcting on every rest instead reads as a second, unasked-for
            // nudge right after the snap has already landed.
            .onScrollGeometryChange(for: CGFloat.self) { $0.contentSize.width } action: { old, new in
                guard old != new else { return }
                centre(after: 60)
            }
    }

    private func centre(after delay: Int) {
        guard isEnabled, !isScrolling, !isSettling, let id = target() else { return }
        isSettling = true
        Task { @MainActor in
            if delay > 0 { try? await Task.sleep(for: .milliseconds(delay)) }
            proxy.scrollTo(id, anchor: .center)
            // One settle is enough; the window only stops a burst of geometry
            // changes from queueing the same correction several times.
            try? await Task.sleep(for: .milliseconds(120))
            isSettling = false
        }
    }
}

/// Centre x of every frame in scroll content coordinates, given the leading
/// pad's end and the fixed gap between frames.
func filmCenters(widths: [CGFloat], lead: CGFloat, gap: CGFloat) -> [CGFloat] {
    var x = lead
    var centers: [CGFloat] = []
    for width in widths {
        centers.append(x + width / 2)
        x += width + gap
    }
    return centers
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
    /// Live scroll position for the snap behaviour; see `FilmScrollBook`.
    @State private var book = FilmScrollBook()
    /// Whether the film is under a finger (or settling) right now. The page can
    /// ask for a frame at any time, but while this is true the finger owns the
    /// position: a programmatic scroll here would fight it.
    @State private var isFilmScrolling = false

    let moments: [StripMoment]
    /// The card the page is "on" — reported back so the heading can track it.
    @Binding var focusedId: String?
    /// When set, a dashed insertion slot opens right after this moment and the
    /// strip locks — the page owns the choreography (see `InsertMotion`).
    var insertAfterId: String?
    /// Shared namespace for the add button's flight into the slot's tile.
    var insertNamespace: Namespace.ID?
    /// Decoration reveal, one beat behind the flight.
    var insertContentShown = false
    /// The add tile is the flight's landing pad: hidden (with its 48pt slot
    /// kept) until the strip has parked, so the flight has a fixed target.
    var insertTileShown = true
    /// The whole slot is the tap target; the tile inside is decoration.
    var onInsertTap: (() -> Void)?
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

    private func focusScale(_ id: String) -> CGFloat {
        guard isCompact else { return 1 }
        return (focusedId ?? moments.first?.id) == id ? 1 : 0.88
    }

    private func focusOpacity(_ id: String) -> CGFloat {
        guard isCompact else { return 1 }
        return (focusedId ?? moments.first?.id) == id ? 1 : 0.55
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

    /// The width a frame may use: the whole viewport in landscape, 70% of it in
    /// portrait so the neighbours keep a slice each. Layout and the analytic
    /// centres have to share this budget, or the snap would aim at widths
    /// nothing was ever drawn at.
    private func frameBudget(_ viewport: CGFloat) -> CGFloat {
        isCompact ? viewport : (viewport * 0.7).rounded()
    }

    /// True frame widths in scroll order, insertion slot included: the snap
    /// behaviour centres frames from these, so layout and snap cannot drift.
    private func filmWidths(_ viewport: CGFloat) -> [CGFloat] {
        let budget = frameBudget(viewport)
        var widths: [CGFloat] = []
        for moment in moments {
            widths.append(frameSize(for: moment, maxWidth: budget).width)
            if moment.id == insertAfterId { widths.append((height * 0.72).rounded()) }
        }
        return widths
    }

    var body: some View {
        GeometryReader { proxy in
            let viewport = proxy.size.width
            let widths = filmWidths(viewport)
            let pads = filmPads(viewport: viewport, widths: widths, gap: Self.gap)
            let centers = filmCenters(widths: widths, lead: pads.lead + Self.gap, gap: Self.gap)
            let ids = filmIds()
            // Frames are laid out from cover ratios that only settle once the
            // moments arrive, so a park computed from an earlier set of widths
            // leaves the focused frame off centre for good. The signature moves
            // whenever the geometry does, and each move re-parks on the frame's
            // own centre.
            let signature = "\(Int(viewport))|" + widths.map { "\(Int($0))" }.joined(separator: "/")
            ScrollViewReader { reader in
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(spacing: Self.gap) {
                    Color.clear.frame(width: pads.lead, height: height)
                    ForEach(moments) { moment in
                        frame(moment, maxWidth: frameBudget(viewport))
                            .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                                // `phase.value` runs -1 (leading edge) … 0
                                // (centred) … 1 (trailing edge), so half a
                                // viewport turns it into the distance the web
                                // curve is written in.
                                let size = frameSize(for: moment, maxWidth: frameBudget(viewport))
                                let fall = Self.falloff(distance: abs(phase.value) * viewport / 2)
                                // Painted shrink would open air on both sides
                                // and the gap beside the focus would grow with
                                // every frame; pulling by half of the shrink
                                // keeps the inner gutters at `gap`, as on web.
                                let pull = (1 - fall.scale) * size.width / 2
                                return content
                                    .scaleEffect(fall.scale)
                                    .offset(x: phase.value < 0 ? pull : -pull)
                                    .opacity(fall.opacity)
                            }
                            // A wide landscape viewport lets several frames sit
                            // fully visible, so the visibility-based transition
                            // would light them all. Focus follows the snapped id
                            // instead: exactly one frame at full size.
                            .scaleEffect(focusScale(moment.id))
                            .opacity(focusOpacity(moment.id))
                            .animation(.easeOut(duration: 0.2), value: focusedId)
                            .onAppear {
                                if moment.id == moments.last?.id { onReachEnd?() }
                            }

                        // The slot rides the same layout animation as the
                        // cards: inserting it slides the right neighbours away.
                        if moment.id == insertAfterId {
                            insertionSlot
                                .frame(width: isCompact ? (height * 0.72).rounded() : nil)
                                .id(InsertMotion.slotId)
                        }
                    }
                    Color.clear.frame(width: pads.trail, height: height)
                }
                .scrollTargetLayout()
            }
            // No `scrollPosition` here on purpose: binding the page's id into the
            // scroll position turns every heading refresh into a programmatic
            // scroll, which fights the finger. The film reports the frame under
            // its centre instead, and only scrolls when the page asks it to.
            .onScrollGeometryChange(for: CGFloat.self) { $0.contentOffset.x } action: { _, x in
                book.offset = x
                reportFocus(offset: x, viewport: viewport, centers: centers, ids: ids)
            }
            .onScrollPhaseChange { _, phase in
                let scrolling = phase != .idle
                guard scrolling != isFilmScrolling else { return }
                isFilmScrolling = scrolling
            }
            .onChange(of: focusedId) { _, new in
                guard let new, !isFilmScrolling else { return }
                centreIfNeeded(new, viewport: viewport, centers: centers, ids: ids, reader: reader)
            }
            .scrollDisabled(insertAfterId != nil)
            .scrollTargetBehavior(
                CenteredFilmSnap(
                    centers: centers,
                    widths: widths,
                    viewport: viewport,
                    book: book
                )
            )
            // `scrollPosition` only re-parks when the focused id changes; this
            // catches the case where the id stayed but its frame moved.
            .task(id: signature) {
                guard !isFilmScrolling,
                      let target = focusedId ?? moments.first?.id else { return }
                await Task.yield()
                reader.scrollTo(target, anchor: .center)
            }
            .modifier(
                FilmRestCentre(
                    proxy: reader,
                    target: { focusedId ?? moments.first?.id },
                    isEnabled: insertAfterId == nil
                )
            )
            }
        }
        .frame(height: height)
    }

    /// Ids in scroll order, insertion slot included — parallel to the frame
    /// centres, so an id and its position can be looked up either way.
    private func filmIds() -> [String?] {
        var ids: [String?] = []
        for moment in moments {
            ids.append(moment.id)
            if moment.id == insertAfterId { ids.append(InsertMotion.slotId) }
        }
        return ids
    }

    /// The frame under the viewport's centre is the focused one. Same rule as
    /// the repositories' `midScreenItemIndex`: read the frames and the offset,
    /// not a scroll-position binding.
    private func reportFocus(offset: CGFloat, viewport: CGFloat, centers: [CGFloat], ids: [String?]) {
        guard viewport > 0, !centers.isEmpty else { return }
        let middle = offset + viewport / 2
        guard let index = centers.enumerated()
            .min(by: { abs($0.element - middle) < abs($1.element - middle) })?
            .offset,
            ids.indices.contains(index),
            let id = ids[index] else { return }
        guard focusedId != id else { return }
        focusedId = id
    }

    /// Scroll only when the page actually asks for a frame the film is not
    /// already showing dead-centre. This is the one place a programmatic scroll
    /// can come from, so it cannot chatter against a gesture.
    private func centreIfNeeded(
        _ id: String,
        viewport: CGFloat,
        centers: [CGFloat],
        ids: [String?],
        reader: ScrollViewProxy
    ) {
        guard let index = ids.firstIndex(where: { $0 == id }), centers.indices.contains(index) else {
            reader.scrollTo(id, anchor: .center)
            return
        }
        let desired = centers[index] - viewport / 2
        guard abs(book.offset - desired) > 0.5 else { return }
        reader.scrollTo(id, anchor: .center)
    }

    private func frame(_ moment: StripMoment, maxWidth: CGFloat) -> some View {
        let size = frameSize(for: moment, maxWidth: maxWidth)
        return Color.clear
            .frame(width: size.width, height: size.height)
            .overlay {
                RemoteImage(source: moment.cover)
            }
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    /// A frame keeps its cover's own ratio at the shared height; only the two
    /// clamps (the film's height and the frame budget) decide the rest.
    private func frameSize(for moment: StripMoment, maxWidth: CGFloat) -> CGSize {
        filmFrameSize(ratio: coverRatio(moment), height: height, maxWidth: maxWidth)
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
        let boxWidth = (height * 0.72).rounded()
        return Button {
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
            .frame(width: boxWidth, height: height)
            .contentShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("添加瞬间")
    }

    @ViewBuilder
    private var insertTile: some View {
        if !insertTileShown {
            // Keeps the slot's layout stable while the flight is still pending.
            Color.clear.frame(width: 48, height: 48)
        } else if let insertNamespace {
            tilePlate.matchedGeometryEffect(id: "featured-add", in: insertNamespace)
        } else {
            tilePlate
        }
    }

    private var tilePlate: some View {
        Image(systemName: "plus")
            .font(.system(size: 18, weight: .regular))
            .foregroundStyle(Theme.ink)
            .frame(width: 48, height: 48)
            .background(
                Theme.raised,
                in: RoundedRectangle(cornerRadius: 12, style: .continuous)
            )
    }
}