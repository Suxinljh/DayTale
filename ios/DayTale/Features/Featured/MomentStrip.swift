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

    /// Landscape snaps by uniform slots: `.viewAligned` parks a slot's leading
    /// edge at the content margin, so only equal-width slots can every land
    /// dead-centre. Each frame keeps its own ratio, centred inside its slot.
    /// The slot hugs a 3:2 cover plus a narrow peek, keeping the black gap
    /// between neighbouring photos tight.
    private var slotWidth: CGFloat { (height * 1.5 + 32).rounded() }

    private func sideMargin(_ viewport: CGFloat) -> CGFloat {
        isCompact
            ? max((viewport - slotWidth) / 2, 0)
            : (viewport * 0.15).rounded()
    }

    var body: some View {
        GeometryReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(spacing: 4) {
                    ForEach(moments) { moment in
                        // The focused frame keeps ~30% of the width for its
                        // neighbours, so both sides always peek in meaningfully.
                        frame(moment, maxWidth: isCompact ? slotWidth : (proxy.size.width * 0.7).rounded())
                            .frame(width: isCompact ? slotWidth : nil)
                            .scrollTransition(
                                isCompact ? .identity : .interactive,
                                axis: .horizontal
                            ) { content, phase in
                                content
                                    .scaleEffect(phase.isIdentity ? 1 : 0.88)
                                    .opacity(phase.isIdentity ? 1 : 0.55)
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
                                .frame(width: isCompact ? slotWidth : nil)
                                .id(InsertMotion.slotId)
                        }
                    }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.viewAligned)
            .scrollPosition(id: $focusedId, anchor: .center)
            .scrollDisabled(insertAfterId != nil)
            // Half of the leftover width on each side: even the first and last
            // frame can sit dead-centre with room for a neighbour on both sides.
            .contentMargins(.horizontal, sideMargin(proxy.size.width), for: .scrollContent)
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

    /// Frames keep their cover's own ratio at the shared height: landscape fills
    /// the width, portrait fills the height, and either way the next frame stays
    /// partly visible.
    private func frameSize(for moment: StripMoment, maxWidth: CGFloat) -> CGSize {
        let ratio = coverRatio(moment)
        if ratio >= 1 {
            let width = min(height * ratio, maxWidth)
            return CGSize(width: width, height: width / ratio)
        }
        return CGSize(width: height * ratio, height: height)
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