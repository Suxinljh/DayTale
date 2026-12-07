import Foundation
import SwiftData

/// Per-photo upload state (V2.0 PRD §5.2.3). Losing the process at any point
/// leaves a record behind that `resumePending()` can pick up.
enum ImportState: String {
    case staged
    case uploading
    case completing
    case done
    case failed
}

/// Queue metadata. It lives in SwiftData so a kill -9 during an upload still
/// leaves an exact account of what was staged and which asset it belongs to.
@Model
final class ImportRecord {
    var clientId: String = ""
    var momentId: String = ""
    var assetId: String?
    /// Display name sent to the API (`photo-1.jpg`), never a path on disk.
    var filename: String = ""
    /// The staged copy's name under `imports/` (`<clientId>.jpg`). Optional so
    /// older queue rows keep opening; `originalURL` derives it when absent.
    var stagedFilename: String?
    var mimeType: String = ""
    var byteSize: Int = 0
    var width: Int = 0
    var height: Int = 0
    var thumbnailFilename: String?
    var thumbnailBytes: Int = 0
    var thumbnailWidth: Int = 0
    var thumbnailHeight: Int = 0
    var stateRaw: String = ImportState.staged.rawValue
    var failure: String?
    /// Set when the failure looked transient (5xx / transport), consumed once on
    /// the next launch. Optional so SwiftData can add it without a migration.
    var autoRetry: Bool?
    var progress: Double = 0
    var createdAt: Date = Date()
    /// Freshly signed URLs for this run. Never reused across launches (§5.2.4).
    var uploadURL: String?
    var thumbnailUploadURL: String?

    init(
        clientId: String,
        momentId: String,
        filename: String,
        stagedFilename: String,
        mimeType: String,
        byteSize: Int,
        width: Int,
        height: Int,
        thumbnailFilename: String?,
        thumbnailBytes: Int,
        thumbnailWidth: Int,
        thumbnailHeight: Int
    ) {
        self.clientId = clientId
        self.momentId = momentId
        self.filename = filename
        self.stagedFilename = stagedFilename
        self.mimeType = mimeType
        self.byteSize = byteSize
        self.width = width
        self.height = height
        self.thumbnailFilename = thumbnailFilename
        self.thumbnailBytes = thumbnailBytes
        self.thumbnailWidth = thumbnailWidth
        self.thumbnailHeight = thumbnailHeight
    }

    var state: ImportState {
        get { ImportState(rawValue: stateRaw) ?? .staged }
        set { stateRaw = newValue.rawValue }
    }

    /// `filename` is what the server records; the bytes on disk are named after
    /// the client id, so the two must never be confused.
    var originalURL: URL {
        ImportStaging.url(stagedFilename ?? "\(clientId).\((filename as NSString).pathExtension)")
    }
    var thumbnailURL: URL? { thumbnailFilename.map(ImportStaging.url) }
}

/// Staged bytes live in `Application Support`, never `Caches`: the system may
/// evict caches while the upload queue still needs the file (§5.2.1).
enum ImportStaging {
    static var directory: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("imports", isDirectory: true)
    }

    static func url(_ filename: String) -> URL {
        directory.appendingPathComponent(filename)
    }

    static func write(_ data: Data, filename: String) throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try data.write(to: url(filename), options: .atomic)
    }

    static func remove(_ filename: String?) {
        guard let filename else { return }
        try? FileManager.default.removeItem(at: url(filename))
    }

    static func removeFiles(for record: ImportRecord) {
        remove(record.stagedFilename ?? "\(record.clientId).\((record.filename as NSString).pathExtension)")
        remove(record.thumbnailFilename)
    }
}

/// Creates the SwiftData container once per process.
enum ImportStore {
    static func container() -> ModelContainer {
        // Rev.2 kept its local moments in the same store as the upload queue: one
        // file, one migration story, and the backup queue can reference both.
        let schema = Schema([ImportRecord.self, MomentRecord.self, PhotoRef.self])
        let configuration = ModelConfiguration(schema: schema, isStoredInMemoryOnly: false)
        do {
            return try ModelContainer(for: schema, configurations: [configuration])
        } catch {
            fatalError("导入队列无法初始化：\(error)")
        }
    }
}
