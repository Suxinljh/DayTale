package top.luckysuxin.daytale.feature.password

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PasswordRulesTest {

    @Test
    fun `empty form stays silent`() {
        assertNull(passwordRuleMessage("", ""))
    }

    @Test
    fun `short password asks for more characters`() {
        assertEquals("新密码至少 8 位。", passwordRuleMessage("1234567", ""))
    }

    @Test
    fun `mismatch wins over length`() {
        assertEquals(
            "两次输入的新密码不一致。",
            passwordRuleMessage("12345678", "12345679"),
        )
    }

    @Test
    fun `matching long password is submittable`() {
        assertNull(passwordRuleMessage("12345678", "12345678"))
    }
}
