import Foundation
import os

/// Better Auth REST calls made directly (the Web client uses `authClient`).
/// Only the four flows the app needs: password sign-in, OTP send, OTP verify,
/// and session restore. Sign-up is merged into OTP sign-in on the server
/// (`/sign-up/email` is disabled), so an unknown address registers on first
/// successful code (Sign PRD V1.1).
final class AuthService {
    private let client: APIClient
    private let decoder = JSONDecoder()
    private let log = Logger(subsystem: "top.luckysuxin.daytale", category: "auth")

    init(client: APIClient) {
        self.client = client
    }

    func signInWithPassword(email: String, password: String) async throws -> AuthResult {
        let body = try JSONEncoder().encode(SignInBody(email: email, password: password))
        let (data, response) = try await client.performRaw(
            "/api/auth/sign-in/email",
            method: "POST",
            body: body
        )
        return try result(from: data, response: response)
    }

    func sendEmailCode(email: String) async throws {
        let body = try JSONEncoder().encode(SendCodeBody(email: email, type: "sign-in"))
        _ = try await client.performRaw(
            "/api/auth/email-otp/send-verification-otp",
            method: "POST",
            body: body
        )
    }

    func signInWithCode(email: String, code: String) async throws -> AuthResult {
        let body = try JSONEncoder().encode(VerifyCodeBody(email: email, otp: code))
        let (data, response) = try await client.performRaw(
            "/api/auth/sign-in/email-otp",
            method: "POST",
            body: body
        )
        return try result(from: data, response: response)
    }

    /// Returns nil when the token is absent or no longer valid.
    func currentSession() async throws -> SessionPayload? {
        let (data, _) = try await client.performRaw("/api/auth/get-session")
        guard !data.isEmpty, data != Data("null".utf8) else {
            log.error("get-session returned an empty payload")
            return nil
        }
        do {
            return try decoder.decode(Optional<SessionPayload>.self, from: data)
        } catch {
            log.error("get-session decode failed: \(String(describing: error), privacy: .public)")
            throw error
        }
    }

    // MARK: - Internals

    /// The bearer plugin echoes the signed session token in `set-auth-token`
    /// whenever a session is issued; the body also carries `token` on
    /// sign-in responses, so either source is accepted.
    private func result(from data: Data, response: HTTPURLResponse) throws -> AuthResult {
        struct Body: Decodable {
            let token: String?
            let user: AuthUser?
        }
        let headerToken = response.value(forHTTPHeaderField: "set-auth-token")
        let body = try? decoder.decode(Body.self, from: data)
        // The body carries the raw session token; the header carries the signed
        // cookie value (`token.signature`). The bearer plugin signs an unsigned
        // token server-side (it never requires a signature), so the raw form is
        // the simpler, verifiable one to persist.
        let chosen = body?.token?.isEmpty == false ? body?.token : headerToken
        log.notice("sign-in token \(chosen.map(TokenShape.describe) ?? "nil", privacy: .public)")
        guard let token = chosen, !token.isEmpty else {
            throw APIError.server(
                status: response.statusCode,
                code: "UNAUTHENTICATED",
                message: "登录未完成，请重试。"
            )
        }
        return AuthResult(token: token, user: body?.user)
    }
}

private struct SignInBody: Encodable {
    let email: String
    let password: String
}

private struct SendCodeBody: Encodable {
    let email: String
    let type: String
}

private struct VerifyCodeBody: Encodable {
    let email: String
    let otp: String
}
