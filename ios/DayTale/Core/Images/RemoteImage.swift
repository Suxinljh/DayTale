import SwiftUI

/// Async image backed by `ImagePipeline`. Re-renders when the URL identity
/// changes, and never flashes a placeholder for a cache hit.
struct RemoteImage: View {
    let url: URL?
    var contentMode: ContentMode = .fill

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
        if let hit = ImagePipeline.shared.cachedImage(for: url) {
            image = hit
            failed = false
            return
        }
        image = nil
        failed = false
        let loaded = await ImagePipeline.shared.image(for: url)
        image = loaded
        failed = loaded == nil
    }
}
