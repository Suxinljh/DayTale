package top.luckysuxin.daytale.core.networking

/**
 * The failure surface, kept in step with `ios/DayTale/Core/Networking/APIError.swift`.
 *
 * The server's fixed error-code table decides the message whenever one is
 * available; the local cases only cover failures the server never sees.
 */
sealed class ApiException(message: String, cause: Throwable? = null) : Exception(message, cause) {
    class InvalidUrl : ApiException("请求地址无效。")

    /**
     * 401. Better Auth answers a failed credential check with its own
     * `{ message, code }` body rather than the Worker envelope, so the code is
     * kept to pick a message the user can act on. Without one it means the
     * stored session no longer maps to a live one.
     */
    class Unauthorized(val code: String? = null) : ApiException(unauthorizedMessage(code))

    class Server(
        val status: Int,
        val code: String,
        message: String,
    ) : ApiException(message)

    class Transport(cause: Throwable) : ApiException("网络连接失败，请检查网络后重试。", cause)

    class Decoding(cause: Throwable) : ApiException("服务返回了无法识别的数据。", cause)

    val isUnauthorized: Boolean
        get() = this is Unauthorized || (this is Server && status == 401)
}

/**
 * Better Auth's 401 codes, translated. Anything else falls back to "session
 * expired" because that is what a bare 401 means everywhere else in the API.
 */
private fun unauthorizedMessage(code: String?): String = when (code) {
    "INVALID_EMAIL_OR_PASSWORD", "INVALID_CREDENTIALS", "USER_NOT_FOUND" -> "邮箱或密码不正确。"
    "INVALID_OTP", "OTP_EXPIRED", "INVALID_EMAIL_OTP" -> "验证码不正确或已过期。"
    else -> "登录已失效，请重新登录。"
}
