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

struct SettingsPayload: Decodable, Hashable {
    let featuredAlbumId: String?
    let photoLayout: String
    let storage: StorageStats
}

// MARK: - Auth

struct AuthUser: Decodable, Identifiable, Hashable {
    let id: String
    let name: String?
    let email: String
    let image: String?
}

struct SessionInfo: Decodable, Hashable {
    let id: String
    let expiresAt: Int64?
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
