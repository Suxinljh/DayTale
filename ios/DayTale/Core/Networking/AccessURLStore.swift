import Foundation
import Observation

/// The two signed variants `/img/*` serves (Technical-Spec §10.4).
enum ImageVariant: String {
    case thumbnail
    case original
}

/// Batched `/img` URL signing (V2.0 PRD §8.1).
///
/// List responses already carry signed URLs, but their lifetime is minutes
/// (`ACCESS_URL_TTL_SECONDS`), so a screen left open outlives them. Instead of
/// treating those URLs as identities — which §8.1 forbids — this store keeps a
/// per-`assetId + variant` cache, reuses the list URL until it is close to
/// expiry, and otherwise asks `POST /api/assets/access-urls` for up to 200 at
/// once. A single straggler (only reachable from the viewer) costs one request.
@MainActor
@Observable
final class AccessURLStore {
    static let shared = AccessURLStore()

    /// Set once by `AppModel`; nil after sign-out so nothing can sign.
    var client: APIClient?

    /// Injection point for tests: when set, it replaces the network call.
    /// Production never touches it, so the real request shape stays in one place.
    var signOverride: ((_ assetIds: [String], _ variant: ImageVariant) async throws -> [String: String])?

    /// Refresh a little early: a URL that expires while the request is in
    /// flight is as useless as one that already expired.
    private static let refreshMargin: TimeInterval = 60

    private var urls: [String: URL] = [:]
    private var signing: Set<String> = []

    /// Wired at sign-in, cleared at sign-out (PRD §8.5): a signed URL is a
    /// bearer token for one object and must not survive the account.
    func reset(with client: APIClient?) {
        self.client = client
        urls.removeAll()
        signing.removeAll()
    }

    /// Synchronous lookup for view bodies. Falls back to the URL the list
    /// returned when it is still usable, so the first paint never waits.
    func url(assetId: String, variant: ImageVariant, fallback: String?) -> URL? {
        if let cached = urls[key(assetId, variant)], !cached.isExpiringWithin(Self.refreshMargin) {
            return cached
        }
        if let fallback, let url = URL(string: fallback), !url.isExpiringWithin(Self.refreshMargin) {
            urls[key(assetId, variant)] = url
            return url
        }
        return fallback.flatMap(URL.init(string:))
    }

    /// Signs a whole page in one request when anything on it is missing or
    /// about to expire. Safe to call on every page load.
    func warm(_ assetIds: [String], variant: ImageVariant) async {
        let missing = assetIds.filter { assetId in
            guard let cached = urls[key(assetId, variant)] else { return true }
            return cached.isExpiringWithin(Self.refreshMargin)
        }
        guard !missing.isEmpty else { return }
        await sign(missing, variant: variant)
    }

    /// Re-signs one asset, used when an image request fails with a signature
    /// the store thought was still valid (clock skew, short worker TTL).
    func refresh(_ assetId: String, variant: ImageVariant) async -> URL? {
        urls[key(assetId, variant)] = nil
        await sign([assetId], variant: variant)
        return urls[key(assetId, variant)]
    }

    // MARK: - Internals

    private func key(_ assetId: String, _ variant: ImageVariant) -> String {
        "\(assetId)|\(variant.rawValue)"
    }

    private struct SignRequest: Encodable {
        let assetIds: [String]
        let variant: String
    }

    private func sign(_ assetIds: [String], variant: ImageVariant) async {
        guard signOverride != nil || client != nil else { return }

        // Drop ids already being signed by an in-flight call; duplicates would
        // only spend quota. Anything left is claimed for this request.
        let unique = assetIds.filter { signing.insert(key($0, variant)).inserted }
        guard !unique.isEmpty else { return }

        do {
            // The endpoint accepts at most 200 ids per call.
            for start in stride(from: 0, to: unique.count, by: 200) {
                let chunk = Array(unique[start..<min(start + 200, unique.count)])
                let signed = try await requestURLs(for: chunk, variant: variant)
                for (assetId, raw) in signed {
                    if let url = URL(string: raw) {
                        urls[key(assetId, variant)] = url
                    }
                }
            }
        } catch {
            // Signing is an optimization: a failure leaves the screen showing
            // the fallback URL (or a retry placeholder) instead of an error.
        }

        for assetId in unique {
            signing.remove(key(assetId, variant))
        }
    }

    private func requestURLs(
        for assetIds: [String],
        variant: ImageVariant
    ) async throws -> [String: String] {
        if let signOverride {
            return try await signOverride(assetIds, variant)
        }
        guard let client else { return [:] }
        let signed: APIEnvelope<[String: String]> = try await client.post(
            "/api/assets/access-urls",
            body: SignRequest(assetIds: assetIds, variant: variant.rawValue)
        )
        return signed.data
    }
}

extension URL {
    /// `exp` is a Unix timestamp in seconds, see `worker/storage/image-url.ts`.
    var signedImageExpiry: Date? {
        guard let components = URLComponents(url: self, resolvingAgainstBaseURL: false),
              let raw = components.queryItems?.first(where: { $0.name == "exp" })?.value,
              let seconds = TimeInterval(raw)
        else { return nil }
        return Date(timeIntervalSince1970: seconds)
    }

    func isExpiringWithin(_ margin: TimeInterval) -> Bool {
        guard let expiry = signedImageExpiry else { return false }
        return expiry.timeIntervalSinceNow <= margin
    }
}
