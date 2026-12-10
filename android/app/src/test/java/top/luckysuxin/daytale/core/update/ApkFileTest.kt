package top.luckysuxin.daytale.core.update

import java.io.File
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ApkFileTest {

    private val directory = File("/tmp/dt-update")
    private val downloader = ApkDownloader(OkHttpClient(), directory)

    private fun release(fileName: String? = null, versionName: String = "2.0.20") = AppRelease(
        versionCode = 20020,
        versionName = versionName,
        sha256 = "0",
        url = "https://daytale.luckysuxin.top/app/download/20020",
        fileName = fileName,
    )

    @Test
    fun `saves the build under the name the server publishes`() {
        val file = downloader.apk(release(fileName = "DayTale-Android-release-2.0.20.apk"))

        assertEquals("DayTale-Android-release-2.0.20.apk", file.name)
    }

    @Test
    fun `falls back to the version name when the server is older than the field`() {
        assertEquals("DayTale-Android-release-2.0.20.apk", downloader.apk(release()).name)
    }

    @Test
    fun `keeps a hostile name inside the download directory`() {
        val file = downloader.apk(release(fileName = "../../evil.apk"))

        assertEquals(directory, file.parentFile)
        assertTrue(!file.name.contains('/'))
    }
}
