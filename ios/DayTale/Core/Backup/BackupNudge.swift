import Foundation
import Observation

/// Decides whether it is fair to mention backup yet.
///
/// Rev.2 backs nothing up by default, so the only way the feature exists for most
/// people is a prompt — and the only way that prompt is acceptable is if it is
/// rare, explainable, and permanently dismissible (PRD §5.7). All three rules
/// live here so no screen invents its own.
@MainActor
@Observable
final class BackupNudge {
    static let shared = BackupNudge()

    private enum Key {
        static let shownCount = "backup.nudge.count"
        static let lastShownAt = "backup.nudge.last"
        static let disabled = "backup.nudge.disabled"
    }

    /// Three is the ceiling; past that it reads as nagging and invites a review
    /// complaint more than a backup.
    private static let maxPrompts = 3
    /// Fourteen days between prompts, per the review note in the PRD.
    private static let cooldown: TimeInterval = 14 * 24 * 3600
    /// Enough unbacked photos that the user has something to lose.
    private static let pendingThreshold = 30

    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    var isDisabled: Bool {
        get { defaults.bool(forKey: Key.disabled) }
        set { defaults.set(newValue, forKey: Key.disabled) }
    }

    var shownCount: Int {
        defaults.integer(forKey: Key.shownCount)
    }

    /// True only when every guard passes: there is something to back up, the user
    /// has not opted out, the ceiling is not reached, and enough time has passed.
    func shouldPrompt(summary: MomentStore.BackupSummary) -> Bool {
        guard !isDisabled, shownCount < Self.maxPrompts else { return false }
        guard summary.totalMoments > 0,
              summary.backedUpMoments < summary.totalMoments
        else { return false }

        // The first moment is the one worth mentioning: at that point the user has
        // never heard the explanation. Afterwards it takes real volume.
        let firstTime = shownCount == 0
        if !firstTime, summary.pendingPhotos < Self.pendingThreshold { return false }

        if let last = defaults.object(forKey: Key.lastShownAt) as? Date,
           Date().timeIntervalSince(last) < Self.cooldown {
            return false
        }
        return true
    }

    func recordPrompt() {
        defaults.set(shownCount + 1, forKey: Key.shownCount)
        defaults.set(Date(), forKey: Key.lastShownAt)
    }

    func dismissForever() {
        isDisabled = true
    }
}
