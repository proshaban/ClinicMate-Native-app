package com.fewpercents.clinicmate.call

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.PowerManager

/** Knows whether the phone is held to the ear, and turns the display off there. */
class Ear(context: Context, private val onMoved: (near: Boolean) -> Unit) : SensorEventListener {
  private val sensors = context.getSystemService(SensorManager::class.java)
  private val sensor: Sensor? = sensors.getDefaultSensor(Sensor.TYPE_PROXIMITY)
  private val screenOff: PowerManager.WakeLock? =
      context.getSystemService(PowerManager::class.java).let { power ->
        if (power.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) {
          power.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "clinicmate:ear").apply { setReferenceCounted(false) }
        } else {
          null
        }
      }
  private var listening = false
  var near = false
    private set

  fun listen(on: Boolean) {
    if (on == listening) return
    listening = on
    if (on) {
      sensor?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_NORMAL) }
    } else {
      sensors.unregisterListener(this)
      near = false
      darken(false)
    }
  }

  /** While on, the system itself turns the display off near the ear and on again away from it. */
  fun darken(on: Boolean) {
    val lock = screenOff ?: return
    if (on && !lock.isHeld) lock.acquire(MAX_CALL_MS)
    // Waits until the phone is away from the ear, so that a cheek presses nothing
    if (!on && lock.isHeld) lock.release(PowerManager.RELEASE_FLAG_WAIT_FOR_NO_PROXIMITY)
  }

  override fun onSensorChanged(event: SensorEvent) {
    val now = event.values[0] < minOf(event.sensor.maximumRange, 5f)
    if (now == near) return
    near = now
    onMoved(now)
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

  private companion object {
    const val MAX_CALL_MS = 3 * 3600_000L
  }
}
