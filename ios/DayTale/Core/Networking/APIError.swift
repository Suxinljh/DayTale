import Foundation

/// Failure envelope: `{ error: { code, message, details } }` (Technical-Spec §9).
/// `details` is intentionally not decoded — nothing in V2.0 renders it.
enum APIError: LocalizedError {
    case invalidURL
    case missingFile
    case unauthorized
    case server(status: Int, code: String, message: String)
    case transport(Error)
    case decoding(Error)

    var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "请求地址无效。"
        case .missingFile:
            return "本地暂存的文件已丢失，请重新选择这张照片。"
        case .unauthorized:
            return "登录已失效，请重新登录。"
        case let .server(_, _, message):
            return message
        case .transport:
            return "网络连接失败，请检查网络后重试。"
        case .decoding:
            return "服务返回了无法识别的数据。"
        }
    }

    var isUnauthorized: Bool {
        switch self {
        case .unauthorized:
            return true
        case let .server(status, _, _):
            return status == 401
        default:
            return false
        }
    }

    /// A view that disappears mid-request cancels its task; that is not a
    /// network problem and must not surface as one.
    var isCancellation: Bool {
        guard case let .transport(error) = self,
              let urlError = error as? URLError
        else { return false }
        return urlError.code == .cancelled
    }
}
