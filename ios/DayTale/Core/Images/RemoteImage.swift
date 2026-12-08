import SwiftUI

/// Async image backed by `AssetImageProvider`. Re-renders when the asset
/// identity changes — not when a signature is rotated — and never flashes a
/// placeholder for a cache hit.
struct RemoteImage: View {
    let source: AssetSource?
    var contentMode: ContentMode = .fill
    var kind: AssetImageKind = .thumbnail
    /// What shows through wherever the image does not cover its frame. Cards
    /// want the raised grey so an unloaded tile still reads as a plate; a
    /// full-screen viewer wants black, so a fitted photo letterboxes into the
    /// void instead of into a grey band.
    var backdrop: Color = Theme.raised

    @State private var image: UIImage?
    @State private var failed = false

    init(
        source: AssetSource?,
        contentMode: ContentMode = .fill,
        kind: AssetImageKind = .thumbnail,
        backdrop: Color = Theme.raised
    ) {
        self.source = source
        self.contentMode = contentMode
        self.kind = kind
        self.backdrop = backdrop
    }

    /// Transitional URL entry point for screens that still hold a signed URL.
    /// Phase C moves the remaining call sites onto `source:` and this goes away.
    init(
        url: URL?,
        contentMode: ContentMode = .fill,
        assetId: String? = nil,
        variant: ImageVariant = .thumbnail,
        backdrop: Color = Theme.raised
    ) {
        if let assetId {
            self.source = .remote(assetId: assetId, url: url)
        } else {
            self.source = AssetSource.remoteURL(url)
        }
        self.contentMode = contentMode
        self.kind = variant == .thumbnail ? .thumbnail : .original
        self.backdrop = backdrop
    }

    var body: some View {
        GeometryReader { proxy in
            ZStack {
                backdrop
                if let image {
                    Image(uiImage: image)
                        .resizable()
                        .aspectRatio(contentMode: contentMode)
                        .frame(width: proxy.size.width, height: proxy.size.height)
                        .clipped()
                } else if failed {
                    Image(systemName: "photo")
                        .font(.system(size: 18, weight: .light))
                        .foregroundStyle(Theme.muted)
                } else {
                    ProgressView()
                        .tint(Theme.muted)
                }
            }
            .frame(width: proxy.size.width, height: proxy.size.height)
        }
        .task(id: source?.identity) { await load() }
    }

    private func load() async {
        guard let source else {
            image = nil
            failed = true
            return
        }
        image = nil
        failed = false
        let loaded = await AssetImageProvider.shared.image(for: source, kind: kind)
        image = loaded
        failed = loaded == nil
    }
}
