package com.ruxi.core.network.security

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.first
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

private val Context.secretDataStore by preferencesDataStore(name = "ruxi_secrets")

/**
 * API Key 存储：AndroidKeyStore 中的不可导出 AES-256-GCM 主密钥包裹明文，
 * 密文（IV + ciphertext）落 DataStore。
 *
 * 不使用 EncryptedSharedPreferences：该类自 Jetpack Security 1.1.0-alpha07 起已废弃。
 */
class SecretStore(private val context: Context) {

    suspend fun put(alias: String, plaintext: String) {
        val payload = encrypt(plaintext)
        context.secretDataStore.edit { prefs ->
            prefs[stringPreferencesKey(alias)] = payload
        }
    }

    suspend fun get(alias: String): String? {
        val stored = context.secretDataStore.data.first()[stringPreferencesKey(alias)] ?: return null
        return runCatching { decrypt(stored) }.getOrNull()
    }

    suspend fun remove(alias: String) {
        context.secretDataStore.edit { prefs ->
            prefs.remove(stringPreferencesKey(alias))
        }
    }

    private fun encrypt(plaintext: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, masterKey())
        val ciphertext = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        return buildString {
            append(Base64.encodeToString(cipher.iv, Base64.NO_WRAP))
            append(':')
            append(Base64.encodeToString(ciphertext, Base64.NO_WRAP))
        }
    }

    private fun decrypt(payload: String): String {
        val separator = payload.indexOf(':')
        require(separator > 0) { "malformed payload" }
        val iv = Base64.decode(payload.substring(0, separator), Base64.NO_WRAP)
        val ciphertext = Base64.decode(payload.substring(separator + 1), Base64.NO_WRAP)

        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, masterKey(), GCMParameterSpec(128, iv))
        return String(cipher.doFinal(ciphertext), Charsets.UTF_8)
    }

    private fun masterKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        (keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return generator.generateKey()
    }

    private companion object {
        const val ANDROID_KEYSTORE = "AndroidKeyStore"
        const val KEY_ALIAS = "ruxi_master_key"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
    }
}
