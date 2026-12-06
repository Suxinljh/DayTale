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
}
