import Foundation
import Photos
import PhotosUI
import UIKit
import os

/// One place that owns "may we read the library, and what did we get".
///
/// Rev.2 needs this to be an explicit three-way state rather than a boolean:
/// `.limited` is the common case on iOS and it must render partially, not fail
/// (PRD §3.1 / §3.3). Nothing else in the app calls `PHPhotoLibrary` directly.
@MainActor
@Observable
final class PhotoLibrary {
    static let shared = PhotoLibrary()

    enum Access: Equatable {
        case undetermined
        case authorized
        /// The user picked specific photos. We can read those and nothing else.
        case limited
        case denied

        var canRead: Bool {
            switch self {
            case .authorized, .limited: return true
            case .undetermined, .denied: return false
            }
        }
    }

    private(set) var access: Access = .undetermined
    /// Bumped whenever the library changes, so grids can refetch cheaply.
    private(set) var revision = 0

    private let log = Logger(subsystem: "top.luckysuxin.daytale", category: "library")
    private var observer: PhotoLibraryObserver?

    private init() {
        access = Self.map(PHPhotoLibrary.authorizationStatus(for: .readWrite))
        observer = PhotoLibraryObserver { [weak self] in
            Task { @MainActor in self?.revision += 1 }
        }
        PHPhotoLibrary.shared().register(observer!)
    }

    /// Called from the permission guide, never at launch: asking before the user
    /// has seen why is both bad manners and an App Review flag.
    @discardableResult
    func request() async -> Access {
        let status = await PHPhotoLibrary.requestAuthorization(for: .readWrite)
        access = Self.map(status)
        return access
    }

    /// Re-reads after the user changed things in Settings or via the limited
    /// picker, which does not go through `request()`.
    func refresh() {
        access = Self.map(PHPhotoLibrary.authorizationStatus(for: .readWrite))
    }

    /// Lets the user add more photos without leaving the app (PRD §3.3).
    func presentLimitedPicker() async {
        guard access == .limited else { return }
        guard let controller = Self.topViewController() else { return }
        await withCheckedContinuation { continuation in
            PHPhotoLibrary.shared().presentLimitedLibraryPicker(from: controller) { _ in
                continuation.resume()
            }
        }
        refresh()
        revision += 1
    }

    // MARK: - Fetch

    /// Photos only: Live Photos contribute their still frame, videos are excluded
    /// (PRD §3.2). Newest first, which is the order the grid wants.
    func assets(limit: Int = 0) -> PHFetchResult<PHAsset> {
        let options = PHFetchOptions()
        options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        options.predicate = NSPredicate(format: "mediaType == %d", PHAssetMediaType.image.rawValue)
        if limit > 0 { options.fetchLimit = limit }
        return PHAsset.fetchAssets(with: options)
    }

    func asset(for localIdentifier: String) -> PHAsset? {
        PHAsset.fetchAssets(withLocalIdentifiers: [localIdentifier], options: nil).firstObject
    }

    private static func map(_ status: PHAuthorizationStatus) -> Access {
        switch status {
        case .authorized: return .authorized
        case .limited: return .limited
        case .denied, .restricted: return .denied
        case .notDetermined: return .undetermined
        @unknown default: return .denied
        }
    }

    private static func topViewController() -> UIViewController? {
        let scene = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .first { $0.activationState == .foregroundActive }
        var controller = scene?.windows.first { $0.isKeyWindow }?.rootViewController
        while let presented = controller?.presentedViewController {
            controller = presented
        }
        return controller
    }
}

/// `PHPhotoLibraryChangeObserver` is a plain NSObject protocol; the observable
/// wrapper keeps the register/unregister pair in one place.
private final class PhotoLibraryObserver: NSObject, PHPhotoLibraryChangeObserver {
    private let onChange: () -> Void

    init(onChange: @escaping () -> Void) {
        self.onChange = onChange
    }

    func photoLibraryDidChange(_ changeInstance: PHChange) {
        onChange()
    }
}
