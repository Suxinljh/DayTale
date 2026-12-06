import Foundation

/// When a focus change on the featured strip deserves a light tick of haptics.
///
/// Kept out of the view so the rules are testable without a running strip:
/// the focus passes through the slot's own id while an insertion is open,
/// starts at nil on load (both are not switches), and scrubbing fast across
/// several cards in one swipe should read as a couple of taps, not a buzz.
enum StripHaptic {
    /// Minimum gap between ticks.
    static let minimumInterval: TimeInterval = 0.1

    static func allowsSwitch(
        from old: String?,
        to new: String?,
        lastTick: Date,
        now: Date,
        slotId: String = InsertMotion.slotId
    ) -> Bool {
        guard let old, let new else { return false }
        guard new != old else { return false }
        // The strip reports the slot as its focus while the insertion is open;
        // entering and leaving it is not a moment-to-moment switch.
        guard new != slotId, old != slotId else { return false }
        return now.timeIntervalSince(lastTick) >= minimumInterval
    }
}
