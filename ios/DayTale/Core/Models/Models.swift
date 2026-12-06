import Foundation

/// Mirrors `shared/types.ts`. Field names are decoded verbatim from the Worker
/// envelope, so these types are the iOS counterpart of the Zod contract — the
/// Technical-Spec §10 API contract remains the single source of truth.

struct AlbumSummary: Decodable, Identifiable, Hashable {
    let id: String
    let title: String
    let description: String?
    let coverAssetId: String?
    let coverUrl: String?
    let coverImages: [String]
    let momentCount: Int
    let photoCount: Int
    let createdAt: Int64
    let updatedAt: Int64
    let featured: Bool

    /// `coverUrl` is only signed when the album has an explicit cover asset.
    /// Otherwise the server returns the first photo of each earliest moment in
    /// `coverImages`, which is what the Web renders as the stacked cover.
    var displayCoverUrl: URL? {
        Self.url(coverUrl ?? coverImages.first)
    }

    static func url(_ raw: String?) -> URL? {
        guard let raw, !raw.isEmpty else { return nil }
        return URL(string: raw)
    }
}

struct MomentSummary: Decodable, Identifiable, Hashable {
    let id: String
    let albumId: String
    let title: String
    let description: String?
    /// `YYYY-MM-DD`, the timeline sort key.
    let eventDate: String
    let coverAssetId: String?
    let coverUrl: String?
    let coverImages: [String]
    let coverWidth: Int?
    let coverHeight: Int?
    let photoCount: Int
    let status: String
    let createdAt: Int64
    let updatedAt: Int64

    var displayCoverUrl: URL? {
        AlbumSummary.url(coverUrl ?? coverImages.first)
    }
}

struct PhotoAsset: Decodable, Identifiable, Hashable {
    let id: String
    let momentId: String
    let filename: String
    let mimeType: String
    let size: Int64
    let width: Int?
    let height: Int?
    let takenAt: Int64?
    let thumbnailUrl: String?
    let originalUrl: String?
}

struct LibraryTotals: Decodable, Hashable {
    let albums: Int
    let moments: Int
    let photos: Int
}

struct StorageStats: Decodable, Hashable {
    let photoCount: Int
    let bytesUsed: Int64
    let bytesLimit: Int64
    let pendingPhotoCount: Int
    let pendingBytes: Int64
    let trashItemCount: Int
    let trashPhotoCount: Int
    let trashBytes: Int64
}

/// `GET /api/settings/security` and the password endpoints share this shape.
struct PasswordState: Decodable, Hashable {
    let passwordSet: Bool
}

struct SettingsPayload: Decodable, Hashable {
    let featuredAlbumId: String?
    let photoLayout: String
    let storage: StorageStats
}

/// One deletion root in `/api/trash`: an album, a moment or a single photo.
struct TrashItem: Decodable, Identifiable, Hashable {
    let type: String
    let id: String
    let title: String
    let thumbnailUrl: String?
    /// Moments cascade-deleted inside an album root; always 0 for other types.
    let momentCount: Int
    let photoCount: Int
    let bytes: Int64
    let deletedAt: Int64
    let expiresAt: Int64

    var typeLabel: String {
        switch type {
        case "album": return "相册"
        case "moment": return "瞬间"
        default: return "照片"
        }
    }
}

// MARK: - Auth

struct AuthUser: Decodable, Identifiable, Hashable {
    let id: String
    let name: String?
    let email: String
    let image: String?
}

/// `/api/auth/get-session` serialises the session row as-is: dates are ISO-8601
/// strings, not epoch millis. Only "a session exists" is load-bearing here, so
/// every field stays optional and typed to the wire format.
struct SessionInfo: Decodable, Hashable {
    let id: String?
    let expiresAt: String?
}

struct SessionPayload: Decodable, Hashable {
    let session: SessionInfo?
    let user: AuthUser?
}

struct AuthResult {
    let token: String
    let user: AuthUser?
}

// MARK: - Envelope

struct PageMeta: Decodable {
    let count: Int?
    let nextCursor: String?
    let totals: LibraryTotals?
}

/// Success envelope: `{ data, meta? }` (Technical-Spec §9).
struct APIEnvelope<Value: Decodable>: Decodable {
    let data: Value
    let meta: PageMeta?
}
