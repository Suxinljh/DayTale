package top.luckysuxin.daytale.core.support

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NicknameTest {

    @Test
    fun sameAccountAlwaysGetsTheSameNickname() {
        // The name is part of the account's identity on screen; a new pick on
        // every launch would read as a bug, not as a nickname.
        repeat(50) { index ->
            val id = "user-$index"
            assertEquals(Nickname.of(id), Nickname.of(id))
        }
    }

    @Test
    fun nicknameIsAReadableLength() {
        repeat(500) { index ->
            val name = Nickname.of("acc_$index")
            assertTrue("blank nickname for acc_$index", name.isNotBlank())
            assertTrue("too long: $name", name.length <= 10)
            assertTrue("too short: $name", name.length >= 2)
        }
    }

    @Test
    fun differentAccountsDoNotShareOneName() {
        val names = (0 until 300).map { Nickname.of("user-$it") }.toSet()
        assertTrue("only ${names.size} distinct names", names.size > 200)
    }
}
