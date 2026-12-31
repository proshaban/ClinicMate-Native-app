package com.fewpercents.clinicmate.call

import android.os.Handler
import android.os.Looper
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/** Firebase wakes the app when a call comes in, also when it is closed. */
class PushService : FirebaseMessagingService() {
  private val main = Handler(Looper.getMainLooper())

  override fun onMessageReceived(message: RemoteMessage) {
    if (message.data["type"] == "call") main.post { CallCenter.wake() }
  }

  override fun onNewToken(token: String) {
    main.post { CallCenter.register() }
  }
}
