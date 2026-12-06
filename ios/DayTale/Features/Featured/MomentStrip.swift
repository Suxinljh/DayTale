import SwiftUI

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
    /// Opening the focused card; tapping is unambiguous on touch (a drag does
    /// not fire a tap), so no separate "view" button is needed.
    let onOpen: (MomentSummary) -> Void
    var onReachEnd: (() -> Void)?

    private var height: CGFloat {
        min(max(UIScreen.main.bounds.height * 0.36, 200), 340)
    }

    var body: some View {
        GeometryReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(spacing: 12) {
                    ForEach(moments) { moment in
                        Button {
                            onOpen(moment)
                        } label: {
                            frame(moment, maxWidth: proxy.size.width - 56)
                        }
                        .buttonStyle(.plain)
                        .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                            content
                                .scaleEffect(phase.isIdentity ? 1 : 0.88)
                                .opacity(phase.isIdentity ? 1 : 0.55)
                        }
                        .onAppear {
                            if moment.id == moments.last?.id { onReachEnd?() }
                        }
                    }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.viewAligned)
            .scrollPosition(id: $focusedId, anchor: .center)
            .contentMargins(.horizontal, 20, for: .scrollContent)
        }
        .frame(height: height)
    }

    /// Every frame is the same square: the Web's cover is a fanned stack, and a
    /// stack needs a square to sit in, so the cover's own ratio no longer sizes
    /// the card — it decides nothing the front photo keeps anyway.
    private func frame(_ moment: MomentSummary, maxWidth: CGFloat) -> some View {
        let side = min(height, maxWidth)
        return CoverStack(urls: moment.coverImages.map(AlbumSummary.url))
            .frame(width: side, height: side)
    }
}
