import Foundation
import SwiftData

/// A moment that exists on this phone, whether or not it was ever backed up.
///
/// Rev.2 made `MomentRecord` the truth for everything the user creates: the
/// server only learns about a moment when the user chooses to back it up
/// (PRD §4.2 / §5.1). `remoteMomentId` is the bridge, and nil is the normal case,
/// not a broken one.
@Model
final class MomentRecord {
    @Attribute(.unique) var localId: String = ""
    /// Set once a backup creates the cloud draft. Never cleared: an edited local
    /// moment keeps pointing at its cloud twin.
    var remoteMomentId: String?
    var albumId: String = ""
    var title: String = ""
    /// `YYYY-MM-DD`, matching the server's `eventDate` so the two lists sort on
    /// the same string.
    var eventDate: String = ""
    var details: String?
    /// Mirrors the server's tiebreaker so merged lists stay stable.
    var sortOrder: Int = 0
    var createdAt: Date = Date()
    var updatedAt: Date = Date()

    init(
        localId: String = UUID().uuidString,
        albumId: String,
        title: String,
        eventDate: String,
        details: String? = nil,
        createdAt: Date = Date()
    ) {
        self.localId = localId
        self.albumId = albumId
        self.title = title
        self.eventDate = eventDate
        self.details = details
        self.createdAt = createdAt
        self.updatedAt = createdAt
    }

    var isBackedUp: Bool { remoteMomentId != nil }
}

/// Where a backup is for one photo.
enum BackupState: String, Codable {
    case none
    case queued
    case uploading
    case completing
    case done
    case failed
}

/// One photo inside a moment. The bytes usually live outside the app entirely:
/// `localIdentifier` points at the system library and nothing was copied.
///
/// A separate `refId` instead of the asset identifier means the same photo can
/// appear in two moments without one edit touching the other (PRD §4.2-1).
@Model
final class PhotoRef {
    @Attribute(.unique) var refId: String = ""
    /// Manual foreign key. SwiftData relationships would drag a migration in for
    /// something a filter does fine at this size.
    var momentLocalId: String = ""
    var sourceRaw: String = "photoKit"
    var localIdentifier: String?
    /// File name under `Application Support/DayTaleLibrary/` for the downgraded
    /// import path, where we did copy the bytes (PRD §3.4).
    var localFile: String?
    var remoteAssetId: String?
    var backupStateRaw: String = BackupState.none.rawValue
    var pixelWidth: Int = 0
    var pixelHeight: Int = 0
    var capturedAt: Date?
    var sortIndex: Int = 0

    init(
        refId: String = UUID().uuidString,
        momentLocalId: String,
        sourceRaw: String,
        localIdentifier: String? = nil,
        localFile: String? = nil,
        pixelWidth: Int = 0,
        pixelHeight: Int = 0,
        capturedAt: Date? = nil,
        sortIndex: Int = 0
    ) {
        self.refId = refId
        self.momentLocalId = momentLocalId
        self.sourceRaw = sourceRaw
        self.localIdentifier = localIdentifier
        self.localFile = localFile
        self.pixelWidth = pixelWidth
        self.pixelHeight = pixelHeight
        self.capturedAt = capturedAt
        self.sortIndex = sortIndex
    }

    var backupState: BackupState {
        get { BackupState(rawValue: backupStateRaw) ?? .none }
        set { backupStateRaw = newValue.rawValue }
    }

    /// The source the UI should ask for these pixels. A backed-up photo can still
    /// prefer the local copy: it is faster and it is the original.
    var source: AssetSource? {
        if let localIdentifier {
            return .photoKit(localIdentifier: localIdentifier)
        }
        if let localFile {
            return .sandbox(fileName: localFile)
        }
        if let remoteAssetId {
            return .remote(assetId: remoteAssetId, url: nil)
        }
        return nil
    }
}

/// A photo the user just picked, before it becomes a `PhotoRef`.
///
/// Deliberately not "Data": a library pick carries only an identifier, because
/// copying bytes is exactly what Rev.2 removed from the create path. Only the
/// downgraded import path fills `data`.
struct PickedAsset: Identifiable, Hashable {
    let id: String
    let localIdentifier: String?
    let data: Data?
    let filename: String
    let pixelWidth: Int
    let pixelHeight: Int
    let capturedAt: Date?

    init(
        localIdentifier: String,
        filename: String,
        pixelWidth: Int,
        pixelHeight: Int,
        capturedAt: Date?
    ) {
        self.id = localIdentifier
        self.localIdentifier = localIdentifier
        self.data = nil
        self.filename = filename
        self.pixelWidth = pixelWidth
        self.pixelHeight = pixelHeight
        self.capturedAt = capturedAt
    }

    init(data: Data, filename: String, pixelWidth: Int, pixelHeight: Int, capturedAt: Date?) {
        self.id = UUID().uuidString
        self.localIdentifier = nil
        self.data = data
        self.filename = filename
        self.pixelWidth = pixelWidth
        self.pixelHeight = pixelHeight
        self.capturedAt = capturedAt
    }
}
