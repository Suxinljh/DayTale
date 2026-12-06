import Foundation
import os
import Security

/// Session token storage. The token is a bearer credential, so it lives in the
/// Keychain — never in UserDefaults or a plain file (V2.0 PRD §6.1).
final class KeychainStore {
    private let service = "top.luckysuxin.daytale"
    private let account = "session-token"
    private let log = Logger(subsystem: "top.luckysuxin.daytale", category: "keychain")

    func save(_ token: String) {
        let data = Data(token.utf8)
        let base: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(base as CFDictionary)

        var attributes = base
        attributes[kSecValueData as String] = data
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        let status = SecItemAdd(attributes as CFDictionary, nil)
        if status != errSecSuccess {
            // A silent failure here means the session cannot survive a relaunch,
            // which looks exactly like "the login did not work".
            log.error("keychain save failed: \(status, privacy: .public)")
        } else {
            log.notice("keychain saved \(TokenShape.describe(token), privacy: .public)")
        }
    }

    func read() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status != errSecSuccess, status != errSecItemNotFound {
            log.error("keychain read failed: \(status, privacy: .public)")
        }
        guard status == errSecSuccess, let data = item as? Data else { return nil }
        guard let token = String(data: data, encoding: .utf8) else { return nil }
        log.notice("keychain read \(TokenShape.describe(token), privacy: .public)")
        return token
    }

    func delete() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
    }
}

/// Token diagnostics that never print the credential itself: the bearer plugin
/// wants `token.signature`, so a missing dot or a percent-encoded value is the
/// usual reason a stored session stops being accepted.
enum TokenShape {
    static func describe(_ token: String) -> String {
        "len=\(token.count) dot=\(token.contains(".")) pct=\(token.contains("%"))"
    }
}
