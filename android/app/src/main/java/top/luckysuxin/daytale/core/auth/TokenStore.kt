package top.luckysuxin.daytale.core.auth

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Log
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Session token storage, the counterpart of `KeychainStore.swift`.
 *
 * The token is a bearer credential, so it never sits in plain text: an
 * AES-256-GCM key lives in the Android Keystore (non-exportable, usable without
 * user authentication — the iOS keychain uses `AfterFirstUnlock`) and only the
 * ciphertext reaches the file system.
 */
class TokenStore(context: Context) {

    private val file = File(context.filesDir, "auth/token.bin")

    fun save(token: String) {
        try {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, key())
            val encrypted = cipher.doFinal(token.toByteArray(Charsets.UTF_8))
            val iv = cipher.iv

            file.parentFile?.mkdirs()
            file.outputStream().use { out ->
                out.write(iv.size)
                out.write(iv)
                out.write(encrypted)
            }
        } catch (error: Exception) {
            // A silent failure here means the session will not survive a relaunch,
            // which looks exactly like "the login did not work".
            Log.e(TAG, "token save failed: ${error.javaClass.simpleName}")
        }
    }

    fun read(): String? {
        if (!file.exists()) return null
        return try {
            val bytes = file.readBytes()
            if (bytes.isEmpty()) return null
            val ivSize = bytes[0].toInt()
            val iv = bytes.copyOfRange(1, 1 + ivSize)
            val payload = bytes.copyOfRange(1 + ivSize, bytes.size)

            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(GCM_TAG_BITS, iv))
            String(cipher.doFinal(payload), Charsets.UTF_8)
        } catch (error: Exception) {
            // A wiped Keystore entry after a restore is not a crash: it is simply
            // no session, and the sign-in screen is the honest answer.
            Log.e(TAG, "token read failed: ${error.javaClass.simpleName}")
            null
        }
    }

    fun clear() {
        file.delete()
    }

    private fun key(): SecretKey {
        val store = KeyStore.getInstance(PROVIDER).apply { load(null) }
        (store.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.secretKey?.let { return it }

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER)
        generator.init(
            KeyGenParameterSpec.Builder(
                ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return generator.generateKey()
    }

    private companion object {
        const val TAG = "DayTaleToken"
        const val PROVIDER = "AndroidKeyStore"
        const val ALIAS = "top.luckysuxin.daytale.session"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val GCM_TAG_BITS = 128
    }
}
