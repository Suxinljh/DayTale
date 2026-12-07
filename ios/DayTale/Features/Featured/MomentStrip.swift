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
    let viewport: CGFloat
    /// Live scroll position, so a flick's travel can be measured from where the
    /// finger actually let go. A class, not state: the snap reads it at the end
    /// of a gesture and nothing has to re-render at scroll rate.
    let book: FilmScrollBook?

    func updateTarget(_ target: inout ScrollTarget, context: ScrollTargetBehaviorContext) {
        // The proposed target's centre is where the flick would land; park the
        // nearest real frame centre on the viewport centre instead. A point
        // target plus a centre anchor says exactly that, and lets covers of any
        // width be centred — the offset is the point minus half a viewport.
        let released = book.map { $0.offset + viewport / 2 }
        guard let index = filmSnapIndex(
            centers: centers,
            aim: target.rect.midX,
            releasedAt: released,
            maxSkip: filmFlickSkip(velocity: context.velocity.dx)
        ) else { return }
        target.rect = CGRect(x: centers[index], y: 0, width: 0, height: 0)
        target.anchor = .center
    }
}

/// Where a scroll view is right now. Written on every geometry change and read
/// by the snap behaviour, so it never costs a render.
final class FilmScrollBook {
    var offset: CGFloat = 0
}

/// The frame a flick may land on: the one nearest the projected landing, but no
/// further than `maxSkip` frames from the frame under the finger when it lifted.
///
/// Without the cap the deceleration is projected far past the finger — a light
/// swipe can skip half the film — because the behaviour only changes where the
/// film stops, not how far it coasts. Capping makes a gentle flick move exactly
/// one frame and a hard one a few, the way a paged film should feel.
func filmSnapIndex(
    centers: [CGFloat],
    aim: CGFloat,
    releasedAt: CGFloat?,
    maxSkip: Int
) -> Int? {
    guard !centers.isEmpty else { return nil }
    let nearest = centers.enumerated().min { abs($0.element - aim) < abs($1.element - aim) }?.offset
    guard let nearest else { return nil }
    guard let releasedAt,
          let from = centers.enumerated().min(by: {
              abs($0.element - releasedAt) < abs($1.element - releasedAt)
          })?.offset else { return nearest }
    let skip = max(maxSkip, 1)
    return min(max(nearest, from - skip), from + skip)
}

/// How many frames one flick is allowed to carry, from its speed in points per
/// second: a nudge moves one frame, a firm flick a couple, a hard one a few.
func filmFlickSkip(velocity: CGFloat) -> Int {
    let speed = abs(velocity)
    if speed < 800 { return 1 }
    if speed < 2000 { return 2 }
    return 3
}

/// The two films' shared motion: both should stop like a filmstrip, not like a
/// page that keeps sliding.
enum FilmStripMotion {
    static func fastDeceleration() -> some View {
        FilmFastDeceleration().frame(width: 0, height: 0)
    }
}

/// Makes the enclosing scroll view stop like a filmstrip rather than a browser
/// page: walks up from a zero-size probe to the `UIScrollView` SwiftUI built and
/// sets its deceleration rate to `.fast` (the rate paging uses). Purely
/// cosmetic — it changes how far a flick coasts, not where it lands.
private struct FilmFastDeceleration: UIViewRepresentable {
    func makeUIView(context: Context) -> UIView {
        let probe = UIView(frame: .zero)
        probe.isUserInteractionEnabled = false
        probe.isHidden = true
        DispatchQueue.main.async {
            var node: UIView? = probe
            while let current = node {
                if let scroll = current as? UIScrollView {
                    scroll.decelerationRate = .fast
                    break
                }
                node = current.superview
            }
        }
        return probe
    }

    func updateUIView(_ uiView: UIView, context: Context) {}
}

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
    /// Kept up to date for the snap behaviour, which needs to know where the
    /// finger let go in order to cap a flick's travel.
    let book: FilmScrollBook?

    @State private var isScrolling = false
    @State private var isSettling = false

    func body(content: Content) -> some View {
        content
            .onScrollPhaseChange { _, phase in
                isScrolling = phase != .idle
                if phase == .idle { centre(after: 0) }
            }
            .onScrollGeometryChange(for: CGFloat.self) { $0.contentOffset.x } action: { _, new in
                book?.offset = new
            }
            // Fires when the frames' widths change, i.e. when the covers' ratios
            // land and the layout is rebuilt around them.
            .onScrollGeometryChange(for: CGFloat.self) { $0.contentSize.width } action: { old, new in
                guard old != new else { return }
                centre(after: 40)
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
        return min(max(max(screen.width, screen.height) * 0.3, 180), 300)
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
                // `decelerationRate` is the one scroll knob SwiftUI does not
                // expose, and it is the difference between a slippery fling and
                // a paged film: `.fast` stops within about a frame, so the snap
                // lands instead of coasting through half the album first.
                .background(FilmStripMotion.fastDeceleration())
            }
            // The web scroller dissolves the half-frames at its edges rather
            // than slicing them; a hard clip reads as missing containment.
            .mask(
                LinearGradient(
                    stops: [
                        .init(color: .clear, location: 0),
                        .init(color: .black, location: 0.055),
                        .init(color: .black, location: 0.945),
                        .init(color: .clear, location: 1)
                    ],
                    startPoint: .leading,
                    endPoint: .trailing
                )
            )
            .scrollPosition(id: $focusedId, anchor: .center)
            .scrollDisabled(insertAfterId != nil)
            .scrollTargetBehavior(
                CenteredFilmSnap(
                    centers: filmCenters(widths: widths, lead: pads.lead + Self.gap, gap: Self.gap),
                    viewport: viewport,
                    book: book
                )
            )
            // `scrollPosition` only re-parks when the focused id changes; this
            // catches the case where the id stayed but its frame moved.
            .task(id: signature) {
                guard let target = focusedId ?? moments.first?.id else { return }
                await Task.yield()
                reader.scrollTo(target, anchor: .center)
            }
            .modifier(
                FilmRestCentre(
                    proxy: reader,
                    target: { focusedId ?? moments.first?.id },
                    isEnabled: insertAfterId == nil,
                    book: book
                )
            )
            }
        }
        .frame(height: height)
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