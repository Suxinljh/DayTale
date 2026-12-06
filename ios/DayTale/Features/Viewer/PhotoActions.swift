import Photos
import SwiftUI
import UIKit

/// The system share sheet, wrapped for SwiftUI. Shares a real file so the
/// receiving app gets the original bytes and the filename the photo has in
/// DayTale, not a re-encoded copy.
struct ShareSheet: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

enum PhotoExportError: LocalizedError {
    case noData
    case denied
    case failed(String)

    var errorDescription: String? {
        switch self {
        case .noData: return "原图还没有下载完成，请稍后再试。"
        case .denied: return "没有相册写入权限，可在系统设置里允许后重试。"
        case let .failed(message): return message
        }
    }
}

enum PhotoExport {
    /// Writes the bytes into the temp directory so the share sheet can hand over
    /// a file with the right name and extension (R2 keys hide both).
    static func temporaryFile(_ data: Data, filename: String) throws -> URL {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("DayTaleShare", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let url = directory.appendingPathComponent(filename)
        try data.write(to: url, options: .atomic)
        return url
    }

    /// Adds to the library, never reading it — the app only holds 添加 permission
    /// (PRD §3.3).
    static func saveToLibrary(_ data: Data, filename: String) async throws {
        let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard status == .authorized || status == .limited else {
            throw PhotoExportError.denied
        }
        try await PHPhotoLibrary.shared().performChanges {
            let request = PHAssetCreationRequest.forAsset()
            request.addResource(with: .photo, data: data, options: .none)
        }
    }
}
