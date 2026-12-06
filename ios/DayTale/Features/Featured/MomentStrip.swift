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

    /// The strip sliding the slot into view. Plain and quick, and deliberately
    /// run *before* the flight: a tile still travelling would drag the flight
    /// path sideways, so the target has to be parked first.
    static var position: Animation {
        reducesMotion ? .linear(duration: 0) : .easeOut(duration: 0.26)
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

/// Filmstrip of a single album's moments: one frame near the centre at full
/// size, neighbours shrinking and fading away, snapping frame by frame.
///
/// Same metrics as the photo strip inside a moment (`MomentView.strip`), so the
/// featured page and the detail screen read as the same gesture — a card is
/// never cropped, and the next one always peeks in.
struct MomentStrip: View {
    let moments: [MomentSummary]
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

    private var height: CGFloat {
        min(max(UIScreen.main.bounds.height * 0.36, 200), 340)
    }

    var body: some View {
        GeometryReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(spacing: 12) {
                    ForEach(moments) { moment in
                        frame(moment, maxWidth: proxy.size.width - 56)
                        .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                            content
                                .scaleEffect(phase.isIdentity ? 1 : 0.88)
                                .opacity(phase.isIdentity ? 1 : 0.55)
                        }
                        .onAppear {
                            if moment.id == moments.last?.id { onReachEnd?() }
                        }

                        // The slot rides the same layout animation as the
                        // cards: inserting it slides the right neighbours away.
                        if moment.id == insertAfterId {
                            insertionSlot.id(InsertMotion.slotId)
                        }
                    }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.viewAligned)
            .scrollPosition(id: $focusedId, anchor: .center)
            .scrollDisabled(insertAfterId != nil)
            .contentMargins(.horizontal, 20, for: .scrollContent)
        }
        .frame(height: height)
    }

    private func frame(_ moment: MomentSummary, maxWidth: CGFloat) -> some View {
        let size = frameSize(for: moment, maxWidth: maxWidth)
        return Color.clear
            .frame(width: size.width, height: size.height)
            .overlay {
                RemoteImage(url: moment.displayCoverUrl)
            }
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    /// Frames keep their cover's own ratio at the shared height: landscape fills
    /// the width, portrait fills the height, and either way the next frame stays
    /// partly visible.
    private func frameSize(for moment: MomentSummary, maxWidth: CGFloat) -> CGSize {
        let ratio = coverRatio(moment)
        if ratio >= 1 {
            let width = min(height * ratio, maxWidth)
            return CGSize(width: width, height: width / ratio)
        }
        return CGSize(width: height * ratio, height: height)
    }

    private func coverRatio(_ moment: MomentSummary) -> CGFloat {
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