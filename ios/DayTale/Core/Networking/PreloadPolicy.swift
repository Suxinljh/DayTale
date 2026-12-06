import Foundation
import Network

/// Whether speculative work (adjacent photos, extra signing) is worth doing
/// right now. PRD §8.4: pull back on cellular and pause under Low Power Mode;
/// the photo the user is actually looking at is never affected.
@MainActor
final class PreloadPolicy {
    static let shared = PreloadPolicy()

    private let monitor = NWPathMonitor()
    private let queue = DispatchQueue(label: "top.luckysuxin.daytale.path")
    private(set) var isExpensive = false

    private init() {
        monitor.pathUpdateHandler = { [weak self] path in
            Task { @MainActor in self?.isExpensive = path.isExpensive }
        }
        monitor.start(queue: queue)
    }

    var isLowPower: Bool { ProcessInfo.processInfo.isLowPowerModeEnabled }

    /// True when neighbours may be preloaded without spending someone's data.
    var allowsPreload: Bool { !isExpensive && !isLowPower }
}
