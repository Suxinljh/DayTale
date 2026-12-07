import Foundation
import Observation

/// Finds local moments whose cloud twin is gone.
///
/// Rev.2 lets the same moment exist twice: a local record on this phone and a
/// cloud row that a backup created. Deleting the moment on the web removes the
/// row but not the phone's copy, so the two drift apart. Neither silent option is
/// acceptable — keeping it shows a moment the user thinks is deleted, deleting it
/// throws away local photos they still own. So this reports, and the user decides
/// (PRD §4.3-5).
///
/// The check is a plain `GET /api/moments/:id` per backed-up moment, because the
/// album list is paginated and a page can only prove presence, never absence.
@MainActor
@Observable
final class DriftAuditor {
    struct Finding: Identifiable {
        let record: MomentRecord
        var id: String { record.localId }
    }

    private(set) var findings: [Finding] = []
    /// "Keep it here": those records stop being reported for the rest of the
    /// session instead of nagging on every load.
    private var dismissed: Set<String> = []
    /// One pass per album per five minutes: entering an album should not turn
    /// into a burst of requests every time the user navigates back.
    private var lastRun: [String: Date] = [:]
    private let interval: TimeInterval = 300

    private let client: APIClient
    private let store: MomentStore

    init(client: APIClient, store: MomentStore) {
        self.client = client
        self.store = store
    }

    func findings(inAlbum albumId: String) -> [Finding] {
        findings.filter { $0.record.albumId == albumId }
    }

    /// Reports only. Never deletes: a lost connection and a deleted moment must
    /// not look the same.
    func audit(albumId: String) async {
        if let last = lastRun[albumId], Date().timeIntervalSince(last) < interval {
            return
        }
        lastRun[albumId] = Date()

        let candidates = store.moments(inAlbum: albumId)
            .filter { $0.remoteMomentId != nil && !dismissed.contains($0.localId) }
        guard !candidates.isEmpty else {
            prune(albumId: albumId, alive: [])
            return
        }

        var gone: [MomentRecord] = []
        var alive: Set<String> = []
        for record in candidates {
            guard let remoteId = record.remoteMomentId else { continue }
            switch await status(of: remoteId) {
            case .alive: alive.insert(record.localId)
            case .gone: gone.append(record)
            case .unknown: break  // offline, 5xx, rate limit: no conclusion
            }
        }

        prune(albumId: albumId, alive: alive)
        for record in gone where !findings.contains(where: { $0.record.localId == record.localId }) {
            findings.append(Finding(record: record))
        }
    }

    /// Drops the local record. The cloud row is already gone, so nothing else
    /// follows; the system library is untouched either way.
    func removeLocal(_ finding: Finding) throws {
        try store.delete(finding.record)
        findings.removeAll { $0.record.localId == finding.record.localId }
    }

    func keepLocal(_ finding: Finding) {
        dismissed.insert(finding.record.localId)
        findings.removeAll { $0.record.localId == finding.record.localId }
    }

    // MARK: - Internals

    private enum Presence { case alive, gone, unknown }

    private struct MomentProbe: Decodable { let id: String }

    private func status(of momentId: String) async -> Presence {
        do {
            let _: APIEnvelope<MomentProbe> = try await client.get("/api/moments/\(momentId)")
            return .alive
        } catch let error as APIError {
            if case let .server(status, _, _) = error, status == 404 { return .gone }
            return .unknown
        } catch {
            return .unknown
        }
    }

    /// Findings for records that turned out to exist again (restored from the
    /// trash, or a transient 404) must not linger.
    private func prune(albumId: String, alive: Set<String>) {
        findings.removeAll { finding in
            finding.record.albumId == albumId
                && (alive.contains(finding.record.localId) || finding.record.remoteMomentId == nil)
        }
    }
}
