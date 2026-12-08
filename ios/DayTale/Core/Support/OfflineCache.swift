import Foundation
import SwiftUI

/// Last successful list payloads on disk, so a cold network shows what the user
/// last saw instead of an error screen (V2.0 PRD §7 离线浏览).
///
/// Only metadata is cached — images already have their own disk cache — and every
/// read reports when the snapshot was taken so the UI can say it is stale.
enum OfflineCache {
    private static var directory: URL {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("DayTaleOffline", isDirectory: true)
    }

    static func save<T: Encodable>(_ value: T, for key: String) {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .millisecondsSince1970
        guard let data = try? encoder.encode(value) else { return }
        try? FileManager.default.createDirectory(
            at: directory,
            withIntermediateDirectories: true
        )
        try? data.write(to: fileURL(key), options: .atomic)
    }

    static func load<T: Decodable>(_ type: T.Type, for key: String) -> (T, Date)? {
        let url = fileURL(key)
        guard let data = try? Data(contentsOf: url) else { return nil }
        let values = try? url.resourceValues(forKeys: [.contentModificationDateKey])
        let modified = values?.contentModificationDate ?? Date()
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .millisecondsSince1970
        guard let value = try? decoder.decode(T.self, from: data) else { return nil }
        return (value, modified)
    }

    static func clear() {
        try? FileManager.default.removeItem(at: directory)
    }

    private static func fileURL(_ key: String) -> URL {
        directory.appendingPathComponent(key).appendingPathExtension("json")
    }
}

/// Shown above stale content; hidden as soon as a request succeeds again.
struct OfflineBanner: View {
    let savedAt: Date

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "wifi.slash")
                .font(.text(.caption))
            Text("离线 · 显示 \(Format.timestamp(Int64(savedAt.timeIntervalSince1970 * 1000))) 的数据")
                .font(.text(.caption))
        }
        .foregroundStyle(Theme.muted)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 8)
        .padding(.horizontal, 12)
        .background(Theme.raised)
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
    }
}
