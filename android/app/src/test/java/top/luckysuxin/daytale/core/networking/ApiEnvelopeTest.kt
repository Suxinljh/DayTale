package top.luckysuxin.daytale.core.networking

import kotlinx.serialization.Serializable
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ApiEnvelopeTest {

    private val json = Json { ignoreUnknownKeys = true }

    @Test
    fun `decodes data with meta and ignores unknown fields`() {
        val raw = """{"data":{"value":"x","extra":1},"meta":{"nextCursor":"c1"}}"""
        val envelope = json.decodeFromString<ApiEnvelope<Sample>>(raw)
        assertEquals("x", envelope.data.value)
        assertEquals("c1", envelope.meta?.nextCursor)
        assertNull(envelope.meta?.totals)
    }

    @Test
    fun `meta is nullable`() {
        val envelope = json.decodeFromString<ApiEnvelope<Sample>>("""{"data":{"value":"y"}}""")
        assertNull(envelope.meta)
    }

    @Test
    fun `unauthorized flag only covers the 401 branch`() {
        assertTrue(ApiException.Unauthorized().isUnauthorized)
        assertFalse(ApiException.Server(404, "NOT_FOUND", "missing").isUnauthorized)
    }

    @Test
    fun `401 with a credential code gets actionable copy`() {
        assertEquals(
            "邮箱或密码不正确。",
            ApiException.Unauthorized("INVALID_EMAIL_OR_PASSWORD").message,
        )
        assertEquals("验证码不正确或已过期。", ApiException.Unauthorized("INVALID_OTP").message)
    }

    @Test
    fun `bare 401 means the session expired`() {
        assertEquals("登录已失效，请重新登录。", ApiException.Unauthorized().message)
    }

    @Test
    fun `server error keeps the envelope code`() {
        val error = ApiException.Server(409, "CONFLICT", "duplicate")
        assertEquals("CONFLICT", error.code)
        assertEquals("duplicate", error.message)
    }
}

@Serializable
private data class Sample(val value: String)
