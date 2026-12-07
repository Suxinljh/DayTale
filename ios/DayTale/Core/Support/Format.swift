import Foundation

enum Format {
    /// `eventDate` is a user-chosen `YYYY-MM-DD` string (V1.0 §8.3) and must be
    /// rendered as-is rather than round-tripped through a timezone.
    static func eventDate(_ value: String) -> String {
        let parts = value.split(separator: "-")
        guard parts.count == 3 else { return value }
        return "\(parts[0]).\(parts[1]).\(parts[2])"
    }

    /// `ByteCountFormatter` spells zero out as "Zero KB"; the UI wants a number.
    static func bytes(_ value: Int64) -> String {
        guard value > 0 else { return "0 KB" }
        return ByteCountFormatter.string(fromByteCount: value, countStyle: .file)
    }

    /// "3 分钟前" for the backup sheet, where a fixed timestamp would make the
    /// user do the arithmetic to answer "is this current?".
    static func relative(_ date: Date) -> String {
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.unitsStyle = .short
        return formatter.localizedString(for: date, relativeTo: Date())
    }

    /// Absolute capture time for the info sheet, in the device's time zone.
    static func timestamp(_ milliseconds: Int64) -> String {
        let date = Date(timeIntervalSince1970: Double(milliseconds) / 1000)
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.dateFormat = "yyyy.MM.dd HH:mm"
        return formatter.string(from: date)
    }

    /// EXIF stores `2018:09:18 12:34:56`; show it the way the rest of the UI
    /// writes dates, and keep the time so near-identical timestamps stay apart.
    static func exifDate(_ value: String) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy:MM:dd HH:mm:ss"
        guard let date = formatter.date(from: value) else { return value }
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.dateFormat = "yyyy.MM.dd HH:mm"
        return formatter.string(from: date)
    }

    static func relative(_ milliseconds: Int64) -> String {
        let date = Date(timeIntervalSince1970: Double(milliseconds) / 1000)
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.unitsStyle = .short
        return formatter.localizedString(for: date, relativeTo: Date())
    }
}
