import Foundation
import Observation
import SwiftData
import UniformTypeIdentifiers
import os

/// A photo handed over by PHPicker. The bytes are already the original asset:
/// `.current` is requested so HEIC is not silently transcoded by Photos.
struct PickedPhoto {
    let data: Data
    let filename: String
}

/// Row model for the import sheet (§5.2.7).
struct ImportItem: Identifiable, Equatable {
    let id: String
    let filename: String
    let thumbnailURL: URL?
    var state: ImportState
    var progress: Double
    var failure: String?
}

/// Drives the whole import: normalize → stage → intent → PUT → complete →
/// publish (V2.0 PRD §4.1 / §5.2). Deliberately not a view model: the same
/// runner is used for crash recovery on launch.
@MainActor
@Observable
final class ImportCoordinator {
    enum RunError: LocalizedError {
        case emptySelection
        case busy
        case waitingForWifi

        var errorDescription: String? {
            switch self {
            case .emptySelection: return "没有可导入的照片。"
            case .busy: return "还有照片在上传，请稍候。"
            case .waitingForWifi: return "已开启「仅 Wi-Fi 上传」，连上 Wi-Fi 后再试。"
            }
        }
    }

    /// Two at a time: enough to hide latency without competing with the UI
    /// (§5.4.1).
    private static let concurrency = 2

    private let client: APIClient
    private let context: ModelContext
    private let service: ImportService
    private let log = Logger(subsystem: "top.luckysuxin.daytale", category: "import")

    private(set) var isBusy = false
    /// UI mirror of the current batch: SwiftData records are not a view model,
    /// and the sheet needs per-photo progress without querying.
    private(set) var items: [ImportItem] = []
    /// Drops the previous batch's rows when the sheet is reopened, so a fresh
    /// import starts from the picker instead of an old "已完成" list.
    func clearFinishedItems() {
        guard !isBusy else { return }
        items = []
    }

    /// Account deletion: forget the whole queue and delete its staged bytes.
    /// Staged files belong to an account that no longer exists, so keeping them
    /// would leave photos on the device after the user asked for removal.
    func purgeAll() {
        let records = (try? context.fetch(FetchDescriptor<ImportRecord>())) ?? []
        for record in records {
            ImportStaging.removeFiles(for: record)
            context.delete(record)
        }
        try? context.save()
        items = []
    }

    /// Called after a publish so timelines can refetch.
    var onLibraryChanged: (() -> Void)?

    init(client: APIClient, context: ModelContext) {
        self.client = client
        self.context = context
        self.service = ImportService(client: client)
    }

    // MARK: - Entry point

    @discardableResult
    func importPhotos(
        _ photos: [PickedPhoto],
        albumId: String,
        title: String,
        eventDate: String,
        description: String? = nil
    ) async throws -> String {
        guard !photos.isEmpty else { throw RunError.emptySelection }
        guard !isBusy else { throw RunError.busy }
        guard NetworkMonitor.shared.allowsUploads else { throw RunError.waitingForWifi }
        isBusy = true
        items = []
        defer { isBusy = false }

        let momentId = try await service.createDraft(
            albumId: albumId,
            title: title,
            eventDate: eventDate,
            description: description
        )

        await stageAll(photos, momentId: momentId)
        await runQueue(momentId: momentId)
        return momentId
    }

    /// Adds photos to a moment that already exists. The server allows intents on
    /// any owned moment, and `publish` is idempotent, so a published moment just
    /// re-publishes with the new photos instead of being replaced.
    func appendPhotos(_ photos: [PickedPhoto], to momentId: String) async throws {
        guard !photos.isEmpty else { throw RunError.emptySelection }
        guard !isBusy else { throw RunError.busy }
        guard NetworkMonitor.shared.allowsUploads else { throw RunError.waitingForWifi }
        isBusy = true
        items = []
        defer { isBusy = false }

        await stageAll(photos, momentId: momentId)
        await runQueue(momentId: momentId)
    }

    /// Stages every picked photo, recording unreadable ones as failed rows so one
    /// bad file never aborts the batch (§4.2.5).
    private func stageAll(_ photos: [PickedPhoto], momentId: String) async {
        for photo in photos {
            do {
                let record = try await stage(photo, momentId: momentId)
                context.insert(record)
                items.append(
                    ImportItem(
                        id: record.clientId,
                        filename: record.filename,
                        thumbnailURL: record.thumbnailURL,
                        state: .staged,
                        progress: 0,
                        failure: nil
                    )
                )
            } catch {
                log.error("stage failed \(photo.filename, privacy: .public): \(error.localizedDescription, privacy: .public)")
                items.append(
                    ImportItem(
                        id: UUID().uuidString,
                        filename: photo.filename,
                        thumbnailURL: nil,
                        state: .failed,
                        progress: 0,
                        failure: (error as? LocalizedError)?.errorDescription
                            ?? error.localizedDescription
                    )
                )
            }
        }
        try? context.save()
    }

    /// Resumes everything that did not reach `done` before the app was killed.
    /// Signed URLs from the previous run are always re-signed (§5.2.4).
    func resumePending() async {
        guard !isBusy else { return }
        let pending: [ImportRecord]
        do {
            pending = try context.fetch(
                FetchDescriptor<ImportRecord>(predicate: #Predicate {
                    $0.stateRaw == "staged" || $0.stateRaw == "uploading"
                        || $0.stateRaw == "completing"
                        || ($0.stateRaw == "failed" && $0.autoRetry == true)
                })
            )
        } catch {
            log.error("resume fetch failed: \(error.localizedDescription, privacy: .public)")
            return
        }
        guard !pending.isEmpty else { return }

        // A transient failure gets one more shot per launch, then it stays
        // manual so an abandoned import cannot publish itself.
        for record in pending where record.state == .failed {
            record.state = .staged
            record.failure = nil
            record.autoRetry = false
        }
        try? context.save()

        isBusy = true
        defer { isBusy = false }

        let momentIds = Set(pending.map(\.momentId))
        for momentId in momentIds {
            await runQueue(momentId: momentId)
        }
    }

    /// Re-runs a single failed photo.
    func retry(clientId: String) async {
        guard !isBusy else { return }
        guard let record = try? context.fetch(
            FetchDescriptor<ImportRecord>(predicate: #Predicate { $0.clientId == clientId })
        ).first else { return }

        isBusy = true
        defer { isBusy = false }
        record.state = .staged
        record.failure = nil
        record.progress = 0
        try? context.save()
        sync(record)
        await runQueue(momentId: record.momentId)
    }

    // MARK: - Staging

    private func stage(_ photo: PickedPhoto, momentId: String) async throws -> ImportRecord {
        let data = photo.data
        let filename = photo.filename
        let imported = try await Task.detached(priority: .userInitiated) {
            try ImageNormalizer.prepare(data: data, filename: filename)
        }.value

        let clientId = UUID().uuidString
        let originalName = "\(clientId).\(extensionFor(imported.mimeType))"
        try ImportStaging.write(imported.originalData, filename: originalName)

        var thumbnailName: String?
        if let thumbnail = imported.thumbnailData {
            let name = "\(clientId)-thumb.jpg"
            try ImportStaging.write(thumbnail, filename: name)
            thumbnailName = name
        }

        return ImportRecord(
            clientId: clientId,
            momentId: momentId,
            filename: ImageNormalizer.uploadFilename(filename, mimeType: imported.mimeType),
            stagedFilename: originalName,
            mimeType: imported.mimeType,
            byteSize: imported.originalData.count,
            width: imported.pixelWidth,
            height: imported.pixelHeight,
            thumbnailFilename: thumbnailName,
            thumbnailBytes: imported.thumbnailData?.count ?? 0,
            thumbnailWidth: imported.thumbnailWidth,
            thumbnailHeight: imported.thumbnailHeight
        )
    }

    // MARK: - Queue

    private func runQueue(momentId: String) async {
        guard let records = try? context.fetch(
            FetchDescriptor<ImportRecord>(predicate: #Predicate { $0.momentId == momentId })
        ), !records.isEmpty else { return }

        let pending = records.filter { $0.state != .done }
        guard !pending.isEmpty else {
            await publishIfComplete(momentId: momentId, records: records)
            return
        }

        // Wi-Fi-only mode: leave everything staged (and resumable) instead of
        // failing it, so the queue continues by itself once Wi-Fi is back.
        guard NetworkMonitor.shared.allowsUploads else {
            pause(pending)
            return
        }

        do {
            try await assignIntents(to: pending)
        } catch {
            for record in pending {
                fail(record, error)
            }
            return
        }

        for chunk in pending.chunked(into: Self.concurrency) {
            guard NetworkMonitor.shared.allowsUploads else {
                pause(pending)
                return
            }
            await withTaskGroup(of: Void.self) { group in
                for record in chunk {
                    group.addTask { @MainActor in await self.upload(record) }
                }
            }
        }

        await publishIfComplete(momentId: momentId, records: records)
    }

    /// Marks records as still waiting so the sheet can explain why nothing is
    /// moving; `resumePending()` picks them up when the network qualifies.
    private func pause(_ records: [ImportRecord]) {
        for record in records where record.state != .done {
            record.state = .staged
            record.failure = "已开启「仅 Wi-Fi 上传」，等待 Wi-Fi 网络"
            sync(record)
        }
        try? context.save()
    }

    /// Assets created before the kill keep their id and get fresh URLs;
    /// anything never intent-ed is declared now, in one batch.
    private func assignIntents(to records: [ImportRecord]) async throws {
        let fresh = records.filter { $0.assetId == nil }
        if !fresh.isEmpty {
            let payloads = fresh.map { record in
                UploadFilePayload(
                    clientId: record.clientId,
                    filename: record.filename,
                    mimeType: apiMimeType(record.mimeType),
                    size: record.byteSize,
                    width: record.width,
                    height: record.height,
                    thumbnail: record.thumbnailFilename == nil ? nil : .init(
                        mimeType: "image/jpeg",
                        size: record.thumbnailBytes,
                        width: record.thumbnailWidth,
                        height: record.thumbnailHeight
                    )
                )
            }
            guard let momentId = fresh.first?.momentId else { return }
            let intents = try await service.uploadIntents(momentId: momentId, files: payloads)
            let byClientId = Dictionary(uniqueKeysWithValues: intents.map { ($0.clientId, $0) })
            for record in fresh {
                guard let intent = byClientId[record.clientId] else { continue }
                record.assetId = intent.assetId
                // These URLs are fresh, so re-signing would only burn one of the
                // five attempts the server allows per asset.
                record.uploadURL = intent.originalUploadUrl
                record.thumbnailUploadURL = intent.thumbnailUploadUrl
            }
            try? context.save()
        }

        for record in records where record.assetId != nil && record.uploadURL == nil {
            guard record.state != .uploading, record.state != .completing else { continue }
            do {
                let intent = try await service.retry(assetId: record.assetId!)
                record.uploadURL = intent.originalUploadUrl
                record.thumbnailUploadURL = intent.thumbnailUploadUrl
                log.notice("retry-upload ok \(record.filename, privacy: .public)")
            } catch {
                fail(record, error)
            }
        }
    }

    private func upload(_ record: ImportRecord) async {
        guard record.state != .done, record.state != .failed, let assetId = record.assetId
        else { return }

        record.state = .uploading
        record.failure = nil
        record.progress = 0
        try? context.save()
        sync(record)

        do {
            // The Worker opens a 60 s circuit breaker when R2 hiccups, so a
            // photo can fail for a reason that fixes itself. Retrying twice
            // keeps a transient 503 from turning into manual work.
            try await withRetries {
                try await self.uploadFiles(for: record)
            }
            log.notice("bytes uploaded \(record.filename, privacy: .public)")

            record.state = .completing
            record.progress = 1
            try? context.save()
            sync(record)

            try await withRetries {
                try await self.service.complete(assetId: assetId)
            }
            log.notice("complete ok \(record.filename, privacy: .public)")

            record.state = .done
            record.progress = 1
            record.uploadURL = nil
            record.thumbnailUploadURL = nil
            // The server owns the bytes now; the staged copy is dead weight.
            ImportStaging.removeFiles(for: record)
            try? context.save()
            sync(record)
        } catch {
            fail(record, error)
        }
    }

    private func uploadFiles(for record: ImportRecord) async throws {
        guard let assetId = record.assetId else { throw APIError.invalidURL }
        try await client.uploadAsset(
            assetId: assetId,
            variant: "original",
            presignedURL: record.uploadURL.flatMap(URL.init(string:)),
            fileURL: record.originalURL,
            contentType: apiMimeType(record.mimeType)
        ) { [weak record] value in
            Task { @MainActor in
                record?.progress = value * 0.9
                if let record { self.sync(record) }
            }
        }
        log.notice("original put ok \(record.filename, privacy: .public)")

        if record.thumbnailUploadURL != nil, let thumbFile = record.thumbnailURL {
            try await client.uploadAsset(
                assetId: assetId,
                variant: "thumbnail",
                presignedURL: record.thumbnailUploadURL.flatMap(URL.init(string:)),
                fileURL: thumbFile,
                contentType: "image/jpeg"
            ) { [weak record] value in
                Task { @MainActor in
                    record?.progress = 0.9 + value * 0.1
                    if let record { self.sync(record) }
                }
            }
            log.notice("thumbnail put ok \(record.filename, privacy: .public)")
        }
    }

    /// Retries only what looks transient: transport failures and 5xx. A 4xx is
    /// a decision (quota, validation), so repeating it wastes the user's time.
    private func withRetries(_ work: () async throws -> Void) async throws {
        // The worker trips a 60s breaker on any R2 failure, so short retries only
        // hammer a closed door. Spread them past the breaker window instead.
        let delays: [UInt64] = [3, 15, 45]
        var attempt = 0
        while true {
            do {
                try await work()
                return
            } catch {
                guard attempt < delays.count, Self.isTransient(error) else { throw error }
                log.notice("retrying after transient error: \(error.localizedDescription, privacy: .public)")
                try? await Task.sleep(nanoseconds: delays[attempt] * 1_000_000_000)
                attempt += 1
            }
        }
    }

    private static func isTransient(_ error: Error) -> Bool {
        guard let apiError = error as? APIError else { return true }
        switch apiError {
        case .transport:
            return true
        case let .server(status, _, _):
            return status >= 500
        case .invalidURL, .missingFile, .unauthorized, .decoding:
            return false
        }
    }

    private func fail(_ record: ImportRecord, _ error: Error) {
        record.state = .failed
        record.autoRetry = Self.isTransient(error)
        record.failure = (error as? LocalizedError)?.errorDescription
            ?? error.localizedDescription
        log.error("upload failed \(record.filename, privacy: .public): \(record.failure ?? "", privacy: .public)")
        try? context.save()
        sync(record)
    }

    private func sync(_ record: ImportRecord) {
        guard let index = items.firstIndex(where: { $0.id == record.clientId }) else { return }
        items[index].state = record.state
        items[index].progress = record.progress
        items[index].failure = record.failure
    }

    private func publishIfComplete(momentId: String, records: [ImportRecord]) async {
        let done = records.filter { $0.state == .done }
        let failed = records.filter { $0.state == .failed }
        guard !done.isEmpty, failed.isEmpty else { return }

        do {
            try await service.publish(momentId: momentId)
            for record in done {
                context.delete(record)
            }
            try? context.save()
            onLibraryChanged?()
        } catch {
            log.error("publish failed: \(error.localizedDescription, privacy: .public)")
        }
    }

    private func extensionFor(_ mimeType: String) -> String {
        switch mimeType {
        case "image/png": return "png"
        case "image/webp": return "webp"
        default: return "jpg"
        }
    }

    /// Records staged before the UTI/MIME fix hold `public.jpeg`; normalising on
    /// the way out repairs them instead of leaving a retry loop that cannot win.
    private func apiMimeType(_ raw: String) -> String {
        UTType(raw)?.preferredMIMEType ?? raw
    }
}

private extension Array {
    func chunked(into size: Int) -> [[Element]] {
        guard size > 0 else { return [self] }
        return stride(from: 0, to: count, by: size).map {
            Array(self[$0 ..< Swift.min($0 + size, count)])
        }
    }
}
