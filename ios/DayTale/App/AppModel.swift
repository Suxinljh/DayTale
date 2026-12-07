import Foundation
import Observation
import SwiftData
import SwiftUI
import os

/// App-wide auth and dependency container. The only place that owns the bearer
/// token lifetime; views never touch the Keychain directly.
@MainActor
@Observable
final class AppModel {
    enum Phase: Equatable {
        case loading
        case signedOut
        case signedIn(AuthUser)
    }

    let client: APIClient
    private let auth: AuthService
    private let keychain = KeychainStore()
    private let log = Logger(subsystem: "top.luckysuxin.daytale", category: "app")
    /// Owns the persistent upload queue for the whole session.
    let importCoordinator: ImportCoordinator
    /// Owns local moments and their photo references (PRD §4). The upload queue
    /// above only serves backups now.
    let momentStore: MomentStore
    /// Uploads a local moment on request (PRD §5.1). Shares the moment store's
    /// context so the two see the same records without a merge step.
    let backupCoordinator: BackupCoordinator
    /// Reports local moments whose cloud twin was deleted elsewhere (PRD §4.3-5).
    let driftAuditor: DriftAuditor
    /// Drains the unbacked backlog in the background (PRD §5.10). Off is a
    /// setting, not the default: a journal that never leaves the phone is a trap.
    let autoBackup: AutoBackupEngine
    /// Bumped whenever an import publishes, so lists know to refetch.
    private(set) var libraryRevision = 0

    private(set) var phase: Phase = .loading
    /// Nil until `/api/settings/security` answers. False means the account has no
    /// password yet, which blocks sign-out and deletion (deletion plan §6.1).
    private(set) var passwordSet: Bool?
    /// Account default for the moment gallery (`grid` / `timeline`, PRD §7.2).
    /// The per-visit toggle never writes back to this value.
    private(set) var photoLayout: String = "grid"

    init(baseURL: URL = AppConfig.baseURL) {
        let client = APIClient(baseURL: baseURL)
        self.client = client
        self.auth = AuthService(client: client)
        let container = ImportStore.container()
        self.importCoordinator = ImportCoordinator(
            client: client,
            context: ModelContext(container)
        )
        let libraryContext = ModelContext(container)
        let store = MomentStore(context: libraryContext)
        self.momentStore = store
        self.backupCoordinator = BackupCoordinator(client: client, context: libraryContext)
        self.backupCoordinator.onWrite = { [weak store] in store?.touch() }
        self.driftAuditor = DriftAuditor(client: client, store: store)
        let engine = AutoBackupEngine(store: store, coordinator: backupCoordinator)
        self.autoBackup = engine
        // Every user-level write is a chance that something new needs backing up.
        store.onPersist = { [weak engine] in
            Task { await engine?.pump() }
        }
        self.importCoordinator.onLibraryChanged = { [weak self] in
            self?.libraryRevision += 1
        }
        // A queue paused by the Wi-Fi-only switch continues by itself once the
        // path qualifies again (§5.4).
        NetworkMonitor.shared.onChange = { [weak self] allowed in
            guard allowed, let self else { return }
            Task { await self.importCoordinator.resumePending() }
            Task { await self.autoBackup.pump() }
        }
        NetworkMonitor.shared.start()
    }

    /// Re-reads whether the signed-in account has a password credential. Called
    /// on sign-in, on launch and after the password sheet completes.
    func refreshPasswordState() async {
        guard case .signedIn = phase else {
            passwordSet = nil
            return
        }
        if let state: APIEnvelope<PasswordState> = try? await client.get(
            "/api/settings/security"
        ) {
            passwordSet = state.data.passwordSet
        }
    }

    /// Reads the account preference the moment gallery falls back to. Called on
    /// sign-in; a stale value only means the wrong default for one visit.
    func refreshPreferences() async {
        guard case .signedIn = phase else { return }
        struct Preferences: Decodable { let photoLayout: String }
        if let envelope: APIEnvelope<Preferences> = try? await client.get("/api/settings") {
            photoLayout = envelope.data.photoLayout
        }
    }

    /// Lets a screen announce that library data changed outside the import queue
    /// (editing, deleting), so cached lists refetch.
    func notifyLibraryChanged() {
        libraryRevision += 1
    }

    // MARK: - Lifecycle

    /// Restores a Keychain token on launch and validates it against
    /// `/api/auth/get-session`. An invalid token is dropped, not retried.
    func bootstrap() async {
        guard let token = keychain.read(), !token.isEmpty else {
            log.notice("bootstrap: no stored token")
            phase = .signedOut
            return
        }
        client.token = token
        do {
            if let session = try await auth.currentSession(), let user = session.user {
                log.notice("bootstrap: session restored")
                enter(user)
            } else {
                // The stored token no longer maps to a live session.
                log.notice("bootstrap: stored token rejected")
                signOut()
            }
        } catch {
            // Offline launch: keep the token so the next launch can retry, but
            // the UI needs a session to render, so show the sign-in screen.
            log.error("bootstrap: session check failed \(error.localizedDescription, privacy: .public)")
            phase = .signedOut
        }
    }

    // MARK: - Auth actions

    func signIn(email: String, password: String) async throws {
        let result = try await auth.signInWithPassword(email: email, password: password)
        try await complete(result, email: email)
    }

    func requestCode(email: String) async throws {
        try await auth.sendEmailCode(email: email)
    }

    func signIn(email: String, code: String) async throws {
        let result = try await auth.signInWithCode(email: email, code: code)
        try await complete(result, email: email)
    }

    func signOut() {
        keychain.delete()
        client.token = nil
        ImagePipeline.shared.reset()
        AccessURLStore.shared.reset(with: nil)
        OfflineCache.clear()
        passwordSet = nil
        phase = .signedOut
    }

    /// Deletes the account on the server, then removes every local trace.
    ///
    /// The server revokes sessions before it answers, so a failed local cleanup
    /// can never be retried with this token — the upload queue is purged first,
    /// then the usual sign-out sweep runs (deletion plan §6.2).
    func deleteAccount(password: String) async throws {
        struct Body: Encodable {
            let confirmation: String
            let password: String
        }
        struct Acknowledgement: Decodable {
            let requestedAt: Int64
            let status: String
        }

        let _: APIEnvelope<Acknowledgement> = try await client.post(
            "/api/account/delete",
            body: Body(confirmation: "注销账号", password: password)
        )

        importCoordinator.purgeAll()
        signOut()
    }

    // MARK: - Internals

    private func complete(_ result: AuthResult, email: String) async throws {
        keychain.save(result.token)
        client.token = result.token

        if let user = result.user {
            enter(user)
            return
        }
        if let session = try? await auth.currentSession(), let user = session.user {
            enter(user)
            return
        }
        // The token exists but the profile could not be read; rather than show
        // a half-empty account, keep the user signed out.
        keychain.delete()
        client.token = nil
        throw APIError.server(
            status: 401,
            code: "UNAUTHENTICATED",
            message: "无法读取账号信息，请重新登录。"
        )
    }

    private func enter(_ user: AuthUser) {
        ImagePipeline.shared.accountId = user.id
        // Signed URLs are object-scoped bearer tokens: minting them requires
        // the session, and the cache dies with the account (PRD §8.5).
        AccessURLStore.shared.reset(with: client)
        phase = .signedIn(user)
        // Photo uploads may have been cut off by a kill or a logout; the queue
        // picks them up as soon as a session exists again (§5.2.4). The backup
        // engine starts only after the token is set, or it would 401 quietly.
        Task {
            await refreshPasswordState()
            await refreshPreferences()
            await importCoordinator.resumePending()
            await autoBackup.pump()
        }
    }
}

enum AppConfig {
    /// `DayTaleAPIBaseURL` can be overridden in Info.plist for device testing
    /// against a LAN address. Without an override a debug build talks to
    /// `pnpm dev` on the Mac, while a release build must talk to production —
    /// otherwise the archived app would point at localhost.
    static var baseURL: URL {
        if let raw = Bundle.main.object(forInfoDictionaryKey: "DayTaleAPIBaseURL") as? String,
           let url = URL(string: raw) {
            return url
        }
        #if DEBUG
        return URL(string: "http://localhost:5173")!
        #else
        return URL(string: "https://daytale.luckysuxin.top")!
        #endif
    }

    /// The legal pages are served by the web app, so the app links to the same
    /// text App Review reads at the privacy policy URL.
    static func legalURL(_ path: String) -> URL {
        baseURL.appendingPathComponent(path)
    }
}
