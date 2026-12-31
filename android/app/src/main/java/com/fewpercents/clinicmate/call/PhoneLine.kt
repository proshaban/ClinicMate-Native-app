package com.fewpercents.clinicmate.call

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.telecom.DisconnectCause
import android.util.Log
import androidx.core.telecom.CallAttributesCompat
import androidx.core.telecom.CallControlScope
import androidx.core.telecom.CallEndpointCompat
import androidx.core.telecom.CallsManager
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch

enum class Route { EARPIECE, SPEAKER, BLUETOOTH, HEADSET }

/**
 * Tells Android that a call is going on, so that it lives together with SIM
 * calls and headsets, and chooses where the sound goes. On phones where
 * Android's call system refuses, the sound is still routed by hand.
 */
class PhoneLine(private val context: Context, private val events: Events) {
  interface Events {
    fun onRoute(route: Route, available: Set<Route>)
    /** Another call took over, or gave the line back. */
    fun onHold(held: Boolean)
    /** Ended from outside the app: a headset button, a car, a watch. */
    fun onEndedOutside()
  }

  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
  private val actions = Channel<suspend CallControlScope.() -> Unit>(Channel.UNLIMITED)
  private val sound = context.getSystemService(AudioManager::class.java)
  private var endpoints: List<CallEndpointCompat> = emptyList()
  private var current: Route = Route.EARPIECE
  private var viaTelecom = false
  private var byHand = false
  private var closed = false

  fun open(name: String, phone: String?, incoming: Boolean) {
    scope.launch {
      try {
        val manager = CallsManager(context)
        manager.registerAppWithTelecom(CallsManager.CAPABILITY_BASELINE)
        val attributes =
            CallAttributesCompat(
                displayName = name,
                address = Uri.fromParts("tel", phone ?: "unknown", null),
                direction = if (incoming) CallAttributesCompat.DIRECTION_INCOMING else CallAttributesCompat.DIRECTION_OUTGOING,
                callType = CallAttributesCompat.CALL_TYPE_AUDIO_CALL,
            )
        manager.addCall(
            attributes,
            onAnswer = {},
            onDisconnect = { if (!closed) events.onEndedOutside() },
            onSetActive = { if (!closed) events.onHold(false) },
            onSetInactive = { if (!closed) events.onHold(true) },
        ) {
          viaTelecom = true
          launch {
            availableEndpoints.collect {
              endpoints = it
              tell()
            }
          }
          launch {
            currentCallEndpoint.collect {
              current = routeOf(it)
              tell()
            }
          }
          launch { for (action in actions) action() }
        }
      } catch (e: CancellationException) {
        throw e
      } catch (e: Exception) {
        Log.w(TAG, "Without Android's call system", e)
        if (!viaTelecom && !closed) routeByHand()
      }
    }
    if (incoming) actions.trySend { answer(CallAttributesCompat.CALL_TYPE_AUDIO_CALL) }
  }

  /** The other side picked up an outgoing call. */
  fun connected() {
    actions.trySend { setActive() }
  }

  fun use(route: Route) {
    if (byHand) return setByHand(route)
    actions.trySend { endpoints.firstOrNull { routeOf(it) == route }?.let { requestEndpointChange(it) } }
  }

  fun close() {
    if (closed) return
    closed = true
    if (byHand) releaseByHand()
    if (!viaTelecom) return scope.cancel()
    actions.trySend {
      disconnect(DisconnectCause(DisconnectCause.LOCAL))
      scope.cancel()
    }
  }

  private fun tell() {
    if (!closed) events.onRoute(current, endpoints.map(::routeOf).toSet())
  }

  private fun routeOf(endpoint: CallEndpointCompat) =
      when (endpoint.type) {
        CallEndpointCompat.TYPE_SPEAKER -> Route.SPEAKER
        CallEndpointCompat.TYPE_BLUETOOTH -> Route.BLUETOOTH
        CallEndpointCompat.TYPE_WIRED_HEADSET -> Route.HEADSET
        else -> Route.EARPIECE
      }

  // ── Without Android's call system ─────────────────────────────────────

  private fun routeByHand() {
    byHand = true
    sound.mode = AudioManager.MODE_IN_COMMUNICATION
    setByHand(Route.EARPIECE)
  }

  private fun setByHand(route: Route) {
    val speaker = route == Route.SPEAKER
    if (Build.VERSION.SDK_INT >= 31) {
      val type = if (speaker) AudioDeviceInfo.TYPE_BUILTIN_SPEAKER else AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
      // Null on a tablet without an earpiece
      sound.availableCommunicationDevices.firstOrNull { it.type == type }?.let { sound.setCommunicationDevice(it) }
    } else {
      @Suppress("DEPRECATION")
      sound.isSpeakerphoneOn = speaker
    }
    if (!closed) events.onRoute(if (speaker) Route.SPEAKER else Route.EARPIECE, setOf(Route.EARPIECE, Route.SPEAKER))
  }

  private fun releaseByHand() {
    if (Build.VERSION.SDK_INT >= 31) {
      sound.clearCommunicationDevice()
    } else {
      @Suppress("DEPRECATION")
      sound.isSpeakerphoneOn = false
    }
    sound.mode = AudioManager.MODE_NORMAL
  }

  companion object {
    private const val TAG = "ClinicMateLine"

    /** For the test call, which is no phone call: loud, with echo cancelling. */
    fun loud(context: Context, on: Boolean) {
      val sound = context.getSystemService(AudioManager::class.java)
      if (Build.VERSION.SDK_INT >= 31) {
        if (on) {
          sound.availableCommunicationDevices
              .firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
              ?.let { sound.setCommunicationDevice(it) }
        } else {
          sound.clearCommunicationDevice()
        }
      } else {
        @Suppress("DEPRECATION")
        sound.isSpeakerphoneOn = on
      }
      sound.mode = if (on) AudioManager.MODE_IN_COMMUNICATION else AudioManager.MODE_NORMAL
    }
  }
}
