import Foundation
import Network
import Observation

/// Upload network policy (V2.0 PRD §5.4): uploads default to any network, and the
/// setting can restrict them to Wi-Fi. `NWPath.isExpensive` is true for cellular
/// and personal hotspot, which is exactly what the switch is meant to hold back.
enum UploadPolicy {
    private static let key = "uploadsWifiOnly"

    static var wifiOnly: Bool {
        get { UserDefaults.standard.bool(forKey: key) }
        set { UserDefaults.standard.set(newValue, forKey: key) }
    }
}

/// One shared path monitor: the import queue and the settings switch must agree on
/// whether uploads are allowed right now.
@MainActor
@Observable
final class NetworkMonitor {
    static let shared = NetworkMonitor()

    private let monitor = NWPathMonitor()
    private let queue = DispatchQueue(label: "top.luckysuxin.daytale.network")

    private(set) var isOnline = true
    private(set) var isExpensive = false

    /// Called with the new "uploads allowed" value whenever the path changes, so
    /// a queue paused on cellular can continue by itself once Wi-Fi is back.
    var onChange: ((Bool) -> Void)?

    private init() {}

    var allowsUploads: Bool {
        !UploadPolicy.wifiOnly || !isExpensive
    }

    func start() {
        monitor.pathUpdateHandler = { [weak self] path in
            let online = path.status == .satisfied
            let expensive = path.isExpensive
            Task { @MainActor [weak self] in
                guard let self else { return }
                let wasAllowed = self.allowsUploads
                self.isOnline = online
                self.isExpensive = expensive
                let allowed = self.allowsUploads
                if allowed, !wasAllowed {
                    self.onChange?(true)
                }
            }
        }
        monitor.start(queue: queue)
    }
}
