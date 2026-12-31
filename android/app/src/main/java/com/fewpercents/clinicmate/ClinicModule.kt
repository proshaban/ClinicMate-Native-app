package com.fewpercents.clinicmate

import android.annotation.SuppressLint
import android.app.NotificationManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.fewpercents.clinicmate.call.Backend
import com.fewpercents.clinicmate.call.CallCenter
import com.fewpercents.clinicmate.call.RecordingPlayer
import com.fewpercents.clinicmate.call.TestCall
import kotlin.concurrent.thread
import org.json.JSONArray
import org.json.JSONObject

/** What the pages in React Native need from Android. The other half is src/native/NativeClinic.ts. */
class ClinicModule(private val context: ReactApplicationContext) : NativeClinicSpec(context) {
  private val main = Handler(Looper.getMainLooper())
  private var unwatch: (() -> Unit)? = null
  private val test = TestCall(context) { if (context.hasActiveReactInstance()) emitOnTest(it) }
  private val player = RecordingPlayer { if (context.hasActiveReactInstance()) emitOnPlayer(it) }

  override fun getName() = NAME

  override fun invalidate() {
    main.post {
      unwatch?.invoke()
      test.stop()
      player.stop()
    }
    super.invalidate()
  }

  // ── Login ─────────────────────────────────────────────────────────────

  override fun getApiUrl() = Backend.url

  override fun getToken(): String? = CallCenter.session.token

  override fun setToken(token: String?) {
    if (token == null) main.post { CallCenter.signOut() } else main.post { CallCenter.signedIn(token) }
  }

  override fun getCache(): String? = CallCenter.session.readCache()

  override fun setCache(json: String) = CallCenter.session.writeCache(json)

  // ── Calls ─────────────────────────────────────────────────────────────

  override fun getCalls() = CallCenter.asJson()

  override fun watchCalls() {
    main.post {
      unwatch?.invoke()
      unwatch = CallCenter.watch { emitOnCalls(CallCenter.asJson(it)) }
    }
  }

  override fun goOnline() {
    main.post { CallCenter.goOnline() }
  }

  override fun goOffline() {
    main.post { CallCenter.goOffline() }
  }

  override fun dial(clientId: String, patientId: String?) {
    main.post { CallCenter.dial(clientId, patientId) }
  }

  override fun dialNumber(phone: String) {
    main.post { CallCenter.dialNumber(phone) }
  }

  override fun getContacts(promise: Promise) {
    // Reading thousands of them takes a moment
    thread {
      val people = JSONArray()
      runCatching {
        val columns = arrayOf(Phone.DISPLAY_NAME, Phone.NUMBER)
        context.contentResolver.query(Phone.CONTENT_URI, columns, null, null, "${Phone.DISPLAY_NAME} COLLATE NOCASE")?.use {
          while (it.moveToNext()) {
            val number = it.getString(1) ?: continue
            people.put(JSONObject().put("name", it.getString(0) ?: number).put("phone", number))
          }
        }
      }
      promise.resolve(people.toString())
    }
  }

  override fun openCallScreen() {
    main.post { CallCenter.openCallScreen() }
  }

  override fun toast(text: String) = CallCenter.notice(text)

  // ── What the phone must allow ─────────────────────────────────────────

  override fun getSetup(): String {
    val notifications = context.getSystemService(NotificationManager::class.java)
    return JSONObject()
        .put("fullScreen", Build.VERSION.SDK_INT < 34 || notifications.canUseFullScreenIntent())
        .put("battery", context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName))
        .put("maker", Build.MANUFACTURER)
        .toString()
  }

  @SuppressLint("BatteryLife") // a phone that sleeps misses calls
  override fun openSetting(which: String) {
    val app = Uri.parse("package:${context.packageName}")
    val details = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app)
    val wanted =
        when (which) {
          "fullScreen" -> if (Build.VERSION.SDK_INT >= 34) Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, app) else details
          "battery" -> Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, app)
          else -> details
        }
    // Not every phone has every settings page
    for (intent in listOf(wanted, details)) {
      if (runCatching { context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess) return
    }
  }

  // ── Test call and recordings ──────────────────────────────────────────

  override fun startTest(ticket: String) {
    main.post { test.start(ticket) }
  }

  override fun stopTest() {
    main.post { test.stop() }
  }

  override fun playRecording(callId: String) {
    main.post { player.play(callId) }
  }

  override fun pauseRecording() {
    main.post { player.pause() }
  }

  override fun seekRecording(seconds: Double) {
    main.post { player.seek(seconds) }
  }

  override fun stopRecording() {
    main.post { player.stop() }
  }

  companion object {
    const val NAME = "NativeClinic"
  }
}
