import CoreGraphics
import Foundation
import ImageIO

guard CommandLine.arguments.count > 1 else {
    fatalError("usage: check <fixture.heic>")
}
let fixture = URL(fileURLWithPath: CommandLine.arguments[1])
let data = try Data(contentsOf: fixture)
let imported = try ImageNormalizer.prepare(data: data, filename: "IMG_0001.HEIC")
print("mime=\(imported.mimeType) \(imported.pixelWidth)x\(imported.pixelHeight) bytes=\(imported.originalData.count)")
print("thumb=\(imported.thumbnailData?.count ?? 0) \(imported.thumbnailWidth)x\(imported.thumbnailHeight)")
print("capturedAt=\(imported.capturedAt.map { ISO8601DateFormatter().string(from: $0) } ?? "nil")")

let outURL = fixture.deletingLastPathComponent().appendingPathComponent("out.jpg")
try imported.originalData.write(to: outURL)
let src = CGImageSourceCreateWithURL(outURL as CFURL, nil)!
let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any] ?? [:]

var fails: [String] = []
func check(_ label: String, _ ok: Bool, _ detail: String) {
  print("\(ok ? "OK  " : "FAIL") \(label) — \(detail)")
  if !ok { fails.append(label) }
}
check("mime jpeg", imported.mimeType == "public.jpeg", imported.mimeType)
check("pixels upright", imported.pixelWidth == 800 && imported.pixelHeight == 1200, "\(imported.pixelWidth)x\(imported.pixelHeight)")
check("orientation 1", (props[kCGImagePropertyOrientation] as? Int) == 1, "\(props[kCGImagePropertyOrientation] ?? "nil")")
let exif = props[kCGImagePropertyExifDictionary] as? [CFString: Any] ?? [:]
check("DateTimeOriginal", (exif[kCGImagePropertyExifDateTimeOriginal] as? String) == "2026:12:05 14:30:00", "\(exif[kCGImagePropertyExifDateTimeOriginal] ?? "nil")")
check("OffsetTimeOriginal", (exif[kCGImagePropertyExifOffsetTimeOriginal] as? String) == "+08:00", "\(exif[kCGImagePropertyExifOffsetTimeOriginal] ?? "nil")")
check("FNumber", (exif[kCGImagePropertyExifFNumber] as? Double).map { abs($0 - 1.78) < 0.01 } ?? false, "\(exif[kCGImagePropertyExifFNumber] ?? "nil")")
check("LensModel", (exif[kCGImagePropertyExifLensModel] as? String)?.contains("6.765mm") == true, "\(exif[kCGImagePropertyExifLensModel] ?? "nil")")
let gps = props[kCGImagePropertyGPSDictionary] as? [CFString: Any] ?? [:]
check("GPS latitude", (gps[kCGImagePropertyGPSLatitude] as? Double).map { abs($0 - 31.2304) < 0.0001 } ?? false, "\(gps[kCGImagePropertyGPSLatitude] ?? "nil")")
check("GPS longitude", (gps[kCGImagePropertyGPSLongitude] as? Double).map { abs($0 - 121.4737) < 0.0001 } ?? false, "\(gps[kCGImagePropertyGPSLongitude] ?? "nil")")
let tiff = props[kCGImagePropertyTIFFDictionary] as? [CFString: Any] ?? [:]
check("TIFF Make", (tiff[kCGImagePropertyTIFFMake] as? String) == "Apple", "\(tiff[kCGImagePropertyTIFFMake] ?? "nil")")
check("TIFF Model", (tiff[kCGImagePropertyTIFFModel] as? String) == "iPhone 17 Pro", "\(tiff[kCGImagePropertyTIFFModel] ?? "nil")")
check("thumbnail <=1600", imported.thumbnailData != nil && max(imported.thumbnailWidth, imported.thumbnailHeight) <= 1600, "\(imported.thumbnailWidth)x\(imported.thumbnailHeight)")
check("capturedAt", imported.capturedAt != nil, "\(imported.capturedAt.map { "\($0)" } ?? "nil")")
print("colorModel=\(props[kCGImagePropertyColorModel] ?? "nil") profile=\(props[kCGImagePropertyProfileName] ?? "nil")")
print(fails.isEmpty ? "ALL PASS" : "FAILURES: \(fails.joined(separator: ", "))")
exit(fails.isEmpty ? 0 : 1)
