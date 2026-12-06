import Foundation

/// One file as declared to `upload-intents` (Technical-Spec §10, V2.0 PRD §5.1).
struct UploadFilePayload: Encodable {
    struct Thumbnail: Encodable {
        let mimeType: String
        let size: Int
        let width: Int
        let height: Int
    }

    let clientId: String
    let filename: String
    let mimeType: String
    let size: Int
    let width: Int
    let height: Int
    let thumbnail: Thumbnail?
}

struct UploadIntent: Decodable {
    let clientId: String
    let assetId: String
    let originalUploadUrl: String
    let thumbnailUploadUrl: String?
    let expiresAt: Int64
}

struct DraftMoment: Decodable {
    let momentId: String
    let status: String
}

/// Upload-side calls. Every endpoint already exists in V1.0; the client adds no
/// new contract (V2.0 PRD §5.1).
struct ImportService {
    let client: APIClient

    func createDraft(
        albumId: String,
        title: String,
        eventDate: String,
        description: String?
    ) async throws -> String {
        struct Body: Encodable {
            let title: String
            let eventDate: String
            let description: String?
        }
        let draft: DraftMoment = try await client.post(
            "/api/albums/\(albumId)/moments/drafts",
            body: Body(title: title, eventDate: eventDate, description: description)
        ).data
        return draft.momentId
    }

    func uploadIntents(momentId: String, files: [UploadFilePayload]) async throws -> [UploadIntent] {
        struct Body: Encodable { let files: [UploadFilePayload] }
        return try await client.post(
            "/api/moments/\(momentId)/assets/upload-intents",
            body: Body(files: files)
        ).data
    }

    func retry(assetId: String) async throws -> UploadIntent {
        try await client.post(
            "/api/assets/\(assetId)/retry-upload",
            body: EmptyBody()
        ).data
    }

    func complete(assetId: String) async throws {
        let _: PhotoAsset = try await client.post(
            "/api/assets/\(assetId)/complete",
            body: EmptyBody()
        ).data
    }

    func publish(momentId: String) async throws {
        struct Moment: Decodable { let id: String }
        let _: Moment = try await client.post(
            "/api/moments/\(momentId)/publish",
            body: EmptyBody()
        ).data
    }
}

struct EmptyBody: Encodable {}
