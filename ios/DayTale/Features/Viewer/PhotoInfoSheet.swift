import ImageIO
import SwiftUI
import UIKit

/// What the viewer can tell about a photo: the asset row (size, dimensions,
/// capture time) plus whatever EXIF still lives inside the original bytes.
struct PhotoInfo: Hashable {
    var filename: String
    var format: String
    var byteSize: Int64
    var dimensions: String?
    var capturedAt: String?
    var device: String?
    var lens: String?
    var location: String?

    static func read(_ asset: PhotoAsset, data: Data?) -> PhotoInfo {
        var info = PhotoInfo(
            filename: asset.filename,
            format: asset.mimeType,
            byteSize: asset.size,
            dimensions: dimensions(width: asset.width, height: asset.height),
            capturedAt: asset.takenAt.map(Format.timestamp),
            device: nil,
            lens: nil,
            location: nil
        )
        guard
            let data,
            let source = CGImageSourceCreateWithData(data as CFData, nil),
            let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
        else { return info }

        let exif = properties[kCGImagePropertyExifDictionary] as? [CFString: Any]
        let tiff = properties[kCGImagePropertyTIFFDictionary] as? [CFString: Any]

        if let make = tiff?[kCGImagePropertyTIFFMake] as? String,
           let model = tiff?[kCGImagePropertyTIFFModel] as? String {
            // `Make` is often repeated at the head of `Model` ("Apple iPhone 17 Pro").
            info.device = model.hasPrefix(make) ? model : "\(make) \(model)"
        } else if let model = tiff?[kCGImagePropertyTIFFModel] as? String {
            info.device = model
        }

        info.lens = exif?[kCGImagePropertyExifLensModel] as? String

        if let original = exif?[kCGImagePropertyExifDateTimeOriginal] as? String {
            info.capturedAt = Format.exifDate(original)
        }

        if let gps = properties[kCGImagePropertyGPSDictionary] as? [CFString: Any],
           let latitude = gps[kCGImagePropertyGPSLatitude] as? Double,
           let longitude = gps[kCGImagePropertyGPSLongitude] as? Double {
            let latRef = gps[kCGImagePropertyGPSLatitudeRef] as? String ?? "N"
            let lonRef = gps[kCGImagePropertyGPSLongitudeRef] as? String ?? "E"
            info.location = String(
                format: "%.5f°%@, %.5f°%@",
                latitude,
                latRef,
                longitude,
                lonRef
            )
        }
        return info
    }

    private static func dimensions(width: Int?, height: Int?) -> String? {
        guard let width, let height else { return nil }
        return "\(width) × \(height)"
    }
}

/// Bottom sheet with the metadata the photo carries; long text wraps instead of
/// truncating because filenames are the only way to tell similar shots apart.
///
/// `info` is optional on purpose. The sheet is presented the instant the button
/// is tapped, and a sheet whose content is an empty `if let` renders as a blank
/// full-height page — the payload arrives a beat later. A frame that is always
/// there, filling in when it can, is the only version that never shows a void.
struct PhotoInfoSheet: View {
    let info: PhotoInfo?
    let isLoading: Bool

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack {
                Text("照片信息")
                    .font(.display(.title3))
                    .foregroundStyle(Theme.ink)
                Spacer()
                Button {
                    dismiss()
                } label: {
                    Image(systemName: "xmark")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Theme.muted)
                        .padding(8)
                }
                .accessibilityLabel("关闭")
            }

            if let info {
                VStack(spacing: 12) {
                    row("文件名", info.filename, monospaced: false)
                    row("格式", info.format)
                    row("大小", Format.bytes(info.byteSize))
                    if let dimensions = info.dimensions {
                        row("尺寸", dimensions)
                    }
                    row("拍摄时间", info.capturedAt ?? "未记录")
                    row("设备", info.device ?? "未记录")
                    if let lens = info.lens {
                        row("镜头", lens)
                    }
                    if let location = info.location {
                        row("位置", location, monospaced: false)
                    }
                }
            } else {
                HStack(spacing: 8) {
                    ProgressView()
                        .tint(Theme.muted)
                    Text("正在读取照片信息…")
                        .font(.caption)
                        .foregroundStyle(Theme.muted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }

            if isLoading, info != nil {
                Text("正在读取原始照片的信息…")
                    .font(.caption)
                    .foregroundStyle(Theme.muted)
            }

            Spacer(minLength: 0)
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.paper)
    }

    private func row(_ label: String, _ value: String, monospaced: Bool = true) -> some View {
        HStack(alignment: .top) {
            Text(label)
                .font(.footnote)
                .foregroundStyle(Theme.muted)
                .frame(width: 64, alignment: .leading)
            Text(value)
                .font(monospaced ? .footnote.monospacedDigit() : .footnote)
                .foregroundStyle(Theme.ink)
                .textSelection(.enabled)
            Spacer(minLength: 0)
        }
    }
}
