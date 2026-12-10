package top.luckysuxin.daytale.core.networking

import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.Headers
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody

/**
 * Thin JSON client for the Worker API, ported from `APIClient.swift`.
 *
 * Responsibilities stay deliberately small: build the request, attach the
 * bearer token, decode the envelope, translate the error table. Business rules
 * remain on the server.
 */
class ApiClient(private val baseUrl: String) {

    /** Written by [top.luckysuxin.daytale.core.auth.SessionManager] only. */
    @Volatile
    var token: String? = null

    @PublishedApi
    internal val json: Json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
        encodeDefaults = true
    }

    private val mediaType = "application/json; charset=utf-8".toMediaType()

    /** Shared by the JSON client and [top.luckysuxin.daytale.core.images.ImagePipeline]. */
    val http: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        // Resource requests get 120 s on iOS; the call timeout is the ceiling
        // that covers a slow first byte on a village connection.
        .callTimeout(120, TimeUnit.SECONDS)
        .retryOnConnectionFailure(false)
        .build()

    /**
     * Byte uploads ride a wider write window than JSON calls: a 50 MB photo over
     * mobile data can take far longer than 30 s, and the relay path is the one
     * used precisely when the network is bad.
     */
    private val uploadHttp: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(180, TimeUnit.SECONDS)
        .callTimeout(600, TimeUnit.SECONDS)
        .retryOnConnectionFailure(false)
        .build()

    // MARK: - Envelope helpers

    suspend inline fun <reified T> get(
        path: String,
        query: List<Pair<String, String>> = emptyList(),
    ): T = decodeEnvelope<T>(execute("GET", path, query, null).body).data

    /** Same call, but returns the whole envelope so `meta.nextCursor` survives. */
    suspend inline fun <reified T> getEnvelope(
        path: String,
        query: List<Pair<String, String>> = emptyList(),
    ): ApiEnvelope<T> = decodeEnvelope(execute("GET", path, query, null).body)

    suspend inline fun <reified Body, reified T> post(path: String, body: Body): T =
        decodeEnvelope<T>(execute("POST", path, emptyList(), json.encodeToString(body)).body).data

    suspend inline fun <reified Body, reified T> patch(path: String, body: Body): T =
        decodeEnvelope<T>(execute("PATCH", path, emptyList(), json.encodeToString(body)).body).data

    suspend inline fun <reified T> delete(path: String): T =
        decodeEnvelope<T>(execute("DELETE", path, emptyList(), null).body).data

    /**
     * Better Auth endpoints do not use the envelope and hand the session token
     * back in a header, so they need the raw response.
     */
    suspend fun performRaw(
        method: String,
        path: String,
        body: String? = null,
    ): RawResponse = execute(method, path, emptyList(), body)

    /**
     * Uploads a file to the Worker itself, for networks where the R2 S3 endpoint
     * the presigned PUT targets is unreachable (mainland China kills its TLS
     * handshake). The body streams from disk and carries the bearer token.
     */
    suspend fun putFile(
        path: String,
        file: File,
        contentType: String,
        query: List<Pair<String, String>> = emptyList(),
    ) = withContext(Dispatchers.IO) {
        val url = run {
            val absolute = baseUrl.trimEnd('/') + (if (path.startsWith("/")) path else "/$path")
            val parsed = absolute.toHttpUrlOrNull() ?: throw ApiException.InvalidUrl()
            parsed.newBuilder()
                .apply { query.forEach { (name, value) -> addQueryParameter(name, value) } }
                .build()
        }

        val builder = Request.Builder()
            .url(url)
            .header("Accept", "application/json")
            .put(file.asRequestBody(contentType.toMediaType()))

        token?.takeIf { it.isNotEmpty() }?.let { builder.header("Authorization", "Bearer $it") }

        val response = try {
            uploadHttp.newCall(builder.build()).execute()
        } catch (error: IOException) {
            throw ApiException.Transport(error)
        }

        response.use { result ->
            if (!result.isSuccessful) {
                throw serverError(result.body?.string().orEmpty(), result.code)
            }
            result.body?.close()
            RawResponse(body = "", status = result.code, headers = result.headers)
        }
    }

    // MARK: - Internals

    @PublishedApi
    internal inline fun <reified T> decodeEnvelope(raw: String): ApiEnvelope<T> =
        try {
            json.decodeFromString<ApiEnvelope<T>>(raw)
        } catch (error: SerializationException) {
            // The payload is truncated and debug-only: enough to see which field
            // broke without writing library contents into release logs.
            if (top.luckysuxin.daytale.BuildConfig.DEBUG) {
                android.util.Log.w("DayTaleAPI", "decode ${T::class.simpleName}: ${error.message} :: ${raw.take(160)}")
            }
            throw ApiException.Decoding(error)
        }

    @PublishedApi
    internal suspend fun execute(
        method: String,
        path: String,
        query: List<Pair<String, String>>,
        body: String?,
    ): RawResponse = withContext(Dispatchers.IO) {
        val url = run {
            val absolute = baseUrl.trimEnd('/') + (if (path.startsWith("/")) path else "/$path")
            val parsed = absolute.toHttpUrlOrNull() ?: throw ApiException.InvalidUrl()
            parsed.newBuilder()
                .apply { query.forEach { (name, value) -> addQueryParameter(name, value) } }
                .build()
        }

        val builder = Request.Builder()
            .url(url)
            .header("Accept", "application/json")

        // Better Auth's CSRF check wants a trusted Origin on every auth call and
        // OkHttp sends none. The scheme is in the Worker's trustedOrigins and a
        // browser cannot forge it.
        if (path.startsWith("/api/auth")) {
            builder.header("Origin", NATIVE_ORIGIN)
        }
        token?.takeIf { it.isNotEmpty() }?.let { builder.header("Authorization", "Bearer $it") }

        when (method) {
            "GET" -> builder.get()
            "DELETE" -> builder.delete()
            else -> builder.method(method, (body ?: "").toRequestBody(mediaType))
        }

        val response = try {
            http.newCall(builder.build()).execute()
        } catch (error: IOException) {
            throw ApiException.Transport(error)
        }

        response.use { result ->
            val payload = result.body?.string().orEmpty()
            if (!result.isSuccessful) throw serverError(payload, result.code)
            RawResponse(body = payload, status = result.code, headers = result.headers)
        }
    }

    private fun serverError(payload: String, status: Int): ApiException {
        // Better Auth's own 401s carry `{ message, code }` outside the Worker
        // envelope; the code decides the copy shown to the user.
        if (status == 401) {
            val code = runCatching {
                json.decodeFromString<AuthErrorBody>(payload).code
            }.getOrNull()
            return ApiException.Unauthorized(code)
        }
        val envelope = try {
            json.decodeFromString<ErrorEnvelope>(payload)
        } catch (_: SerializationException) {
            null
        }
        return ApiException.Server(
            status = status,
            code = envelope?.error?.code ?: "INTERNAL_ERROR",
            // A 400 from `parseBody` only says "请检查填写的内容。", which names no
            // field. Local deployments echo the zod issues; when one carries a
            // written message it is the one sentence that explains the failure.
            // Production sends an empty list on purpose, so the copy falls back.
            message = envelope?.error?.firstIssueMessage()
                ?: envelope?.error?.message
                ?: "请求失败（$status）。",
        )
    }

    companion object {
        /** Must stay in sync with `trustedOrigins` in `worker/auth/auth.ts`. */
        const val NATIVE_ORIGIN = "daytale://app"
    }
}

data class RawResponse(
    val body: String,
    val status: Int,
    val headers: Headers,
) {
    fun header(name: String): String? = headers[name]
}

@kotlinx.serialization.Serializable
private data class AuthErrorBody(
    val code: String? = null,
    val message: String? = null,
)

@kotlinx.serialization.Serializable
private data class ErrorEnvelope(val error: ErrorBody)

@kotlinx.serialization.Serializable
private data class ErrorBody(
    val code: String,
    val message: String,
    /** Zod issues from `parseBody`; the default English ones are not shown. */
    val details: List<ValidationIssue> = emptyList(),
) {
    /**
     * Only an issue whose message was written for a user qualifies — a bare
     * zod message ("Too small: expected string to have >=1 characters") would
     * be worse copy than the generic sentence it replaces.
     */
    fun firstIssueMessage(): String? = details.firstNotNullOfOrNull { issue ->
        issue.message?.takeIf { text -> text.any { it in '\u4e00'..'\u9fff' } }
    }
}

@kotlinx.serialization.Serializable
private data class ValidationIssue(val message: String? = null)
