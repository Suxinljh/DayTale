package top.luckysuxin.daytale.feature.password

/**
 * Server-side minimum for `POST /api/settings/password` (Better Auth default),
 * mirrored so the button can gate before a round trip.
 */
const val MIN_PASSWORD = 8

/**
 * Client-side feedback for the gate form. Returns the message to show under the
 * fields, or `null` when the two inputs are ready to submit.
 */
fun passwordRuleMessage(password: String, confirmation: String): String? = when {
    confirmation.isNotEmpty() && password != confirmation -> "两次输入的新密码不一致。"
    password.isNotEmpty() && password.length < MIN_PASSWORD -> "新密码至少 $MIN_PASSWORD 位。"
    else -> null
}
