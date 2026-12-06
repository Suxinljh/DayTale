import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// Everything the upload pipeline needs for one photo, produced entirely on
/// device (V2.0 iOS PRD §4.1). Conversion never scales the image down: the
/// server's byte and pixel limits stay authoritative.
struct ImportedPhoto {
    let originalData: Data
    let mimeType: String
    let pixelWidth: Int
    let pixelHeight: Int
    let thumbnailData: Data?
    let thumbnailWidth: Int
    let thumbnailHeight: Int
    /// `DateTimeOriginal` from the source EXIF, used only to pre-fill the moment
    /// date (§4.3.2). Nil when the metadata is missing or unreadable.
    let capturedAt: Date?
}

enum ImportError: LocalizedError {
    case unsupportedType(String)
    case unreadable

    var errorDescription: String? {
        switch self {
        case .unsupportedType(let type):
            return "不支持的格式（\(type)），请选择 JPEG、PNG、WebP 或 HEIC 照片。"
        case .unreadable:
            return "这张照片无法读取，可能文件已损坏。"
        }
    }
}

/// HEIC → JPEG conversion with metadata preserved (§4.2 / §4.3), plus a JPEG
/// thumbnail (§4.4). JPEG / PNG / WebP pass through byte-for-byte: re-encoding
/// them would only lose quality without gaining anything.
enum ImageNormalizer {
    static let conversionQuality: CGFloat = 0.9
    static let thumbnailQuality: CGFloat = 0.8
    static let thumbnailMaxPixelSize: CGFloat = 1600

    private static let passthroughTypes: Set<String> = [
        UTType.jpeg.identifier,
        UTType.png.identifier,
        UTType.webP.identifier,
    ]

    /// Mirrors `ALLOWED_IMAGE_MIME_TYPES` in `shared/schemas/asset.ts`.
    static let allowedMimeTypes: Set<String> = [
        "image/jpeg", "image/png", "image/webp", "image/avif", "image/heic", "image/heif",
    ]

    static func prepare(data: Data, filename: String) throws -> ImportedPhoto {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              CGImageSourceGetCount(source) > 0
        else { throw ImportError.unreadable }

        let sourceType = CGImageSourceGetType(source) as String? ?? ""
        let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
        let capturedAt = captureDate(from: properties)

        // JPEG / PNG / WebP are uploaded byte-for-byte: re-encoding would only
        // lose quality, and their EXIF already survives as-is (§4.2). Everything
        // else — HEIC above all — is converted, which is also where the EXIF
        // orientation gets baked into the pixels (§4.3).
        let passesThrough = passthroughTypes.contains(sourceType)

        let bytes: Data
        let mimeType: String
        let pixelWidth: Int
        let pixelHeight: Int

        if passesThrough {
            guard let width = properties?[kCGImagePropertyPixelWidth] as? Int,
                  let height = properties?[kCGImagePropertyPixelHeight] as? Int
            else { throw ImportError.unreadable }
            bytes = data
            // `CGImageSourceGetType` is a UTI (`public.jpeg`); the API validates
            // against MIME types (`image/jpeg`), so the two must not be confused.
            mimeType = UTType(sourceType)?.preferredMIMEType ?? sourceType
            // Reported for layout, so a rotated photo reports how it will be seen.
            (pixelWidth, pixelHeight) = orientedSize(
                width: width,
                height: height,
                orientation: orientation(from: properties)
            )
        } else {
            guard UTType(sourceType) != nil else {
                throw ImportError.unsupportedType(sourceType.isEmpty ? "unknown" : sourceType)
            }
            let upright = try uprightImage(from: source, properties: properties)
            let metadata = metadataCopy(from: source, upright: upright)
            bytes = try encode(upright, metadata: metadata, quality: conversionQuality)
            mimeType = UTType.jpeg.preferredMIMEType ?? "image/jpeg"
            pixelWidth = upright.width
            pixelHeight = upright.height
        }

        let thumbnail = makeThumbnail(from: source, properties: properties)

        // Fail here, with a readable reason, rather than letting the API reject
        // the declaration later with a generic validation message.
        guard Self.allowedMimeTypes.contains(mimeType) else {
            throw ImportError.unsupportedType(mimeType)
        }

        return ImportedPhoto(
            originalData: bytes,
            mimeType: mimeType,
            pixelWidth: pixelWidth,
            pixelHeight: pixelHeight,
            thumbnailData: thumbnail?.data,
            thumbnailWidth: thumbnail?.width ?? 0,
            thumbnailHeight: thumbnail?.height ?? 0,
            capturedAt: capturedAt
        )
    }

    /// Cheap EXIF-only probe, used to pre-fill the moment date before the user
    /// commits to importing (§4.3.2). Never decodes pixels.
    static func captureDate(in data: Data) -> Date? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
        else { return nil }
        return captureDate(from: properties)
    }

    /// The photo's own name, with the extension matching what will be uploaded.
    static func uploadFilename(_ filename: String, mimeType: String) -> String {
        let base = (filename as NSString).deletingPathExtension
        let ext: String
        switch mimeType {
        case "image/png": ext = "png"
        case "image/webp": ext = "webp"
        default: ext = "jpg"
        }
        return "\(base.isEmpty ? "photo" : base).\(ext)"
    }

    // MARK: - Decode

    /// `CreateThumbnailAtIndex` with a transform is the only ImageIO path that
    /// returns upright pixels at full resolution: max pixel size is set to the
    /// long edge, so nothing is downsized but orientation is applied.
    private static func uprightImage(
        from source: CGImageSource,
        properties: [CFString: Any]?
    ) throws -> CGImage {
        let rawWidth = (properties?[kCGImagePropertyPixelWidth] as? Int) ?? 0
        let rawHeight = (properties?[kCGImagePropertyPixelHeight] as? Int) ?? 0
        let longEdge = max(rawWidth, rawHeight)
        guard longEdge > 0 else { throw ImportError.unreadable }

        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: longEdge,
            kCGImageSourceShouldCacheImmediately: true,
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
        else { throw ImportError.unreadable }
        return image
    }

    // MARK: - Metadata

    /// Copies the full source metadata and then corrects the two fields that the
    /// conversion invalidates: the pixels are already upright, so orientation
    /// becomes 1, and the dimensions may have swapped.
    private static func metadataCopy(from source: CGImageSource, upright: CGImage) -> CGImageMetadata? {
        guard let original = CGImageSourceCopyMetadataAtIndex(source, 0, nil),
              let mutable = CGImageMetadataCreateMutableCopy(original)
        else { return nil }

        setInteger(1, path: "tiff:Orientation", in: mutable)
        setInteger(1, path: "exif:Orientation", in: mutable)
        setInteger(upright.width, path: "tiff:ImageWidth", in: mutable)
        setInteger(upright.height, path: "tiff:ImageLength", in: mutable)
        setInteger(upright.width, path: "exif:PixelXDimension", in: mutable)
        setInteger(upright.height, path: "exif:PixelYDimension", in: mutable)
        return mutable
    }

    private static func setInteger(_ value: Int, path: String, in metadata: CGMutableImageMetadata) {
        CGImageMetadataSetValueWithPath(metadata, nil, path as CFString, NSNumber(value: value))
    }

    // MARK: - Encode

    private static func encode(_ image: CGImage, metadata: CGImageMetadata?, quality: CGFloat) throws -> Data {
        let output = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(
            output as CFMutableData,
            UTType.jpeg.identifier as CFString,
            1,
            nil
        ) else { throw ImportError.unreadable }

        let properties: [CFString: Any] = [
            kCGImageDestinationLossyCompressionQuality: quality,
        ]
        // `AddImage` silently drops `kCGImageDestinationMetadata`; attaching the
        // metadata is only honoured through `AddImageAndMetadata`.
        if let metadata {
            CGImageDestinationAddImageAndMetadata(destination, image, metadata, properties as CFDictionary)
        } else {
            CGImageDestinationAddImage(destination, image, properties as CFDictionary)
        }

        guard CGImageDestinationFinalize(destination) else { throw ImportError.unreadable }
        return output as Data
    }

    /// Thumbnails carry no metadata: the gallery only needs pixels, and dropping
    /// EXIF there keeps GPS out of the small, cacheable copy (§4.4.3).
    private static func makeThumbnail(
        from source: CGImageSource,
        properties: [CFString: Any]?
    ) -> (data: Data, width: Int, height: Int)? {
        let rawWidth = (properties?[kCGImagePropertyPixelWidth] as? Int) ?? 0
        let rawHeight = (properties?[kCGImagePropertyPixelHeight] as? Int) ?? 0
        let longEdge = max(rawWidth, rawHeight)
        let maxPixel = min(CGFloat(longEdge), thumbnailMaxPixelSize)
        guard maxPixel > 0 else { return nil }

        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixel,
            kCGImageSourceShouldCacheImmediately: true,
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              let data = try? encode(image, metadata: nil, quality: thumbnailQuality)
        else { return nil }
        return (data, image.width, image.height)
    }

    // MARK: - EXIF helpers

    private static func orientation(from properties: [CFString: Any]?) -> Int {
        (properties?[kCGImagePropertyOrientation] as? Int) ?? 1
    }

    private static func orientedSize(width: Int, height: Int, orientation: Int) -> (Int, Int) {
        orientation >= 5 ? (height, width) : (width, height)
    }

    private static func captureDate(from properties: [CFString: Any]?) -> Date? {
        guard let exif = properties?[kCGImagePropertyExifDictionary] as? [CFString: Any],
              let raw = exif[kCGImagePropertyExifDateTimeOriginal] as? String
        else { return nil }

        // EXIF stores wall-clock time plus a separate offset. Parsing has to use
        // that offset as the formatter's zone: parsing in the device zone and
        // then shifting again applies the offset twice.
        let offset = exif[kCGImagePropertyExifOffsetTimeOriginal] as? String
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy:MM:dd HH:mm:ss"
        if let offset, let seconds = seconds(fromOffset: offset) {
            formatter.timeZone = TimeZone(secondsFromGMT: seconds)
        }
        return formatter.date(from: raw)
    }

    /// `+08:00` → 28800. Missing offset means the shot was taken in the device's
    /// own zone, which is what a bare local timestamp already represents.
    private static func seconds(fromOffset offset: String) -> Int? {
        let parts = offset.split(separator: ":")
        guard parts.count == 2, let hours = Int(parts[0]), let minutes = Int(parts[1]) else {
            return nil
        }
        let sign = hours < 0 ? -1 : 1
        return sign * (abs(hours) * 3600 + minutes * 60)
    }
}
