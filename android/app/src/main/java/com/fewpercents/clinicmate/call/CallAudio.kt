package com.fewpercents.clinicmate.call

import android.annotation.SuppressLint
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.os.Process
import java.util.concurrent.LinkedBlockingDeque
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** Microphone in, speaker out, both 16-bit mono. */
class CallAudio(
    private val micRate: Int,
    private val speakerRate: Int,
    /** A person speaking right now: sound that comes late is skipped, not queued. */
    private val live: Boolean,
    private val onMic: (ByteArray) -> Unit,
) {
  @Volatile private var running = false
  @Volatile var muted = false
  private val queue = LinkedBlockingDeque<ByteArray>()
  private var track: AudioTrack? = null

  @SuppressLint("MissingPermission") // asked for before going online
  fun start() {
    val chunk = micRate / 50 * 2 // 20 ms
    val record =
        AudioRecord(
            MediaRecorder.AudioSource.VOICE_COMMUNICATION,
            micRate,
            AudioFormat.CHANNEL_IN_MONO,
            FORMAT,
            maxOf(AudioRecord.getMinBufferSize(micRate, AudioFormat.CHANNEL_IN_MONO, FORMAT) * 2, chunk * 8),
        )
    if (record.state != AudioRecord.STATE_INITIALIZED) {
      record.release()
      throw IllegalStateException("The microphone could not be opened. Another app may be using it.")
    }
    val speaker =
        AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(FORMAT)
                    .setSampleRate(speakerRate)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
            )
            .setBufferSizeInBytes(
                maxOf(AudioTrack.getMinBufferSize(speakerRate, AudioFormat.CHANNEL_OUT_MONO, FORMAT), speakerRate / 5)
            )
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()
    track = speaker
    running = true

    thread(name = "call-mic") {
      Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
      val effects =
          listOfNotNull(
              if (AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(record.audioSessionId) else null,
              if (NoiseSuppressor.isAvailable()) NoiseSuppressor.create(record.audioSessionId) else null,
          )
      effects.forEach { runCatching { it.enabled = true } }
      try {
        record.startRecording()
        val buffer = ByteArray(chunk)
        while (running) {
          val n = record.read(buffer, 0, buffer.size)
          if (n < 0) break
          if (n > 0 && running && !muted) onMic(buffer.copyOf(n))
        }
      } catch (_: IllegalStateException) {
        // Taken away by a phone call, for example
      } finally {
        effects.forEach { it.release() }
        runCatching { record.stop() }
        record.release()
      }
    }
    thread(name = "call-speaker") {
      Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
      try {
        speaker.play()
        while (running) {
          val bytes = queue.poll(200, TimeUnit.MILLISECONDS) ?: continue
          speaker.write(bytes, 0, bytes.size)
        }
      } catch (_: IllegalStateException) {
        // closed in between
      } finally {
        speaker.release()
      }
    }
  }

  fun play(bytes: ByteArray) {
    if (!running) return
    queue.add(bytes)
    if (live) while (queue.sumOf { it.size } > speakerRate * 2 * 6 / 10) queue.poll() ?: break
  }

  /** Drops what has not been heard yet. */
  fun clear() {
    queue.clear()
    runCatching {
      track?.pause()
      track?.flush()
      track?.play()
    }
  }

  fun stop() {
    running = false
    queue.clear()
  }

  private companion object {
    const val FORMAT = AudioFormat.ENCODING_PCM_16BIT
  }
}
