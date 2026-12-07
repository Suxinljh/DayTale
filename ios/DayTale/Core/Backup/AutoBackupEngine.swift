import Foundation
import Observation

/// The two switches that decide whether this phone uploads on its own.
///
/// Automatic backup is on by default: the product is a journal, and a journal
/// that silently stays on one device is a trap. The Wi-Fi limit stays on too, so
/// "on by default" never means "spends your data".
enum BackupPreferences {
    private static let autoKey = "autoBackupEnabled"
    private static let seededKey = "autoBackupDefaultSeeded"

    static var autoBackupEnabled: Bool {
        get {
            let defaults = UserDefaults.standard
            if defaults.object(forKey: seededKey) == nil {
                // Seed once so the onboarding default is a real stored value the
                // settings switch can read, not a magic default at every call.
                defaults.set(true, forKey: autoKey)
                defaults.set(true, forKey: seededKey)
            }
            return defaults.bool(forKey: autoKey)
        }
        set { UserDefaults.standard.set(newValue, forKey: autoKey) }
    }
}

/// Drains the backlog of unbacked moments without being asked.
///
/// It is deliberately not a background task: iOS would need a `BGTaskScheduler`
/// registration and a budget the user cannot see. Instead it runs whenever the
/// app is awake, one moment at a time, and stops the moment the path stops
/// qualifying. What makes that acceptable is that a failure costs nothing — the
/// photos are still on the phone and the next pump tries again.
@MainActor
@Observable
final class AutoBackupEngine {
    enum Activity: Equatable {
        /// The user turned automatic backup off.
        case off
        /// Wanted to run, cannot right now (no network, cellular with Wi-Fi-only).
        case waiting(String)
        case idle
        case running
    }

    private(set) var activity: Activity = .idle
    /// Photos not yet in the cloud across every local moment. Drives the badge
    /// and the sheet's headline number.
    private(set) var pendingPhotos = 0
    private(set) var pendingMoments = 0
    private(set) var lastError: String?
    private(set) var lastSuccessAt: Date?

    private let store: MomentStore
    private let coordinator: BackupCoordinator
    /// Per-moment backoff after a failure: retrying a broken read every time the
    /// user types would burn battery and iCloud bandwidth for nothing.
    private var retryAfter: [String: Date] = [:]
    private var isPumping = false
    private static let retryDelay: TimeInterval = 300

    init(store: MomentStore, coordinator: BackupCoordinator) {
        self.store = store
        self.coordinator = coordinator
    }

    var isRunning: Bool { coordinator.isBusy || isPumping }

    /// Fraction of the current moment's photos already uploaded, for the ring.
    var fraction: Double {
        coordinator.isBusy ? coordinator.progress : 0
    }

    /// Photos of the moment being uploaded right now, for "12 / 24" and a bar.
    var currentUpload: (done: Int, total: Int)? {
        if case let .uploading(done, total) = coordinator.phase { return (done, total) }
        return nil
    }

    /// One short sentence for the badge's sheet. Ordered by what is actually
    /// happening, not by what the switches say.
    var statusText: String {
        switch coordinator.phase {
        case .preparing: return "正在准备照片"
        case let .uploading(done, total): return "正在上传 \(done) / \(total)"
        case .publishing: return "正在发布瞬间"
        case .idle: break
        }
        switch activity {
        case .off: return "自动备份已关闭"
        case let .waiting(reason): return reason
        case .running: return "正在备份"
        case .idle: return pendingMoments > 0 ? "还有瞬间没备份" : "全部已备份"
        }
    }

    /// Recomputes the backlog. Cheap enough to call on every store write.
    func refreshCounts() {
        var photos = 0
        var moments = 0
        for record in store.allMoments() {
            let pending = store.refs(momentLocalId: record.localId)
                .filter { $0.backupState != .done }
                .count
            guard pending > 0 || !record.isBackedUp else { continue }
            photos += pending
            moments += 1
        }
        pendingPhotos = photos
        pendingMoments = moments
    }

    /// Works through the backlog. Safe to call from many places: the guard makes
    /// concurrent calls a no-op instead of a second uploader.
    func pump() async {
        refreshCounts()
        guard BackupPreferences.autoBackupEnabled else {
            if !coordinator.isBusy { activity = .off }
            return
        }
        guard !isPumping, !coordinator.isBusy else { return }
        guard NetworkMonitor.shared.isOnline else {
            activity = .waiting("等网络")
            return
        }
        guard NetworkMonitor.shared.allowsUploads else {
            activity = .waiting("等 Wi-Fi")
            return
        }
        guard pendingMoments > 0 else {
            activity = .idle
            return
        }

        isPumping = true
        defer {
            isPumping = false
            refreshCounts()
            if activity == .running { activity = .idle }
        }

        for record in backlog() {
            guard BackupPreferences.autoBackupEnabled else { break }
            guard NetworkMonitor.shared.isOnline,
                  NetworkMonitor.shared.allowsUploads else {
                activity = .waiting(NetworkMonitor.shared.isOnline ? "等 Wi-Fi" : "等网络")
                return
            }
            if let until = retryAfter[record.localId], until > Date() { continue }

            activity = .running
            let refs = store.refs(momentLocalId: record.localId)
            await coordinator.backup(record: record, refs: refs)

            if let error = coordinator.lastError {
                lastError = error
                retryAfter[record.localId] = Date().addingTimeInterval(Self.retryDelay)
            } else {
                lastSuccessAt = Date()
                lastError = nil
                retryAfter[record.localId] = nil
            }
            refreshCounts()
        }
    }

    /// Ordered oldest first so a long backlog drains in the order the user
    /// remembers, and so an interrupted run resumes near where it stopped.
    private func backlog() -> [MomentRecord] {
        store.allMoments().filter { record in
            if !record.isBackedUp { return true }
            return store.refs(momentLocalId: record.localId)
                .contains { $0.backupState != .done }
        }
    }
}
