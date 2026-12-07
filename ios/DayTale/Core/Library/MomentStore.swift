import Foundation
import SwiftData
import SwiftUI

/// Creates and edits moments that live on this phone.
///
/// Everything here is local and offline. No network call, no transcode, no
/// upload: the create path in Rev.2 must finish in the time it takes to write a
/// few rows (PRD §4.1). Backup is a separate, user-triggered concern.
@MainActor
@Observable
final class MomentStore {
    private let context: ModelContext

    /// Bumped on every local write so merged lists refetch.
    private(set) var revision = 0

    /// Lets a sibling module (the backup coordinator) signal that records it
    /// edited in place are now worth re-reading. Does not fire `onPersist`:
    /// the backup engine itself is the writer, and re-entering it is noise.
    func touch() {
        revision += 1
    }

    /// Fires after a user-level write (create, append, edit, remove, delete).
    /// The automatic backup engine listens here, which is why a moment created
    /// offline starts uploading the moment the app is next awake with a path.
    var onPersist: (() -> Void)?

    init(context: ModelContext) {
        self.context = context
    }

    // MARK: - Create

    /// Writes a moment and its photo references. Library picks cost one row each;
    /// a downgraded pick copies its bytes into Application Support first.
    @discardableResult
    func create(
        albumId: String,
        title: String,
        eventDate: Date,
        details: String?,
        assets: [PickedAsset]
    ) throws -> MomentRecord {
        let record = MomentRecord(
            albumId: albumId,
            title: title,
            eventDate: Self.dayString(eventDate),
            details: details
        )
        context.insert(record)

        for (index, asset) in assets.enumerated() {
            let ref = try makeRef(asset, momentLocalId: record.localId, sortIndex: index)
            context.insert(ref)
        }
        try context.save()
        bump()
        return record
    }

    @discardableResult
    func append(_ assets: [PickedAsset], to momentLocalId: String) throws -> Int {
        guard let record = moment(localId: momentLocalId) else { return 0 }
        let start = (try? refs(momentLocalId: momentLocalId).count) ?? 0
        for (offset, asset) in assets.enumerated() {
            let ref = try makeRef(asset, momentLocalId: momentLocalId, sortIndex: start + offset)
            context.insert(ref)
        }
        record.updatedAt = Date()
        try context.save()
        bump()
        return assets.count
    }

    /// Appending to a moment that came from the cloud: it needs a local twin
    /// first, otherwise the new photos would have nowhere to live. The twin keeps
    /// `remoteMomentId`, so the merged list shows one moment, not two.
    @discardableResult
    func append(_ assets: [PickedAsset], toLocalTwinOfMoment moment: MomentSummary) throws -> Int {
        let localId: String
        if let twin = self.moment(remoteId: moment.id) {
            localId = twin.localId
        } else {
            let record = MomentRecord(
                albumId: moment.albumId,
                title: moment.title,
                eventDate: moment.eventDate,
                details: moment.description
            )
            record.remoteMomentId = moment.id
            context.insert(record)
            localId = record.localId
        }
        return try append(assets, to: localId)
    }

    private func makeRef(
        _ asset: PickedAsset,
        momentLocalId: String,
        sortIndex: Int
    ) throws -> PhotoRef {
        if let identifier = asset.localIdentifier {
            return PhotoRef(
                momentLocalId: momentLocalId,
                sourceRaw: "photoKit",
                localIdentifier: identifier,
                pixelWidth: asset.pixelWidth,
                pixelHeight: asset.pixelHeight,
                capturedAt: asset.capturedAt,
                sortIndex: sortIndex
            )
        }

        // Downgraded import: this is the one path that owns the bytes.
        guard let data = asset.data else { throw MomentStoreError.emptyAsset }
        let fileName = try LibraryFiles.write(data, filename: asset.filename)
        return PhotoRef(
            momentLocalId: momentLocalId,
            sourceRaw: "sandbox",
            localFile: fileName,
            pixelWidth: asset.pixelWidth,
            pixelHeight: asset.pixelHeight,
            capturedAt: asset.capturedAt,
            sortIndex: sortIndex
        )
    }

    // MARK: - Read

    func moments(inAlbum albumId: String) -> [MomentRecord] {
        let descriptor = FetchDescriptor<MomentRecord>(
            predicate: #Predicate { $0.albumId == albumId },
            sortBy: [SortDescriptor(\.eventDate), SortDescriptor(\.createdAt), SortDescriptor(\.localId)]
        )
        return (try? context.fetch(descriptor)) ?? []
    }

    func allMoments() -> [MomentRecord] {
        let descriptor = FetchDescriptor<MomentRecord>(
            sortBy: [SortDescriptor(\.eventDate), SortDescriptor(\.createdAt)]
        )
        return (try? context.fetch(descriptor)) ?? []
    }

    /// Backup bookkeeping for the settings screen: how much of the library has
    /// left this phone, and how many photos are still only here.
    struct BackupSummary {
        var totalMoments = 0
        var backedUpMoments = 0
        var pendingPhotos = 0
    }

    func backupSummary() -> BackupSummary {
        var summary = BackupSummary()
        let moments = allMoments()
        summary.totalMoments = moments.count
        for record in moments {
            if record.isBackedUp { summary.backedUpMoments += 1 }
            summary.pendingPhotos += refs(momentLocalId: record.localId)
                .filter { $0.backupState != .done }
                .count
        }
        return summary
    }

    func moment(localId: String) -> MomentRecord? {
        var descriptor = FetchDescriptor<MomentRecord>(predicate: #Predicate { $0.localId == localId })
        descriptor.fetchLimit = 1
        return (try? context.fetch(descriptor))?.first
    }

    func moment(remoteId: String) -> MomentRecord? {
        var descriptor = FetchDescriptor<MomentRecord>(predicate: #Predicate { $0.remoteMomentId == remoteId })
        descriptor.fetchLimit = 1
        return (try? context.fetch(descriptor))?.first
    }

    func refs(momentLocalId: String) -> [PhotoRef] {
        let descriptor = FetchDescriptor<PhotoRef>(
            predicate: #Predicate { $0.momentLocalId == momentLocalId },
            sortBy: [SortDescriptor(\.sortIndex)]
        )
        return (try? context.fetch(descriptor)) ?? []
    }

    /// Cover slots for a local moment: up to three refs, front first, so the
    /// existing `CoverStack` can render it without knowing it is local.
    func coverSources(for record: MomentRecord) -> [AssetSource?] {
        refs(momentLocalId: record.localId)
            .prefix(3)
            .map { $0.source }
    }

    /// Photos whose system asset disappeared (deleted in Photos, or revoked
    /// through the limited picker). Kept as refs so the moment does not silently
    /// shrink, but the grid renders a placeholder (PRD §13.2-1).
    func missingRefs(momentLocalId: String) -> Set<String> {
        let library = PhotoLibrary.shared
        guard library.access.canRead else { return [] }
        var missing: Set<String> = []
        for ref in refs(momentLocalId: momentLocalId) {
            guard let identifier = ref.localIdentifier else { continue }
            if library.asset(for: identifier) == nil {
                missing.insert(ref.refId)
            }
        }
        return missing
    }

    // MARK: - Mutate

    func update(
        _ record: MomentRecord,
        title: String? = nil,
        eventDate: Date? = nil,
        details: String? = nil
    ) throws {
        if let title { record.title = title }
        if let eventDate { record.eventDate = Self.dayString(eventDate) }
        if let details { record.details = details }
        record.updatedAt = Date()
        try context.save()
        bump()
    }

    /// Removes one photo from the moment. The system asset is untouched — this is
    /// the only correct meaning of "delete" for a reference (PRD §4.3-3).
    func removeRef(_ ref: PhotoRef) throws {
        LibraryFiles.remove(ref.localFile)
        context.delete(ref)
        try context.save()
        bump()
    }

    /// Drops the whole local moment and its refs. Backed-up bytes are not deleted
    /// here; that is the backup coordinator's call.
    func delete(_ record: MomentRecord) throws {
        for ref in refs(momentLocalId: record.localId) {
            LibraryFiles.remove(ref.localFile)
            context.delete(ref)
        }
        context.delete(record)
        try context.save()
        bump()
    }

    /// Local moments whose cloud twin vanished (deleted on the web). Callers
    /// decide whether to remove or keep them; this only reports the drift.
    func driftedMonths(remoteIds: Set<String>) -> [MomentRecord] {
        guard !remoteIds.isEmpty else { return [] }
        let descriptor = FetchDescriptor<MomentRecord>(
            predicate: #Predicate { $0.remoteMomentId != nil }
        )
        let all = (try? context.fetch(descriptor)) ?? []
        return all.filter { record in
            guard let remote = record.remoteMomentId else { return false }
            return !remoteIds.contains(remote)
        }
    }

    /// One place that bumps the counter and tells anyone listening, so a new
    /// write path cannot silently skip the notification.
    private func bump() {
        revision += 1
        onPersist?()
    }

    // MARK: - Helpers

    /// The server stores `YYYY-MM-DD`; formatting once here keeps both lists
    /// sorting on the same string.
    static func dayString(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = .current
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }

    static func date(fromDayString raw: String) -> Date? {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = .current
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.date(from: raw)
    }
}

enum MomentStoreError: LocalizedError {
    case emptyAsset

    var errorDescription: String? {
        switch self {
        case .emptyAsset: return "这张照片没有可用的数据。"
        }
    }
}

/// The one directory the app owns photos in, used only when library access is
/// refused (PRD §3.4).
enum LibraryFiles {
    static var directory: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("DayTaleLibrary", isDirectory: true)
    }

    static func url(_ fileName: String) -> URL {
        directory.appendingPathComponent(fileName)
    }

    /// Keeps the original extension so the backup path can decide HEIC vs JPEG
    /// without sniffing bytes again.
    static func write(_ data: Data, filename: String) throws -> String {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let ext = (filename as NSString).pathExtension.isEmpty ? "jpg" : (filename as NSString).pathExtension
        let name = "\(UUID().uuidString).\(ext)"
        let target = url(name)
        try data.write(to: target, options: .atomic)
        // A copy in Application Support survives a restore, which is the point:
        // these bytes are the user's only copy (PRD §3.4-5).
        var resource = URLResourceValues()
        resource.isExcludedFromBackup = false
        var mutable = target
        try? mutable.setResourceValues(resource)
        return name
    }

    static func remove(_ fileName: String?) {
        guard let fileName else { return }
        try? FileManager.default.removeItem(at: url(fileName))
    }

    static func totalBytes() -> Int64 {
        guard let enumerator = FileManager.default.enumerator(
            at: directory,
            includingPropertiesForKeys: [.fileSizeKey]
        ) else { return 0 }
        var total: Int64 = 0
        for case let url as URL in enumerator {
            let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
            total += Int64(size)
        }
        return total
    }
}
