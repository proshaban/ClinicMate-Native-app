package com.fewpercents.clinicmate.call

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.media.ToneGenerator
import android.os.VibrationEffect
import android.os.Vibrator

/** The phone's own ringtone and vibration, as its sound settings allow. */
class Ringer(private val context: Context) {
  private var player: MediaPlayer? = null
  private val vibrator = context.getSystemService(Vibrator::class.java)
  private var on = false

  fun start() {
    if (on) return
    on = true
    val sound = context.getSystemService(AudioManager::class.java)
    // In the middle of a SIM call the notification alone has to do
    if (sound.mode == AudioManager.MODE_IN_CALL) return
    val attributes =
        AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
    if (sound.ringerMode == AudioManager.RINGER_MODE_NORMAL) {
      player =
          runCatching {
                MediaPlayer().apply {
                  setAudioAttributes(attributes)
                  setDataSource(context, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE))
                  isLooping = true
                  prepare()
                  start()
                }
              }
              .getOrNull()
    }
    if (sound.ringerMode != AudioManager.RINGER_MODE_SILENT) {
      runCatching { vibrator.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 900, 1100), 0), attributes) }
    }
  }

  /** Felt at the ear: once when a call is picked up, twice when it is over. */
  fun buzz(over: Boolean) {
    if (on) return // the next call rings already
    val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).build()
    val pulses = if (over) longArrayOf(0, 90, 110, 90) else longArrayOf(0, 130)
    runCatching { vibrator.vibrate(VibrationEffect.createWaveform(pulses, -1), attributes) }
  }

  fun stop() {
    if (!on) return
    on = false
    player?.release()
    player = null
    vibrator.cancel()
  }
}

/** What the caller hears while the other phone rings, on whatever the call's sound goes to. */
class RingbackTone {
  private var tone: ToneGenerator? = null

  fun start() {
    if (tone != null) return
    // Some phones have no tone to spare; the screen says it too
    tone = runCatching { ToneGenerator(AudioManager.STREAM_VOICE_CALL, 70) }.getOrNull()
    tone?.startTone(ToneGenerator.TONE_SUP_RINGTONE)
  }

  fun stop() {
    tone?.release()
    tone = null
  }
}
