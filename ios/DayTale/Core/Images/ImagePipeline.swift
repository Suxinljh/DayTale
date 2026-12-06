import SwiftUI
import UIKit

/// Budgets from PRD §8.3: thumbnails are cheap and kept, originals are the
/// first thing to give back when the disk gets tight. A value type so tests can
/// run the eviction with kilobyte budgets instead of real ones.
struct ImageCacheBudgets {
    var thumbnails: Int64 = 200 * 1024 * 1024
    var originals: Int64 = 300 * 1024 * 1024
    /// Soft ceiling for the two tiers together; eviction starts at the limit
    /// rather than waiting for the system to reclaim the cache directory.
    var total: Int64 = 500 * 1024 * 1024
    /// A single original this large is shown but never cached.
    var maxOriginal: Int = 25 * 1024 * 1024

    static let standard = ImageCacheBudgets()
}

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
    private var lastBudgetRun = Date.distantPast

    var budgets = ImageCacheBudgets.standard

    private init() {
        memory.countLimit = 400
        memory.totalCostLimit = 220 * 1024 * 1024
        let caches = fileManager.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        directory = caches.appendingPathComponent("DayTaleImages", isDirectory: true)
        try? fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    /// Test seam: same pipeline, a scratch directory and shrunken budgets.
    init(directory: URL, budgets: ImageCacheBudgets = .standard) {
        memory.countLimit = 400
        memory.totalCostLimit = 220 * 1024 * 1024
        self.directory = directory
        self.budgets = budgets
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
        // Read the ceiling before leaving the actor: the download decides against
        // a snapshot, never against mutable state from a background task.
        let maxCachedOriginal = budgets.maxOriginal
        let task = Task.detached(priority: .userInitiated) { () -> UIImage? in
            if let data = try? Data(contentsOf: fileURL), let image = UIImage(data: data) {
                Self.touch(fileURL)
                return image
            }
            guard
                let (data, response) = try? await URLSession.shared.data(from: url),
                let http = response as? HTTPURLResponse,
                (200..<300).contains(http.statusCode),
                let image = UIImage(data: data)
            else { return nil }
            // Originals above the ceiling are shown but never persisted (§8.3).
            if cacheKey.contains("_thumbnails_") || data.count <= maxCachedOriginal {
                try? data.write(to: fileURL, options: .atomic)
            }
            return image
        }
        inflight[cacheKey] = task
        let image = await task.value
        inflight[cacheKey] = nil
        if let image {
            memory.setObject(image, forKey: cacheKey as NSString, cost: cost(of: image))
        }
        enforceBudgets()
        return image
    }

    /// Raw bytes for export and EXIF reading. Reuses the viewer's cache file when
    /// it is there, but never writes one: 保存到相册 is not a cache trigger.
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
        forEachFile { name, size, _ in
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

    /// Evicts until both tiers fit their budget. Originals go first and are
    /// cleaned to their own budget before anything else is touched, so clearing
    /// the settings' "清除缓存" is never needed for the cache to stay bounded.
    func enforceBudgets(force: Bool = false) {
        let now = Date()
        guard force || now.timeIntervalSince(lastBudgetRun) >= 5 else { return }
        lastBudgetRun = now

        var entries: [CacheEntry] = []
        forEachFile { name, size, date in
            entries.append(
                CacheEntry(
                    name: name,
                    size: size,
                    date: date,
                    isThumbnail: name.contains("_thumbnails_")
                )
            )
        }

        var thumbnails = entries.filter(\.isThumbnail).sorted { $0.date < $1.date }
        var originals = entries.filter { !$0.isThumbnail }.sorted { $0.date < $1.date }
        var thumbnailBytes = thumbnails.reduce(0) { $0 + $1.size }
        var originalBytes = originals.reduce(0) { $0 + $1.size }

        func evict(_ entry: CacheEntry) {
            remove(named: entry.name)
        }

        while originalBytes > budgets.originals, let entry = originals.first {
            originals.removeFirst()
            originalBytes -= entry.size
            evict(entry)
        }

        while originalBytes + thumbnailBytes > budgets.total, let entry = originals.first {
            originals.removeFirst()
            originalBytes -= entry.size
            evict(entry)
        }

        while thumbnailBytes > budgets.thumbnails, let entry = thumbnails.first {
            thumbnails.removeFirst()
            thumbnailBytes -= entry.size
            evict(entry)
        }

        // Thumbnails are the last resort: only when they alone cannot fit.
        while originalBytes + thumbnailBytes > budgets.total, let entry = thumbnails.first {
            thumbnails.removeFirst()
            thumbnailBytes -= entry.size
            evict(entry)
        }
    }

    // MARK: - Internals

    private struct CacheEntry {
        let name: String
        let size: Int64
        let date: Date
        let isThumbnail: Bool
    }

    /// LRU uses the file's modification date, so a read counts as a touch.
    private nonisolated static func touch(_ url: URL) {
        try? FileManager.default.setAttributes(
            [.modificationDate: Date()],
            ofItemAtPath: url.path
        )
    }

    private func remove(named name: String) {
        let url = directory.appendingPathComponent(name)
        try? fileManager.removeItem(at: url)
        memory.removeObject(forKey: name as NSString)
    }

    private func forEachFile(_ body: (String, Int64, Date) -> Void) {
        guard let enumerator = fileManager.enumerator(
            at: directory,
            includingPropertiesForKeys: [.fileSizeKey, .contentModificationDateKey],
            options: [.skipsHiddenFiles]
        ) else { return }

        for case let url as URL in enumerator {
            let values = try? url.resourceValues(
                forKeys: [.fileSizeKey, .contentModificationDateKey]
            )
            let size = values?.fileSize ?? 0
            body(url.lastPathComponent, Int64(size), values?.contentModificationDate ?? .distantPast)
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
