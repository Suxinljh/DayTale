import SwiftUI

/// Avatars, drawn rather than fetched.
///
/// A port of the `beam` variant from boring-avatars (MIT) and of the Android
/// `BeamAvatar`: one wrapper shape and a two-eyed face, both generated from a
/// hash of the seed, so the same account always gets the same picture on every
/// device and no network is involved. The hosted `source.boringavatars.com`
/// endpoint is gone — its certificate expired in 2024 and the deployment
/// answers 404 — so reproducing the drawing is the only honest way to use the
/// library's look.
///
/// The geometry is a transcription of the upstream source (`avatar-beam.tsx`):
/// the same 36-unit viewBox, the same hash and the same transform order, which
/// is also what keeps the picture identical to the Android client's.
enum BeamAvatar {

    /// One palette entry. The components are kept alongside the colour so the
    /// backdrop and the face ink can be chosen without resolving a `Color`.
    struct Swatch: Equatable {
        let red: Double
        let green: Double
        let blue: Double

        /// Built from the same 8-bit literal the Android tokens use, so the two
        /// clients cannot drift apart by a rounding error.
        init(_ hex: UInt32) {
            red = Double((hex >> 16) & 0xFF) / 255
            green = Double((hex >> 8) & 0xFF) / 255
            blue = Double(hex & 0xFF) / 255
        }

        var color: Color { Color(red: red, green: green, blue: blue) }

        /// Perceived brightness, 0–255, the weighting upstream uses.
        var luminance: Double {
            (red * 255 * 299 + green * 255 * 587 + blue * 255 * 114) / 1000
        }
    }

    /// Five swatches sampled from the palette the user picked.
    static let palette: [Swatch] = [
        Swatch(0xFFDD00), // 黄
        Swatch(0x7EA587), // 灰绿
        Swatch(0x999F84), // 橄榄灰
        Swatch(0xD6E68A), // 嫩绿
        Swatch(0x865298), // 紫
    ]

    private static let view = 36.0

    /// Everything `DayTaleAvatar` needs to draw one face. Values are in viewBox
    /// units; the view scales them by `points / 36`.
    struct Face: Equatable {
        let background: Swatch
        let wrapper: Swatch
        let ink: Color
        let translateX: Double
        let translateY: Double
        let rotate: Double
        let scale: Double
        let isCircle: Bool
        let mouthOpen: Bool
        let mouthSpread: Int
        let eyeSpread: Int
        let faceRotate: Double
        let faceTranslateX: Double
        let faceTranslateY: Double
    }

    static func face(_ seed: String, palette: [Swatch] = BeamAvatar.palette) -> Face {
        let hash = hash(seed)
        let wrapper = pick(hash, palette)
        // Upstream takes the backdrop at `hash + 13`, which can land on the
        // wrapper's own swatch — and in this five-colour palette two of them
        // (灰绿 / 橄榄灰) are nearly the same brightness, so a literal port
        // turns the avatar into one flat disc. Prefer a backdrop the wrapper
        // can be seen against, and give up only if none is left.
        let backdrop = palette.filter {
            $0 != wrapper && abs($0.luminance - wrapper.luminance) >= 20
        }
        let readable = backdrop.isEmpty ? palette.filter { $0 != wrapper } : backdrop
        let shiftX = shift(hash, 10, 1)
        let shiftY = shift(hash, 10, 2)
        let translateX = shiftX < 5 ? Double(shiftX) + view / 9 : Double(shiftX)
        let translateY = shiftY < 5 ? Double(shiftY) + view / 9 : Double(shiftY)
        return Face(
            background: pick(hash + 13, readable.isEmpty ? palette : readable),
            wrapper: wrapper,
            // Upstream switches the eyes and mouth to whichever of black/white
            // reads on the wrapper, so the face never disappears into it.
            ink: wrapper.luminance >= 128 ? .black : .white,
            translateX: translateX,
            translateY: translateY,
            rotate: Double(shift(hash, 360)),
            scale: 1 + Double(shift(hash, Int(view / 12))) / 10,
            isCircle: even(hash, 1),
            mouthOpen: even(hash, 2),
            mouthSpread: shift(hash, 3),
            eyeSpread: shift(hash, 5),
            faceRotate: Double(shift(hash, 10, 3)),
            // A wrapper that already slid off-centre drags the face along with
            // half the offset; otherwise the face drifts on its own.
            faceTranslateX: translateX > view / 6
                ? translateX / 2
                : Double(shift(hash, 8, 1)),
            faceTranslateY: translateY > view / 6
                ? translateY / 2
                : Double(shift(hash, 7, 2))
        )
    }

    /// JS `String.prototype.hashCode`-style 32-bit hash, then abs.
    private static func hash(_ text: String) -> Int {
        var r: Int32 = 0
        for unit in text.utf16 {
            r = (r &<< 5) &- r &+ Int32(unit)
        }
        // `abs(Int32.min)` traps in Swift; upstream's JS abs keeps 2^31.
        return r == .min ? 0 : Int(abs(r))
    }

    private static func digit(_ number: Int, _ place: Int) -> Int {
        var divisor = 1
        for _ in 0..<place { divisor *= 10 }
        return (number / divisor) % 10
    }

    private static func even(_ number: Int, _ place: Int) -> Bool {
        digit(number, place) % 2 == 0
    }

    /// `number % range`, flipped negative when the digit at `place` is even.
    private static func shift(_ number: Int, _ range: Int, _ place: Int? = nil) -> Int {
        let magnitude = number % range
        if let place, even(number, place) { return -magnitude }
        return magnitude
    }

    private static func pick(_ number: Int, _ colors: [Swatch]) -> Swatch {
        colors[abs(number) % colors.count]
    }
}

/// The account avatar: 44pt, circular, deterministic per `seed`.
///
/// Drawn on a `Canvas` instead of going through an image view because the
/// picture is pure geometry — no bitmap to decode, no request to fail, and it
/// survives offline.
struct DayTaleAvatar: View {
    let seed: String
    var size: CGFloat = 44

    var body: some View {
        Canvas { context, canvas in
            let unit = min(canvas.width, canvas.height) / 36
            let face = BeamAvatar.face(seed)
            let center = CGPoint(x: canvas.width / 2, y: canvas.height / 2)

            context.fill(
                Path(CGRect(origin: .zero, size: canvas)),
                with: .color(face.background.color)
            )

            // translate → rotate → scale, the order the SVG lists them in, so
            // the wrapper lands where the reference avatar puts it.
            var wrapper = context
            wrapper.translateBy(x: face.translateX * unit, y: face.translateY * unit)
            wrapper.rotate(around: center, degrees: face.rotate)
            wrapper.scaleBy(x: face.scale, y: face.scale)

            let side = 36 * unit
            wrapper.fill(
                Path(
                    roundedRect: CGRect(x: 0, y: 0, width: side, height: side),
                    cornerRadius: face.isCircle ? side / 2 : 6 * unit
                ),
                with: .color(face.wrapper.color)
            )

            var features = context
            features.translateBy(
                x: face.faceTranslateX * unit,
                y: face.faceTranslateY * unit
            )
            features.rotate(around: center, degrees: face.faceRotate)
            drawMouth(face, in: features, unit: unit)
            drawEye(face, in: features, unit: unit, left: true)
            drawEye(face, in: features, unit: unit, left: false)
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        // Decorative: the name sits next to it, so VoiceOver should not stop on
        // a picture that says nothing the label does not.
        .accessibilityHidden(true)
    }

    /// Open mouth is a stroked smile; closed is a filled half-ellipse.
    private func drawMouth(
        _ face: BeamAvatar.Face,
        in context: GraphicsContext,
        unit: CGFloat
    ) {
        let y = (19 + CGFloat(face.mouthSpread)) * unit
        if face.mouthOpen {
            var path = Path()
            path.move(to: CGPoint(x: 15 * unit, y: y))
            path.addCurve(
                to: CGPoint(x: 21 * unit, y: y),
                control1: CGPoint(x: 17 * unit, y: y + unit),
                control2: CGPoint(x: 19 * unit, y: y + unit)
            )
            context.stroke(
                path,
                with: .color(face.ink),
                style: StrokeStyle(lineWidth: unit, lineCap: .round)
            )
        } else {
            // Upstream writes `a1,0.75` between points ten units apart, and the
            // SVG spec grows radii that cannot span the chord — the arc really
            // is a half-ellipse 10 wide and 3.75 tall. Two cubics with the
            // standard 0.5523 handle stand in for it, since Path has no
            // elliptical arc.
            let rx = 5 * unit
            let ry = 3.75 * unit
            let k = 0.5523
            var path = Path()
            path.move(to: CGPoint(x: 13 * unit, y: y))
            path.addCurve(
                to: CGPoint(x: 18 * unit, y: y + ry),
                control1: CGPoint(x: 13 * unit, y: y + ry * k),
                control2: CGPoint(x: 18 * unit - rx * k, y: y + ry)
            )
            path.addCurve(
                to: CGPoint(x: 23 * unit, y: y),
                control1: CGPoint(x: 18 * unit + rx * k, y: y + ry),
                control2: CGPoint(x: 23 * unit, y: y + ry * k)
            )
            path.closeSubpath()
            context.fill(path, with: .color(face.ink))
        }
    }

    private func drawEye(
        _ face: BeamAvatar.Face,
        in context: GraphicsContext,
        unit: CGFloat,
        left: Bool
    ) {
        let x = left ? 14 - CGFloat(face.eyeSpread) : 20 + CGFloat(face.eyeSpread)
        let rect = CGRect(x: x * unit, y: 14 * unit, width: 1.5 * unit, height: 2 * unit)
        context.fill(
            Path(roundedRect: rect, cornerRadius: unit),
            with: .color(face.ink)
        )
    }
}

private extension GraphicsContext {
    /// Rotate about `pivot` rather than the context origin, which is what the
    /// SVG's `rotate(a cx cy)` means.
    mutating func rotate(around pivot: CGPoint, degrees: Double) {
        translateBy(x: pivot.x, y: pivot.y)
        rotate(by: .degrees(degrees))
        translateBy(x: -pivot.x, y: -pivot.y)
    }
}
