import SwiftUI
import UIKit

/// Disk split by variant, so 设置 can show the two budgets apart.
struct DiskUsage {
    var thumbnails: Int64 = 0
    var originals: Int64 = 0

    var total: Int64 { thumbnails + originals }
}

/// Two-level image cache: NSCache for decoded images, disk for persistence.
///
/// Cache identity follows the Web cache PRD (§5.4): `accountId + asset path +
/// variant`. The signed query (`exp`/`sig`) is never part of the key, so a
/// re-signed URL for the same asset hits the same entry. `reset()` runs on
/// sign-out so one account can never read another's cached photos.
@MainActor
final class ImagePipeline {
    static let shared = ImagePipeline()

    var accountId: String = "anonymous"

    private let memory = NSCache<NSString, UIImage>()
    private var inflight: [String: Task<UIImage?, Never>] = [:]
    private let directory: URL
    private let fileManager = FileManager.default

    private init() {
        memory.countLimit = 400
        memory.totalCostLimit = 220 * 1024 * 1024
        let caches = fileManager.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        directory = caches.appendingPathComponent("DayTaleImages", isDirectory: true)
        try? fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    func cachedImage(for url: URL) -> UIImage? {
        memory.object(forKey: key(for: url) as NSString)
    }

    func image(for url: URL) async -> UIImage? {
        let cacheKey = key(for: url)
        if let hit = memory.object(forKey: cacheKey as NSString) {
            return hit
        }
        if let existing = inflight[cacheKey] {
            return await existing.value
        }

        let fileURL = directory.appendingPathComponent(cacheKey)
        let task = Task.detached(priority: .userInitiated) { () -> UIImage? in
            if let data = try? Data(contentsOf: fileURL), let image = UIImage(data: data) {
                return image
            }
            guard
                let (data, response) = try? await URLSession.shared.data(from: url),
                let http = response as? HTTPURLResponse,
                (200..<300).contains(http.statusCode),
                let image = UIImage(data: data)
            else { return nil }
            try? data.write(to: fileURL, options: .atomic)
            return image
        }
        inflight[cacheKey] = task
        let image = await task.value
        inflight[cacheKey] = nil
        if let image {
            memory.setObject(image, forKey: cacheKey as NSString, cost: cost(of: image))
        }
        return image
    }

    /// Raw bytes for export and EXIF reading. Same cache file the viewer already
    /// wrote, so sharing a photo that is on screen costs no extra traffic.
    func data(for url: URL) async -> Data? {
        let fileURL = directory.appendingPathComponent(key(for: url))
        if let data = try? Data(contentsOf: fileURL) {
            return data
        }
        guard
            let (data, response) = try? await URLSession.shared.data(from: url),
            let http = response as? HTTPURLResponse,
            (200..<300).contains(http.statusCode)
        else { return nil }
        try? data.write(to: fileURL, options: .atomic)
        return data
    }

    func reset() {
        memory.removeAllObjects()
        inflight.values.forEach { $0.cancel() }
        inflight.removeAll()
        try? fileManager.removeItem(at: directory)
        try? fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    /// Settings shows the two budgets separately (§8.4): thumbnails are cheap and
    /// kept, originals are the ones worth clearing first.
    func diskUsage() -> DiskUsage {
        var usage = DiskUsage()
        forEachFile { name, size in
            if name.contains("_thumbnails_") {
                usage.thumbnails += size
            } else {
                usage.originals += size
            }
        }
        return usage
    }

    func diskSize() -> Int64 {
        diskUsage().total
    }

    /// A deleted photo must not come back from the cache (§8.5.2).
    func invalidateAsset(_ assetId: String) {
        invalidate { $0.contains(assetId) }
    }

    func invalidateMoment(_ momentId: String) {
        invalidate { $0.contains(momentId) }
    }

    func invalidateAlbum(_ albumId: String) {
        invalidate { $0.contains(albumId) }
    }

    // MARK: - Internals

    private func forEachFile(_ body: (String, Int64) -> Void) {
        guard let enumerator = fileManager.enumerator(
            at: directory,
            includingPropertiesForKeys: [.fileSizeKey],
            options: [.skipsHiddenFiles]
        ) else { return }

        for case let url as URL in enumerator {
            let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
            body(url.lastPathComponent, Int64(size))
        }
    }

    private func invalidate(_ matches: (String) -> Bool) {
        guard let enumerator = fileManager.enumerator(
            at: directory,
            includingPropertiesForKeys: nil,
            options: [.skipsHiddenFiles]
        ) else { return }

        for case let url as URL in enumerator where matches(url.lastPathComponent) {
            try? fileManager.removeItem(at: url)
            memory.removeObject(forKey: url.lastPathComponent as NSString)
        }
    }

    private func key(for url: URL) -> String {
        // `url.path` already contains the asset id and extension and excludes
        // the signature query, which is exactly the identity we want.
        let sanitized = url.path.replacingOccurrences(of: "/", with: "_")
        return "\(accountId)_\(sanitized)"
    }

    private func cost(of image: UIImage) -> Int {
        guard let cgImage = image.cgImage else { return 0 }
        return cgImage.bytesPerRow * cgImage.height
    }
}
