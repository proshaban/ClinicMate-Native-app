package com.fewpercents.clinicmate.call

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.ContactsContract.PhoneLookup
import java.util.concurrent.Executors

/** The names this phone's contacts have for callers. They stay on the phone. For the main thread. */
class SavedNames(private val context: Context) {
  private val main = Handler(Looper.getMainLooper())
  private val worker = Executors.newSingleThreadExecutor()

  /** [found] is called only when the number is saved. Reading can take a moment, so a call never waits for it. */
  fun find(phone: String, found: (String) -> Unit) {
    if (context.checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) return
    worker.execute {
      val name = runCatching { look(if (phone.length == 10) "+91$phone" else phone) }.getOrNull()
      if (!name.isNullOrBlank()) main.post { found(name) }
    }
  }

  private fun look(number: String): String? {
    val uri = Uri.withAppendedPath(PhoneLookup.CONTENT_FILTER_URI, Uri.encode(number))
    return context.contentResolver.query(uri, arrayOf(PhoneLookup.DISPLAY_NAME), null, null, null)?.use {
      if (it.moveToFirst()) it.getString(0) else null
    }
  }
}
