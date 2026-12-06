import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

// Builds the golden fixture: a Display P3 JPEG carrying the EXIF fields the PRD
// requires preserving, with Orientation 6 so the conversion has to rotate.
// run.sh turns it into HEIC with sips, mirroring what an iPhone produces.

guard CommandLine.arguments.count > 1 else {
    fatalError("usage: make-fixture <output-dir>")
}
let directory = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let url = directory.appendingPathComponent("fixture.jpg")

let width = 1200
let height = 800
let space = CGColorSpace(name: CGColorSpace.displayP3)!
let context = CGContext(
    data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
    space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
)!
context.setFillColor(CGColor(red: 0.9, green: 0.4, blue: 0.2, alpha: 1))
context.fill(CGRect(x: 0, y: 0, width: width / 2, height: height))
context.setFillColor(CGColor(red: 0.1, green: 0.5, blue: 0.8, alpha: 1))
context.fill(CGRect(x: width / 2, y: 0, width: width / 2, height: height))
let image = context.makeImage()!

let destination = CGImageDestinationCreateWithURL(
    url as CFURL, UTType.jpeg.identifier as CFString, 1, nil
)!

let properties: [CFString: Any] = [
    kCGImagePropertyOrientation: 6,
    kCGImagePropertyTIFFDictionary: [
        kCGImagePropertyTIFFMake: "Apple",
        kCGImagePropertyTIFFModel: "iPhone 17 Pro",
    ],
    kCGImagePropertyExifDictionary: [
        kCGImagePropertyExifDateTimeOriginal: "2026:12:05 14:30:00",
        kCGImagePropertyExifOffsetTimeOriginal: "+08:00",
        kCGImagePropertyExifFNumber: 1.78,
        kCGImagePropertyExifExposureTime: 0.008,
        kCGImagePropertyExifISOSpeedRatings: [64],
        kCGImagePropertyExifLensModel: "iPhone 17 Pro back camera 6.765mm f/1.78",
    ],
    kCGImagePropertyGPSDictionary: [
        kCGImagePropertyGPSLatitude: 31.2304,
        kCGImagePropertyGPSLatitudeRef: "N",
        kCGImagePropertyGPSLongitude: 121.4737,
        kCGImagePropertyGPSLongitudeRef: "E",
        kCGImagePropertyGPSAltitude: 12.5,
    ],
]

CGImageDestinationAddImage(destination, image, properties as CFDictionary)
guard CGImageDestinationFinalize(destination) else {
    fatalError("fixture write failed")
}
print("fixture \(width)x\(height) written to \(url.path)")
