import SwiftUI
import UIKit

/// Single entry point for "give me the pixels of this asset".
///
/// Views never talk to PhotoKit or to `ImagePipeline` directly: the provider
/// decides which of the three sources answers (PRD §8.1). Phase A only wires the
/// remote path; the local branches land in Phase B/C and light up here without
/// touching a single view.
@MainActor
final class AssetImageProvider {
    static let shared = AssetImageProvider()

    /// Injection point for tests: replaces the remote fetch entirely.
    var imageOverride: ((AssetSource, AssetImageKind) async -> UIImage?)?

    private init() {}

    func image(for source: AssetSource, kind: AssetImageKind) async -> UIImage? {
        if let imageOverride {
            return await imageOverride(source, kind)
        }

        switch source {
        case .photoKit, .sandbox:
            // Local sources arrive with Phase B. Returning nil keeps the
            // placeholder visible instead of showing another asset's bytes.
            return nil

        case let .direct(url):
            if let hit = ImagePipeline.shared.cachedImage(for: url) { return hit }
            return await ImagePipeline.shared.image(for: url)

        case let .remote(assetId, url):
            // Cache first: a re-signed URL for bytes already on disk costs
            // nothing because the pipeline keys on the asset path, not the
            // signature.
            if let url, let hit = ImagePipeline.shared.cachedImage(for: url) { return hit }
            if let url, let image = await ImagePipeline.shared.image(for: url) {
                return image
            }
            // The URL we were handed may be missing or expired. One re-sign, then
            // give up rather than looping (PRD §8.1).
            if let fresh = await AccessURLStore.shared.refresh(assetId, variant: kind.variant),
               fresh != url,
               let image = await ImagePipeline.shared.image(for: fresh) {
                return image
            }
            return nil
        }
    }
}
