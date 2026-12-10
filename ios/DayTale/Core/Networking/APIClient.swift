import Foundation

/// Thin JSON client for the Worker API.
///
/// Responsibilities kept deliberately small: build the request, attach the
/// bearer token, decode the `{ data, meta? }` envelope, and translate the
/// fixed error-code table into `APIError`. Business rules stay on the server.
final class APIClient {
    /// Must stay in sync with `trustedOrigins` in `worker/auth/auth.ts`.
    static let nativeOrigin = "daytale://app"

    private let baseURL: URL
    private let urlSession: URLSession
    private let decoder = JSONDecoder()

    /// Session token from the Better Auth bearer plugin. Written by `AppModel`.
    var token: String?

    init(baseURL: URL) {
        self.baseURL = baseURL
        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = 30
        configuration.timeoutIntervalForResource = 120
        configuration.waitsForConnectivity = false
        self.urlSession = URLSession(configuration: configuration)
    }

    // MARK: - Envelope requests

    func get<Value: Decodable>(
        _ path: String,
        query: [URLQueryItem] = []
    ) async throws -> APIEnvelope<Value> {
        let data = try await perform(path, method: "GET", query: query, body: nil)
        return try decode(data)
    }

    func post<Value: Decodable, Body: Encodable>(
        _ path: String,
        body: Body
    ) async throws -> APIEnvelope<Value> {
        let data = try await perform(
            path,
            method: "POST",
            query: [],
            body: try JSONEncoder().encode(body)
        )
        return try decode(data)
    }

    func patch<Value: Decodable, Body: Encodable>(
        _ path: String,
        body: Body
    ) async throws -> APIEnvelope<Value> {
        let data = try await perform(
            path,
            method: "PATCH",
            query: [],
            body: try JSONEncoder().encode(body)
        )
        return try decode(data)
    }

    func delete<Value: Decodable>(_ path: String) async throws -> APIEnvelope<Value> {
        let data = try await perform(path, method: "DELETE", query: [], body: nil)
        return try decode(data)
    }

    // MARK: - Raw

    /// Presigned R2 PUT. The URL is absolute and already carries the signature,
    /// so neither the base URL nor the bearer token is involved.
    func upload(
        fileURL: URL,
        to url: URL,
        contentType: String,
        onProgress: @escaping @Sendable (Double) -> Void
    ) async throws {
        var request = URLRequest(url: url)
        request.httpMethod = "PUT"
        request.setValue(contentType, forHTTPHeaderField: "Content-Type")

        // URLSession sends an empty body instead of failing when the file is
        // unreadable, which used to store 0-byte objects that only broke later
        // at `complete`. Fail here instead, where the message is actionable.
        guard FileManager.default.isReadableFile(atPath: fileURL.path) else {
            throw APIError.missingFile
        }

        do {
            // Background session: the PUT survives the app being backgrounded,
            // which is when the slowest photos actually finish (§5.4.2).
            let http = try await BackgroundUploader.shared.upload(
                fileURL: fileURL,
                to: url,
                contentType: contentType,
                onProgress: onProgress
            )
            guard (200..<300).contains(http.statusCode) else {
                throw APIError.server(status: http.statusCode, code: "UPLOAD_FAILED", message: "上传失败（\(http.statusCode)）。")
            }
        } catch let error as APIError {
            throw error
        } catch {
            throw APIError.transport(error)
        }
    }

    /// Uploads one asset's bytes, direct first.
    ///
    /// The presigned URL points at `*.r2.cloudflarestorage.com`, which mainland
    /// China networks refuse at the TLS handshake — there the direct PUT can
    /// never succeed. A failure of any kind (unreachable, expired signature,
    /// 5xx) takes the Worker relay instead: same bytes, on the API hostname, one
    /// extra request and nothing lost.
    func uploadAsset(
        assetId: String,
        variant: String,
        presignedURL: URL?,
        fileURL: URL,
        contentType: String,
        onProgress: @escaping @Sendable (Double) -> Void = { _ in }
    ) async throws {
        if let presignedURL {
            do {
                try await upload(
                    fileURL: fileURL,
                    to: presignedURL,
                    contentType: contentType,
                    onProgress: onProgress
                )
                return
            } catch {
                // The relay below turns this into either a success or the error
                // the caller actually needs to see.
            }
        }

        try await uploadViaWorker(
            assetId: assetId,
            variant: variant,
            fileURL: fileURL,
            contentType: contentType,
            onProgress: onProgress
        )
    }

    /// `PUT /api/assets/:id/content` — the byte path that does not touch R2's S3
    /// endpoint. Still a background upload, so it survives backgrounding like
    /// the direct one.
    private func uploadViaWorker(
        assetId: String,
        variant: String,
        fileURL: URL,
        contentType: String,
        onProgress: @escaping @Sendable (Double) -> Void
    ) async throws {
        var request = try makeRequest(
            "/api/assets/\(assetId)/content",
            method: "PUT",
            query: [URLQueryItem(name: "variant", value: variant)],
            body: nil
        )
        request.setValue(contentType, forHTTPHeaderField: "Content-Type")

        // URLSession sends an empty body instead of failing when the file is
        // unreadable, which would store a 0-byte object and only break later at
        // `complete`. Fail here, where the message is actionable.
        guard FileManager.default.isReadableFile(atPath: fileURL.path) else {
            throw APIError.missingFile
        }

        do {
            let http = try await BackgroundUploader.shared.upload(
                request: request,
                fileURL: fileURL,
                onProgress: onProgress
            )
            guard (200..<300).contains(http.statusCode) else {
                throw APIError.server(
                    status: http.statusCode,
                    code: "UPLOAD_FAILED",
                    message: "上传失败（\(http.statusCode)）。"
                )
            }
        } catch let error as APIError {
            throw error
        } catch {
            throw APIError.transport(error)
        }
    }

    /// Used by `AuthService`: Better Auth endpoints do not use the envelope and
    /// the session token arrives in a response header.
    func performRaw(        _ path: String,
        method: String = "GET",
        query: [URLQueryItem] = [],
        body: Data? = nil
    ) async throws -> (Data, HTTPURLResponse) {
        let request = try makeRequest(path, method: method, query: query, body: body)
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await urlSession.data(for: request)
        } catch {
            throw APIError.transport(error)
        }
        guard let http = response as? HTTPURLResponse else {
            throw APIError.transport(URLError(.badServerResponse))
        }
        guard (200..<300).contains(http.statusCode) else {
            throw serverError(from: data, status: http.statusCode)
        }
        return (data, http)
    }

    // MARK: - Internals

    private func perform(
        _ path: String,
        method: String,
        query: [URLQueryItem],
        body: Data?
    ) async throws -> Data {
        let request = try makeRequest(path, method: method, query: query, body: body)
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await urlSession.data(for: request)
        } catch {
            throw APIError.transport(error)
        }
        guard let http = response as? HTTPURLResponse else {
            throw APIError.transport(URLError(.badServerResponse))
        }
        guard (200..<300).contains(http.statusCode) else {
            throw serverError(from: data, status: http.statusCode)
        }
        return data
    }

    private func makeRequest(
        _ path: String,
        method: String,
        query: [URLQueryItem],
        body: Data?
    ) throws -> URLRequest {
        let relative = path.hasPrefix("/") ? String(path.dropFirst()) : path
        guard
            var components = URLComponents(
                url: baseURL.appendingPathComponent(relative),
                resolvingAgainstBaseURL: false
            )
        else {
            throw APIError.invalidURL
        }
        if !query.isEmpty {
            components.queryItems = query
        }
        guard let url = components.url else { throw APIError.invalidURL }

        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        // Better Auth's CSRF check requires a trusted Origin on every
        // state-changing auth call, and URLSession sends none. The scheme is in
        // the Worker's trustedOrigins; a browser cannot forge it.
        if relative.hasPrefix("api/auth") {
            request.setValue(Self.nativeOrigin, forHTTPHeaderField: "Origin")
        }
        if let token, !token.isEmpty {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        return request
    }

    private func decode<Value: Decodable>(_ data: Data) throws -> APIEnvelope<Value> {
        do {
            return try decoder.decode(APIEnvelope<Value>.self, from: data)
        } catch {
            throw APIError.decoding(error)
        }
    }

    private func serverError(from data: Data, status: Int) -> APIError {
        if status == 401 { return .unauthorized }
        struct Envelope: Decodable {
            struct Body: Decodable {
                let code: String
                let message: String
            }
            let error: Body
        }
        if let envelope = try? decoder.decode(Envelope.self, from: data) {
            return .server(status: status, code: envelope.error.code, message: envelope.error.message)
        }
        return .server(status: status, code: "INTERNAL_ERROR", message: "请求失败（\(status)）。")
    }
}

