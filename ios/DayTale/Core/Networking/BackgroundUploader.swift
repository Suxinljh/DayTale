import Foundation

/// File uploads that keep running when the app leaves the foreground (V2.0 PRD
/// §5.4.2). A background `URLSession` only accepts uploads from files — which is
/// exactly what the import queue stages — and allows one session-wide delegate,
/// so each task is bridged back to its awaiting caller by task identifier.
///
/// If the system finishes a transfer while the app is not running, nothing awaits
/// it: the queue rows are still on disk and `ImportCoordinator.resumePending()`
/// re-runs them on the next launch, where the PUT is simply repeated (same object
/// key, same bytes).
final class BackgroundUploader: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    static let shared = BackgroundUploader()

    private var session: URLSession!
    private let lock = NSLock()
    private var pending: [Int: Pending] = [:]

    private struct Pending {
        let continuation: CheckedContinuation<HTTPURLResponse, Error>
        let progress: @Sendable (Double) -> Void
    }

    private override init() {
        super.init()
        let configuration = URLSessionConfiguration.background(
            withIdentifier: "top.luckysuxin.daytale.uploads"
        )
        // Never let the system pick the timing for us: these uploads are user
        // actions, not maintenance work.
        configuration.isDiscretionary = false
        configuration.sessionSendsLaunchEvents = true
        configuration.waitsForConnectivity = true
        let queue = OperationQueue()
        queue.maxConcurrentOperationCount = 1
        session = URLSession(
            configuration: configuration,
            delegate: self,
            delegateQueue: queue
        )
    }

    func upload(
        fileURL: URL,
        to url: URL,
        contentType: String,
        onProgress: @escaping @Sendable (Double) -> Void
    ) async throws -> HTTPURLResponse {
        var request = URLRequest(url: url)
        request.httpMethod = "PUT"
        request.setValue(contentType, forHTTPHeaderField: "Content-Type")
        return try await upload(request: request, fileURL: fileURL, onProgress: onProgress)
    }

    /// The caller owns the request so the Worker relay can carry the bearer
    /// token; the transfer itself is identical to the presigned PUT.
    func upload(
        request: URLRequest,
        fileURL: URL,
        onProgress: @escaping @Sendable (Double) -> Void
    ) async throws -> HTTPURLResponse {
        return try await withCheckedThrowingContinuation { continuation in
            let task = session.uploadTask(with: request, fromFile: fileURL)
            lock.lock()
            pending[task.taskIdentifier] = Pending(
                continuation: continuation,
                progress: onProgress
            )
            lock.unlock()
            task.resume()
        }
    }

    // MARK: - URLSessionDataDelegate

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        didSendBodyData bytesSent: Int64,
        totalBytesSent: Int64,
        totalBytesExpectedToSend: Int64
    ) {
        guard totalBytesExpectedToSend > 0 else { return }
        lock.lock()
        let progress = pending[task.taskIdentifier]?.progress
        lock.unlock()
        progress?(Double(totalBytesSent) / Double(totalBytesExpectedToSend))
    }

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        didCompleteWithError error: Error?
    ) {
        lock.lock()
        let entry = pending.removeValue(forKey: task.taskIdentifier)
        lock.unlock()
        guard let entry else { return }

        if let error {
            entry.continuation.resume(throwing: error)
            return
        }
        guard let response = task.response as? HTTPURLResponse else {
            entry.continuation.resume(throwing: URLError(.badServerResponse))
            return
        }
        entry.continuation.resume(returning: response)
    }
}
