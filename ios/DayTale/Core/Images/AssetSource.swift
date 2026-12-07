import Foundation

/// Where a photo the UI wants to show actually lives.
///
/// Rev.2 has three sources, and every view goes through this enum instead of a
/// bare URL: a system-library asset stays in Photos, a downgraded import lives in
/// the app's own container, and a backed-up photo comes off the image gateway.
/// Keeping them distinct here is what stops the UI from growing a local branch
/// and a remote branch in every screen.
enum AssetSource: Hashable, Identifiable {
    /// Photo stays in the system library. Only the identifier is stored.
    case photoKit(localIdentifier: String)
    /// Downgraded import: the bytes were copied into Application Support because
    /// the user refused library access (PRD §3.4).
    case sandbox(fileName: String)
    /// Backed up photo served by the signed `/img/*` gateway.
    case remote(assetId: String, url: URL?)
    /// Public direct URL that needs no signing (the CDN placeholder, share links).
    case direct(url: URL)

    /// Stable across re-signing: a rotated `exp`/`sig` must not restart the
    /// image task, or every screen reloads when `AccessURLStore` refreshes.
    var identity: String {
        switch self {
        case let .photoKit(localIdentifier): return "pk:\(localIdentifier)"
        case let .sandbox(fileName): return "sb:\(fileName)"
        case let .remote(assetId, _): return "rm:\(assetId)"
        case let .direct(url): return "url:\(url.absoluteString)"
        }
    }

    var id: String { identity }

    /// True when the photo is on this device, so callers can skip network-only
    /// affordances (saving back to Photos, backup badges).
    var isLocal: Bool {
        switch self {
        case .photoKit, .sandbox: return true
        case .remote, .direct: return false
        }
    }

    /// The signed URL, when one is already known. Nil for local sources, and for
    /// a remote asset whose URL still has to be fetched.
    var url: URL? {
        switch self {
        case let .remote(_, url): return url
        case let .direct(url): return url
        case .photoKit, .sandbox: return nil
        }
    }
}

/// What size of the same photo to produce. Mirrors `ImageVariant` for the remote
/// path and gives the local path a target for `PHImageManager` later.
enum AssetImageKind: Hashable {
    case thumbnail
    case original

    var variant: ImageVariant {
        switch self {
        case .thumbnail: return .thumbnail
        case .original: return .original
        }
    }
}

extension AssetSource {
    /// Builds a remote source from a URL the API handed us. Only gateway URLs are
    /// signable; anything else (CDN placeholder, admin-uploaded cover) stays a
    /// direct link so we never sign an object the worker does not own.
    static func remoteURL(_ raw: URL?) -> AssetSource? {
        guard let raw else { return nil }
        guard raw.path.contains("/img/") else { return .direct(url: raw) }
        let name = raw.deletingPathExtension().lastPathComponent
        guard !name.isEmpty else { return .direct(url: raw) }
        return .remote(assetId: name, url: raw)
    }
}
