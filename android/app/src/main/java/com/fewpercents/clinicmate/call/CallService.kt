package com.fewpercents.clinicmate.call

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.fewpercents.clinicmate.MainActivity
import com.fewpercents.clinicmate.R

/** Keeps the app alive while a call rings or goes on, and shows it as a notification. */
class CallService : Service() {
  private var unwatch: (() -> Unit)? = null
  private var talking = false

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    val manager = getSystemService(NotificationManager::class.java)
    manager.createNotificationChannel(
        NotificationChannel(ONLINE, "Current call", NotificationManager.IMPORTANCE_LOW).apply {
          description = "Shown while a call rings or goes on"
          setShowBadge(false)
        }
    )
    manager.createNotificationChannel(
        NotificationChannel(INCOMING, "Incoming calls", NotificationManager.IMPORTANCE_HIGH).apply {
          setSound(null, null) // the app rings itself, for as long as the call does
          enableVibration(false)
          lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
    )
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val callId = intent?.getStringExtra(CALL_ID)
    when (intent?.action) {
      DECLINE -> callId?.let(CallCenter::decline)
      TRANSFER -> callId?.let(CallCenter::transfer)
      HANG_UP -> CallCenter.hangup()
      TALK -> talking = true
      REFRESH -> talking = CallCenter.state.call != null
    }
    if (!enterForeground()) {
      stopSelf()
      return START_NOT_STICKY
    }
    up = true
    // Android ended the app in the middle of a call, and starts it again
    if (intent == null) CallCenter.wake()
    if (!CallCenter.busy) {
      up = false
      stopSelf()
      return START_NOT_STICKY
    }
    if (unwatch == null) unwatch = CallCenter.watch(::show)
    return if (CallCenter.state.call != null) START_STICKY else START_NOT_STICKY
  }

  private fun enterForeground(): Boolean {
    var types = 0
    if (Build.VERSION.SDK_INT >= 29) {
      types = ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL
      val mayListen = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
      if (Build.VERSION.SDK_INT >= 30 && talking && mayListen) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
    }
    val note = main(CallCenter.state)
    return try {
      ServiceCompat.startForeground(this, MAIN_ID, note, types)
      true
    } catch (e: Exception) {
      Log.w(TAG, "Not allowed in the foreground", e)
      // At least without the microphone, so that the connection stays
      runCatching {
            if (Build.VERSION.SDK_INT >= 29) {
              ServiceCompat.startForeground(this, MAIN_ID, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL)
            }
          }
          .isSuccess && Build.VERSION.SDK_INT >= 29
    }
  }

  override fun onDestroy() {
    unwatch?.invoke()
    unwatch = null
    up = false
    getSystemService(NotificationManager::class.java).run {
      cancel(RING_ID)
      cancel(MAIN_ID)
    }
    super.onDestroy()
  }

  // ── Notifications ─────────────────────────────────────────────────────

  private fun show(state: State) {
    val manager = getSystemService(NotificationManager::class.java)
    manager.notify(MAIN_ID, main(state))
    val ring = state.rings.firstOrNull()
    if (ring == null || state.call != null) manager.cancel(RING_ID) else manager.notify(RING_ID, incoming(ring))
  }

  private fun main(state: State): Notification {
    val call = state.call
    val builder =
        NotificationCompat.Builder(this, ONLINE)
            .setSmallIcon(R.drawable.ic_call)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
    if (call == null) {
      return builder
          .setContentTitle(if (state.rings.isEmpty()) "Checking for a call…" else "Incoming call")
          .setContentIntent(activity(MainActivity::class.java, null, null))
          .build()
    }
    if (call.connected) {
      builder.setUsesChronometer(true).setShowWhen(true)
      builder.setWhen(System.currentTimeMillis() - (SystemClock.elapsedRealtime() - call.since))
    }
    return builder
        .setCategory(NotificationCompat.CATEGORY_CALL)
        .setContentText(if (state.status == Status.RECONNECTING) "Connection lost, trying again…" else if (call.connected) "On a call" else call.waitingText())
        .setContentIntent(activity(CallActivity::class.java, null, null))
        .setStyle(NotificationCompat.CallStyle.forOngoingCall(person(call.other), service(HANG_UP, null)))
        .build()
  }

  private fun incoming(ring: Other): Notification {
    val open = activity(CallActivity::class.java, null, ring.callId)
    val builder =
        NotificationCompat.Builder(this, INCOMING)
            .setSmallIcon(R.drawable.ic_call)
            .setContentText(ring.phone?.let(::showPhone) ?: "Number hidden")
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setContentIntent(open)
            // The whole screen when the phone is locked
            .setFullScreenIntent(open, true)
            .setStyle(
                NotificationCompat.CallStyle.forIncomingCall(
                    person(ring),
                    service(DECLINE, ring.callId),
                    activity(CallActivity::class.java, CallActivity.ACCEPT, ring.callId),
                )
            )
    if (ring.aiAnswers) builder.addAction(R.drawable.ic_ai, "To AI", service(TRANSFER, ring.callId))
    return builder.build()
  }

  private fun person(other: Other) = Person.Builder().setName(other.title).setImportant(true).build()

  /** The action and the call make each of them one of its own. */
  private fun activity(screen: Class<*>, action: String?, callId: String?): PendingIntent {
    val intent =
        Intent(this, screen)
            .setAction(action ?: "open")
            .putExtra(CALL_ID, callId)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
    return PendingIntent.getActivity(this, callId.hashCode(), intent, FLAGS)
  }

  private fun service(action: String, callId: String?): PendingIntent =
      PendingIntent.getService(
          this,
          callId.hashCode(),
          Intent(this, CallService::class.java).setAction(action).putExtra(CALL_ID, callId),
          FLAGS,
      )

  companion object {
    const val CALL_ID = "callId"
    private const val TAG = "ClinicMateService"
    private const val ONLINE = "online"
    private const val INCOMING = "incoming"
    private const val MAIN_ID = 1
    private const val RING_ID = 2
    private const val DECLINE = "decline"
    private const val TRANSFER = "transfer"
    private const val HANG_UP = "hangup"
    private const val REFRESH = "refresh"
    private const val TALK = "talk"
    private const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE

    /** In the foreground, as Android demands before the service may be stopped. */
    private var up = false

    /** Android allows it while the app is on screen, and for a moment after a push message. */
    fun start(context: Context, action: String = REFRESH) {
      if (up) return
      runCatching { ContextCompat.startForegroundService(context, Intent(context, CallService::class.java).setAction(action)) }
          .onFailure { Log.w(TAG, "Not started", it) }
    }

    /** Before a talk, the service also asks for the microphone; afterwards it gives it back. */
    fun refresh(context: Context, accepting: Boolean = false) {
      val action = if (accepting) TALK else REFRESH
      if (!up) return start(context, action)
      runCatching { context.startService(Intent(context, CallService::class.java).setAction(action)) }
    }

    /** One that is just starting ends itself. */
    fun stop(context: Context) {
      if (!up) return
      up = false
      context.stopService(Intent(context, CallService::class.java))
    }
  }
}
