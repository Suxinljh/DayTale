import Photos
import SwiftUI
import UIKit

/// Single entry point for "give me the pixels of this asset".
///
/// Views never talk to PhotoKit or to `ImagePipeline` directly: the provider
/// decides which of the three sources answers (PRD §8.1). Adding a source means
/// one new branch here, not a branch in every screen.
@MainActor
final class AssetImageProvider {
    static let shared = AssetImageProvider()

    /// Injection point for tests: replaces every fetch entirely.
    var imageOverride: ((AssetSource, AssetImageKind) async -> UIImage?)?

    /// `fast` format is fine for the grid: a degraded frame in under a frame's
    /// time beats a perfect one the user has already scrolled past.
    private let manager = PHCachingImageManager()

    private init() {}

    func image(for source: AssetSource, kind: AssetImageKind) async -> UIImage? {
        if let imageOverride {
            return await imageOverride(source, kind)
        }

        switch source {
        case let .photoKit(localIdentifier):
            guard let asset = PhotoLibrary.shared.asset(for: localIdentifier) else { return nil }
            return await request(asset, kind: kind, allowNetwork: kind != .thumbnail)

        case let .sandbox(fileName):
            return await Self.sandboxImage(fileName, kind: kind)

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

    /// Original bytes for sharing, saving and backup. Local sources read from the
    /// library, remote ones reuse the viewer's cached copy when present.
    func data(for source: AssetSource) async -> Data? {
        switch source {
        case let .photoKit(localIdentifier):
            guard let asset = PhotoLibrary.shared.asset(for: localIdentifier) else { return nil }
            return await Self.imageData(for: asset)
        case let .sandbox(fileName):
            return try? Data(contentsOf: Self.sandboxURL(fileName))
        case let .direct(url):
            return await ImagePipeline.shared.data(for: url)
        case let .remote(_, url):
            guard let url else { return nil }
            return await ImagePipeline.shared.data(for: url)
        }
    }

    // MARK: - PhotoKit

    private func request(
        _ asset: PHAsset,
        kind: AssetImageKind,
        allowNetwork: Bool
    ) async -> UIImage? {
        let options = PHImageRequestOptions()
        options.deliveryMode = .opportunistic
        options.resizeMode = kind == .thumbnail ? .fast : .exact
        // iCloud-optimised libraries only have a thumbnail on disk; the rest has
        // to come down before it can be shown (PRD §8.2).
        options.isNetworkAccessAllowed = allowNetwork

        let size = Self.targetSize(for: kind, asset: asset)
        return await withCheckedContinuation { continuation in
            var resumed = false
            manager.requestImage(
                for: asset,
                targetSize: size,
                contentMode: .aspectFill,
                options: options
            ) { image, info in
                // `.opportunistic` can answer twice: a degraded frame first, then
                // the final one. Take the final, and never resume twice.
                let isDegraded = (info?[PHImageResultIsDegradedKey] as? Bool) ?? false
                guard !resumed else { return }
                if isDegraded { return }
                resumed = true
                continuation.resume(returning: image)
                _ = info
            }
        }
    }

    private static func targetSize(for kind: AssetImageKind, asset: PHAsset) -> CGSize {
        // The viewer asks for `.original` only once the user is actually looking
        // at one photo, so paying full resolution there is affordable.
        if kind == .original { return PHImageManagerMaximumSize }
        let pixel: CGFloat = 400
        let ratio = CGFloat(asset.pixelWidth) / max(CGFloat(asset.pixelHeight), 1)
        if ratio >= 1 {
            return CGSize(width: pixel, height: pixel / ratio)
        }
        return CGSize(width: pixel * ratio, height: pixel)
    }

    private static func imageData(for asset: PHAsset) async -> Data? {
        let options = PHImageRequestOptions()
        options.isNetworkAccessAllowed = true
        options.version = .current
        options.deliveryMode = .highQualityFormat

        return await withCheckedContinuation { continuation in
            PHImageManager.default().requestImageDataAndOrientation(
                for: asset,
                options: options
            ) { data, _, _, _ in
                continuation.resume(returning: data)
            }
        }
    }

    // MARK: - Sandbox

    private static func sandboxURL(_ fileName: String) -> URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base
            .appendingPathComponent("DayTaleLibrary", isDirectory: true)
            .appendingPathComponent(fileName)
    }

    private static func sandboxImage(_ fileName: String, kind: AssetImageKind) async -> UIImage? {
        let url = sandboxURL(fileName)
        let maxPixel: CGFloat = kind == .thumbnail ? 400 : 2048
        return await Task.detached(priority: .userInitiated) {
            guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
            let options: [CFString: Any] = [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: maxPixel
            ]
            guard let cgImage = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
            else { return nil }
            return UIImage(cgImage: cgImage)
        }.value
    }
}
