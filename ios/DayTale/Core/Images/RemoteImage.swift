import SwiftUI

/// Async image backed by `ImagePipeline`. Re-renders when the URL identity
/// changes, and never flashes a placeholder for a cache hit.
struct RemoteImage: View {
    let url: URL?
    var contentMode: ContentMode = .fill
    /// When known, a failed request is retried once with a freshly signed URL
    /// (V2.0 PRD §8.1) instead of leaving a permanent placeholder.
    var assetId: String?
    var variant: ImageVariant = .thumbnail

    @State private var image: UIImage?
    @State private var failed = false

    var body: some View {
        GeometryReader { proxy in
            ZStack {
                Theme.raised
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
        .task(id: url) { await load() }
    }

    private func load() async {
        guard let url else {
            image = nil
            failed = true
            return
        }
        image = nil
        failed = false

        var loaded = await fetch(url)
        if loaded == nil, let assetId,
           let fresh = await AccessURLStore.shared.refresh(assetId, variant: variant),
           fresh != url {
            loaded = await fetch(fresh)
        }
        image = loaded
        failed = loaded == nil
    }

    /// Cache hit first, so a re-signed URL for bytes already on disk costs
    /// nothing — the pipeline keys on the asset path, not the signature.
    private func fetch(_ url: URL) async -> UIImage? {
        if let hit = ImagePipeline.shared.cachedImage(for: url) {
            return hit
        }
        return await ImagePipeline.shared.image(for: url)
    }
}
