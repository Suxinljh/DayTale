import Foundation
import Observation
import SwiftData
import UIKit
import UniformTypeIdentifiers
import os

/// Uploads a local moment to the cloud, on demand.
///
/// This is the other half of Rev.2: creating a moment is local and instant, and
/// backing it up is a separate, visible act (PRD §5.1). The transport below is
/// the same one the old import path used — intents, presigned PUT, complete,
/// publish — so the server sees nothing new.
@MainActor
@Observable
final class BackupCoordinator {
    enum Phase: Equatable {
        case idle
        case preparing
        case uploading(done: Int, total: Int)
        case publishing
    }

    private(set) var phase: Phase = .idle
    /// Which local moment is being backed up, so a row can show a spinner.
    private(set) var activeMomentId: String?
    private(set) var lastError: String?
    /// Called after every write to the shared context: `@Model` objects changed in
    /// place do not notify an `@Observable` store on their own.
    var onWrite: (() -> Void)?

    var isBusy: Bool { phase != .idle }

    private let client: APIClient
    private let context: ModelContext
    private let service: ImportService
    private let log = Logger(subsystem: "top.luckysuxin.daytale", category: "backup")

    init(client: APIClient, context: ModelContext) {
        self.client = client
        self.context = context
        self.service = ImportService(client: client)
    }

    var progress: Double {
        switch phase {
        case .idle: return 0
        case .preparing: return 0.05
        case let .uploading(done, total):
            guard total > 0 else { return 0.05 }
            return 0.05 + 0.9 * (Double(done) / Double(total))
        case .publishing: return 0.97
        }
    }

    // MARK: - Entry

    /// Backs up every photo of a moment that is not already in the cloud.
    /// Safe to call again after a failure: finished photos keep their asset id
    /// and are skipped.
    func backup(record: MomentRecord, refs: [PhotoRef]) async {
        guard !isBusy else { return }
        guard NetworkMonitor.shared.allowsUploads else {
            lastError = "已开启「仅 Wi-Fi 备份」，连上 Wi-Fi 后再试。"
            return
        }

        let pending = refs.filter { $0.backupState != .done }
        guard !pending.isEmpty || record.remoteMomentId == nil else { return }

        activeMomentId = record.localId
        lastError = nil
        defer {
            phase = .idle
            activeMomentId = nil
            onWrite?()
        }

        do {
            let momentId = try await ensureCloudMoment(record)

            phase = .preparing
            let prepared = try await prepare(pending)
            guard !prepared.isEmpty else {
                lastError = "这些照片读不出来，可能还在 iCloud 里下载。"
                return
            }

            let intents = try await service.uploadIntents(
                momentId: momentId,
                files: prepared.map(\.payload)
            )
            let byClientId = Dictionary(uniqueKeysWithValues: intents.map { ($0.clientId, $0) })

            phase = .uploading(done: 0, total: prepared.count)
            var completed = 0
            var failed = 0

            // Serial on purpose: a backup is a background chore, and one photo at
            // a time keeps memory flat for 48-megapixel originals. Concurrency is
            // a later optimisation, not a correctness requirement.
            for item in prepared {
                guard let intent = byClientId[item.payload.clientId] else {
                    completed += 1
                    continue
                }
                let ok = await upload(item: item, intent: intent, momentId: momentId)
                completed += 1
                if !ok { failed += 1 }
                phase = .uploading(done: completed, total: prepared.count)
            }

            // Publish even on a partial run: the server only needs one ready
            // asset, and the rest can be retried without hiding what worked
            // (PRD §4.3 .syncFailed).
            phase = .publishing
            try await service.publish(momentId: momentId)
            if failed > 0 {
                lastError = "有 \(failed) 张没有传上去，可以稍后重试。"
            }
        } catch {
            lastError = (error as? LocalizedError)?.errorDescription
                ?? error.localizedDescription
            log.error("backup failed: \(error.localizedDescription, privacy: .public)")
        }
    }

    /// Creates the cloud draft the first time and remembers its id. The draft is
    /// unpublished, so it cannot appear in any list until we publish it.
    private func ensureCloudMoment(_ record: MomentRecord) async throws -> String {
        if let existing = record.remoteMomentId { return existing }
        let momentId = try await service.createDraft(
            albumId: record.albumId,
            title: record.title,
            eventDate: record.eventDate,
            description: record.details
        )
        record.remoteMomentId = momentId
        record.updatedAt = Date()
        try context.save()
        return momentId
    }

    // MARK: - Prepare

    private struct Prepared {
        let refId: String
        let payload: UploadFilePayload
        let originalFile: URL
        let thumbnailFile: URL?
        let mimeType: String
    }

    /// Reads each original, converts only what needs it, and stages bytes under
    /// Application Support so a kill mid-upload can resume from disk.
    private func prepare(_ refs: [PhotoRef]) async throws -> [Prepared] {
        var prepared: [Prepared] = []
        for ref in refs {
            guard let source = ref.source else { continue }
            // Library originals can be iCloud-only; this is where that download
            // finally costs something (PRD §8.2).
            guard let data = await AssetImageProvider.shared.data(for: source) else {
                ref.backupState = .failed
                continue
            }
            do {
                let filename = "photo-\(ref.sortIndex + 1).jpg"
                let imported = try await Task.detached(priority: .userInitiated) {
                    try ImageNormalizer.prepare(data: data, filename: filename)
                }.value

                let stagedName = "\(ref.refId).\(ext(for: imported.mimeType))"
                try ImportStaging.write(imported.originalData, filename: stagedName)

                var thumbnailName: String?
                if let thumbnail = imported.thumbnailData {
                    let name = "\(ref.refId)-thumb.jpg"
                    try ImportStaging.write(thumbnail, filename: name)
                    thumbnailName = name
                }

                let payload = UploadFilePayload(
                    clientId: ref.refId,
                    filename: ImageNormalizer.uploadFilename(filename, mimeType: imported.mimeType),
                    mimeType: utiMime(imported.mimeType),
                    size: imported.originalData.count,
                    width: imported.pixelWidth,
                    height: imported.pixelHeight,
                    thumbnail: thumbnailName == nil ? nil : .init(
                        mimeType: "image/jpeg",
                        size: imported.thumbnailData?.count ?? 0,
                        width: imported.thumbnailWidth,
                        height: imported.thumbnailHeight
                    )
                )
                prepared.append(
                    Prepared(
                        refId: ref.refId,
                        payload: payload,
                        originalFile: ImportStaging.url(stagedName),
                        thumbnailFile: thumbnailName.map { ImportStaging.url($0) },
                        mimeType: imported.mimeType
                    )
                )
                ref.backupState = .queued
            } catch {
                log.error("prepare failed \(ref.refId): \(error.localizedDescription, privacy: .public)")
                ref.backupState = .failed
            }
        }
        try context.save()
        return prepared
    }

    // MARK: - Upload

    private func upload(item: Prepared, intent: UploadIntent, momentId: String) async -> Bool {
        guard let ref = ref(item.refId) else { return false }
        ref.backupState = .uploading
        try? context.save()

        do {
            guard let originalURL = URL(string: intent.originalUploadUrl) else {
                throw APIError.invalidURL
            }
            try await Uploader.put(
                client: client,
                file: item.originalFile,
                to: originalURL,
                contentType: utiMime(item.mimeType)
            )

            if let thumbnailFile = item.thumbnailFile,
               let raw = intent.thumbnailUploadUrl,
               let thumbnailURL = URL(string: raw) {
                try await Uploader.put(
                    client: client,
                    file: thumbnailFile,
                    to: thumbnailURL,
                    contentType: "image/jpeg"
                )
            }

            ref.backupState = .completing
            try? context.save()

            try await service.complete(assetId: intent.assetId)

            ref.remoteAssetId = intent.assetId
            ref.backupState = .done
            // The cloud owns the bytes now; the staged copies are dead weight.
            ImportStaging.remove(
                item.originalFile.lastPathComponent
            )
            if let thumbnailFile = item.thumbnailFile {
                ImportStaging.remove(thumbnailFile.lastPathComponent)
            }
            try? context.save()
            return true
        } catch {
            log.error("upload failed \(item.refId): \(error.localizedDescription, privacy: .public)")
            ref.backupState = .failed
            try? context.save()
            return false
        }
    }

    // MARK: - Helpers

    private func ref(_ refId: String) -> PhotoRef? {
        var descriptor = FetchDescriptor<PhotoRef>(predicate: #Predicate { $0.refId == refId })
        descriptor.fetchLimit = 1
        return (try? context.fetch(descriptor))?.first
    }

    private func ext(for mimeType: String) -> String {
        switch mimeType {
        case "image/png": return "png"
        case "image/webp": return "webp"
        default: return "jpg"
        }
    }

    /// Queue rows created before the UTI/MIME fix hold `public.jpeg`; normalising
    /// on the way out repairs them instead of leaving a retry loop that cannot win.
    private func utiMime(_ raw: String) -> String {
        UTType(raw)?.preferredMIMEType ?? raw
    }
}

/// Small wrapper so the retry policy lives in one place instead of being copied
/// into every call site.
enum Uploader {
    static func put(
        client: APIClient,
        file: URL,
        to url: URL,
        contentType: String
    ) async throws {
        try await client.upload(fileURL: file, to: url, contentType: contentType) { _ in }
    }
}
