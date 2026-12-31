package com.fewpercents.clinicmate.call

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** What survives closing the app: the login token, encrypted, and the wish to be online. */
class Session(context: Context) {
  private val prefs: SharedPreferences = context.getSharedPreferences("session", Context.MODE_PRIVATE)

  /** Read once, then kept in memory: the keystore is slow. */
  private var cached: String? = null
  private var read = false

  @get:Synchronized
  @set:Synchronized
  var token: String?
    get() {
      if (!read) {
        // Unreadable, for example after a restore on another phone: log in again
        cached = prefs.getString("token", null)?.let { runCatching { decrypt(it) }.getOrNull() }
        read = true
      }
      return cached
    }
    set(value) {
      cached = value
      read = true
      prefs.edit().apply { if (value == null) remove("token") else putString("token", encrypt(value)) }.apply()
    }

  /** When the login's 90 days last began, by the phone's clock. */
  var renewedAt: Long
    get() = prefs.getLong("renewed", 0)
    set(value) = prefs.edit().putLong("renewed", value).apply()

  var wantsOnline: Boolean
    get() = prefs.getBoolean("online", false)
    set(value) = prefs.edit().putBoolean("online", value).apply()

  private fun key(): SecretKey {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
    val spec =
        KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build()
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply { init(spec) }.generateKey()
  }

  private fun encrypt(plain: String): String {
    val cipher = Cipher.getInstance(CIPHER).apply { init(Cipher.ENCRYPT_MODE, key()) }
    return Base64.encodeToString(cipher.iv + cipher.doFinal(plain.toByteArray()), Base64.NO_WRAP)
  }

  private fun decrypt(stored: String): String {
    val raw = Base64.decode(stored, Base64.NO_WRAP)
    val cipher = Cipher.getInstance(CIPHER)
    cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, raw, 0, IV_BYTES))
    return String(cipher.doFinal(raw, IV_BYTES, raw.size - IV_BYTES))
  }

  private companion object {
    const val ALIAS = "clinicmate.session"
    const val CIPHER = "AES/GCM/NoPadding"
    const val IV_BYTES = 12
  }
}
