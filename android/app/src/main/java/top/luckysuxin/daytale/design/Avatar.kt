package top.luckysuxin.daytale.design

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.abs

/**
 * Avatars, drawn rather than fetched.
 *
 * A port of the `beam` variant from boring-avatars (MIT): one wrapper shape and
 * a two-eyed face, all generated from a hash of the seed, so the same account
 * always gets the same picture on every device and no network is involved. The
 * hosted `source.boringavatars.com` endpoint is gone — its certificate expired
 * in 2024 and the deployment answers 404 — so reproducing the drawing is the
 * only honest way to use the library's look.
 *
 * The geometry below is deliberately a transcription of the upstream source
 * (`avatar-beam.tsx`): the same 36-unit viewBox, the same hash and the same
 * transform order, so the output matches the reference avatars rather than
 * merely resembling them.
 */
object BeamAvatar {

    /** Five swatches sampled from the palette the user picked. */
    val Palette = listOf(
        Color(0xFFFFDD00), // 黄
        Color(0xFF7EA587), // 灰绿
        Color(0xFF999F84), // 橄榄灰
        Color(0xFFD6E68A), // 嫩绿
        Color(0xFF865298), // 紫
    )

    private const val VIEW = 36f

    /**
     * Everything [DayTaleAvatar] needs to draw one face. Values are in viewBox
     * units; the composable scales them by `px / 36`.
     */
    data class Face(
        val background: Color,
        val wrapper: Color,
        val ink: Color,
        val translateX: Float,
        val translateY: Float,
        val rotate: Float,
        val scale: Float,
        val isCircle: Boolean,
        val mouthOpen: Boolean,
        val mouthSpread: Int,
        val eyeSpread: Int,
        val faceRotate: Float,
        val faceTranslateX: Float,
        val faceTranslateY: Float,
    )

    fun face(seed: String, colors: List<Color> = Palette): Face {
        val hash = hash(seed)
        val wrapper = pick(hash, colors)
        // Upstream takes the backdrop at `hash + 13`, which can land on the
        // wrapper's own swatch — and in this five-colour palette two of them
        // (灰绿 #7EA587 / 橄榄灰 #999F84) are nearly the same brightness, so a
        // literal port turns the avatar into one flat disc. Prefer a backdrop
        // the wrapper can be seen against, and give up only if none is left.
        val wrapperLuminance = luminance(wrapper)
        val backdrop = colors
            .filter { it != wrapper && abs(luminance(it) - wrapperLuminance) >= 20f }
            .ifEmpty { colors.filter { it != wrapper } }
            .ifEmpty { colors }
        val translateX = shift(hash, 10, 1).let { if (it < 5) it + VIEW / 9f else it.toFloat() }
        val translateY = shift(hash, 10, 2).let { if (it < 5) it + VIEW / 9f else it.toFloat() }
        return Face(
            background = pick(hash + 13, backdrop),
            wrapper = wrapper,
            // Upstream switches the eyes and mouth to whichever of black/white
            // reads on the wrapper, so the face never disappears into it.
            ink = contrast(wrapper),
            translateX = translateX,
            translateY = translateY,
            rotate = shift(hash, 360).toFloat(),
            scale = 1f + shift(hash, (VIEW / 12).toInt()) / 10f,
            isCircle = even(hash, 1),
            mouthOpen = even(hash, 2),
            mouthSpread = shift(hash, 3),
            eyeSpread = shift(hash, 5),
            faceRotate = shift(hash, 10, 3).toFloat(),
            // A wrapper that already slid off-centre drags the face along with
            // half the offset; otherwise the face drifts on its own.
            faceTranslateX = if (translateX > VIEW / 6) translateX / 2f else shift(hash, 8, 1).toFloat(),
            faceTranslateY = if (translateY > VIEW / 6) translateY / 2f else shift(hash, 7, 2).toFloat(),
        )
    }

    /** JS `String.prototype.hashCode`-style 32-bit hash, then abs. */
    private fun hash(text: String): Int {
        var r = 0
        for (char in text) r = (r shl 5) - r + char.code
        return if (r == Int.MIN_VALUE) 0 else abs(r)
    }

    private fun digit(number: Int, place: Int): Int {
        var divisor = 1
        repeat(place) { divisor *= 10 }
        return (number / divisor) % 10
    }

    private fun even(number: Int, place: Int) = digit(number, place) % 2 == 0

    /** `number % range`, flipped negative when the digit at [place] is even. */
    private fun shift(number: Int, range: Int, place: Int? = null): Int {
        val magnitude = number % range
        return if (place != null && even(number, place)) -magnitude else magnitude
    }

    private fun pick(number: Int, colors: List<Color>): Color =
        colors[abs(number) % colors.size]

    /** Perceived brightness, 0–255, the same weighting upstream uses. */
    private fun luminance(color: Color): Float =
        (color.red * 255f * 299f + color.green * 255f * 587f + color.blue * 255f * 114f) / 1000f

    private fun contrast(color: Color): Color =
        if (luminance(color) >= 128f) Color.Black else Color.White
}

/**
 * The account avatar: 44dp, circular, deterministic per [seed].
 *
 * Drawn on a [Canvas] instead of an image loader because the picture is pure
 * geometry — no bitmap to decode, no request to fail, and it survives offline.
 */
@Composable
fun DayTaleAvatar(
    seed: String,
    modifier: Modifier = Modifier,
    size: Dp = 44.dp,
) {
    val face = remember(seed) { BeamAvatar.face(seed) }
    Canvas(
        modifier = modifier
            .size(size)
            .clip(CircleShape),
    ) {
        val unit = this.size.minDimension / 36f
        val center = Offset(this.size.width / 2f, this.size.height / 2f)
        val full = Size(unit * 36f, unit * 36f)

        drawRect(color = face.background, size = this.size)

        // translate → rotate → scale, the order the SVG lists them in, so the
        // wrapper lands where the reference avatar puts it.
        withTransform({
            translate(face.translateX * unit, face.translateY * unit)
            rotate(face.rotate, center)
            scale(face.scale, face.scale, Offset.Zero)
        }) {
            drawRoundRect(
                color = face.wrapper,
                topLeft = Offset.Zero,
                size = full,
                cornerRadius = CornerRadius(if (face.isCircle) 36f * unit else 6f * unit),
            )
        }

        withTransform({
            translate(face.faceTranslateX * unit, face.faceTranslateY * unit)
            rotate(face.faceRotate, center)
        }) {
            drawMouth(face, unit)
            drawEye(face, unit, left = true)
            drawEye(face, unit, left = false)
        }
    }
}

/** Open mouth is a stroked smile; closed is a filled half-ellipse. */
private fun DrawScope.drawMouth(face: BeamAvatar.Face, unit: Float) {
    val y = (19f + face.mouthSpread) * unit
    if (face.mouthOpen) {
        val path = Path().apply {
            moveTo(15f * unit, y)
            cubicTo(17f * unit, y + unit, 19f * unit, y + unit, 21f * unit, y)
        }
        drawPath(
            path = path,
            color = face.ink,
            style = Stroke(width = unit, cap = StrokeCap.Round),
        )
    } else {
        // Upstream asks for `a1,0.75` between points ten units apart; the SVG
        // spec grows radii that cannot span the chord, which makes this a
        // half-ellipse 10 wide and 3.75 tall. Compose's arcTo does not grow
        // them, so the ellipse is written out directly — two quarter arcs with
        // the standard 0.5523 handle.
        val rx = 5f * unit
        val ry = 3.75f * unit
        val k = 0.5523f
        val path = Path().apply {
            moveTo(13f * unit, y)
            cubicTo(13f * unit, y + ry * k, 18f * unit - rx * k, y + ry, 18f * unit, y + ry)
            cubicTo(18f * unit + rx * k, y + ry, 23f * unit, y + ry * k, 23f * unit, y)
            close()
        }
        drawPath(path = path, color = face.ink)
    }
}

private fun DrawScope.drawEye(face: BeamAvatar.Face, unit: Float, left: Boolean) {
    val x = if (left) 14f - face.eyeSpread else 20f + face.eyeSpread
    drawRoundRect(
        color = face.ink,
        topLeft = Offset(x * unit, 14f * unit),
        size = Size(1.5f * unit, 2f * unit),
        cornerRadius = CornerRadius(unit),
    )
}
