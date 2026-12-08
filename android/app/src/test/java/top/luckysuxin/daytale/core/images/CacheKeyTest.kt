package top.luckysuxin.daytale.core.images

import java.io.File
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class CacheKeyTest {

    private fun pipeline(account: String?) = ImagePipeline(OkHttpClient(), File("/tmp/dt-cache"))
        .apply { setAccount(account) }

    @Test
    fun `signature is not part of the identity`() {
        val pipeline = pipeline("user-1")
        val first = "https://img.luckysuxin.top/img/albums/a/thumbnails/b.jpg?exp=100&sig=aaa"
        val second = "https://img.luckysuxin.top/img/albums/a/thumbnails/b.jpg?exp=999&sig=bbb"
        assertEquals(pipeline.cacheKey(first), pipeline.cacheKey(second))
        assertEquals("user-1_img_albums_a_thumbnails_b.jpg", pipeline.cacheKey(first))
    }

    @Test
    fun `accounts never share a cache entry`() {
        val url = "https://img.luckysuxin.top/img/assets/x/originals/y.jpg"
        assertNotEquals(
            pipeline("user-1").cacheKey(url),
            pipeline("user-2").cacheKey(url),
        )
    }
}
