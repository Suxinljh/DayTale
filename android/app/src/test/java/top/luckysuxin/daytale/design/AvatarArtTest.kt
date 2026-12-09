package top.luckysuxin.daytale.design

import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AvatarArtTest {

    private val palette = BeamAvatar.Palette

    @Test
    fun sameSeedDrawsTheSameFace() {
        // The avatar stands in for a photo; it cannot change between launches.
        repeat(40) { index ->
            val seed = "account-$index"
            assertEquals(BeamAvatar.face(seed), BeamAvatar.face(seed))
        }
    }

    @Test
    fun everyColourComesFromThePalette() {
        repeat(200) { index ->
            val face = BeamAvatar.face("acc_$index")
            assertTrue("背景不在色板里", face.background in palette)
            assertTrue("外框不在色板里", face.wrapper in palette)
            assertTrue("背景和外框重合", face.background != face.wrapper)
            assertTrue("五官只能是黑白", face.ink == Color.Black || face.ink == Color.White)
        }
    }

    @Test
    fun geometryStaysInsideTheViewBox() {
        repeat(200) { index ->
            val face = BeamAvatar.face("id-$index")
            assertTrue("scale ${face.scale}", face.scale in 1f..1.3f)
            assertTrue("rotate ${face.rotate}", face.rotate > -360f && face.rotate < 360f)
            assertTrue("eyeSpread ${face.eyeSpread}", face.eyeSpread in -4..4)
            assertTrue("mouthSpread ${face.mouthSpread}", face.mouthSpread in -2..2)
            assertTrue("translateX ${face.translateX}", face.translateX > -36f && face.translateX < 36f)
        }
    }

    @Test
    fun emptySeedStillDraws() {
        val face = BeamAvatar.face("")
        assertTrue(face.background in palette)
    }
}
