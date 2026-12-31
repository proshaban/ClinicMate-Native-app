package com.fewpercents.clinicmate.call

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.io.File
import java.security.KeyStore
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** What survives closing the app: the login token and what the pages showed, encrypted, and the wish to be online. */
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
      if (value == null) files.execute { cache.delete() }
    }

  /** When the login's 90 days last began, by the phone's clock. */
  var renewedAt: Long
    get() = prefs.getLong("renewed", 0)
    set(value) = prefs.edit().putLong("renewed", value).apply()

  var wantsOnline: Boolean
    get() = prefs.getBoolean("online", false)
    set(value) = prefs.edit().putBoolean("online", value).apply()

  // ── What the pages showed last ────────────────────────────────────────

  private val cache = File(context.noBackupFilesDir, "pages")
  /** One at a time and in order, so that nothing is written after a logout. */
  private val files = Executors.newSingleThreadExecutor()

  fun readCache(): String? {
    if (!cache.exists()) return null
    if (System.currentTimeMillis() - cache.lastModified() !in 0..CACHE_MS) {
      files.execute { cache.delete() }
      return null
    }
    return runCatching { decrypt(cache.readText()) }.getOrNull()
  }

  fun writeCache(json: String) {
    files.execute { if (token != null) runCatching { cache.writeText(encrypt(json)) } }
  }

  // The first use of the key makes it: not twice at the same time
  @Synchronized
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
    const val CACHE_MS = 24 * 3600_000L
  }
}
