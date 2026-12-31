package com.fewpercents.clinicmate.call

import android.media.AudioAttributes
import android.media.MediaDataSource
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper
import kotlin.concurrent.thread
import org.json.JSONObject

/** Plays one call's recording. The file needs the login, so it is fetched here. */
class RecordingPlayer(private val tell: (String) -> Unit) {
  private val main = Handler(Looper.getMainLooper())
  private var player: MediaPlayer? = null
  private var callId: String? = null
  private var ready = false
  private val tick =
      object : Runnable {
        override fun run() {
          say()
          if (player?.isPlaying == true) main.postDelayed(this, 500)
        }
      }

  fun play(id: String) {
    if (id == callId) {
      if (!ready) return
      player?.start()
      return tick.run()
    }
    stop()
    callId = id
    say()
    thread(name = "recording") {
      val file = Backend.recording(id)
      main.post { if (callId == id) file.fold(::open) { failed(it.message) } }
    }
  }

  private fun open(bytes: ByteArray) {
    player =
        MediaPlayer().apply {
          setAudioAttributes(
              AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
          )
          setOnPreparedListener {
            ready = true
            it.start()
            tick.run()
          }
          setOnCompletionListener { say() }
          setOnErrorListener { _, _, _ ->
            failed("The recording could not be played")
            true
          }
          setDataSource(InMemory(bytes))
          prepareAsync()
        }
  }

  private fun failed(message: String?) {
    stop()
    tell(JSONObject().put("error", message ?: "The recording could not be loaded").toString())
  }

  fun pause() {
    if (ready) player?.pause()
    say()
  }

  fun seek(seconds: Double) {
    if (ready) player?.seekTo((seconds * 1000).toInt())
    say()
  }

  fun stop() {
    main.removeCallbacks(tick)
    player?.release()
    player = null
    callId = null
    ready = false
  }

  private fun say() {
    main.removeCallbacks(tick)
    val p = player?.takeIf { ready }
    tell(
        JSONObject()
            .put("callId", callId ?: JSONObject.NULL)
            .put("loading", callId != null && !ready)
            .put("playing", p?.isPlaying ?: false)
            .put("position", (p?.currentPosition ?: 0) / 1000.0)
            .put("duration", (p?.duration ?: 0) / 1000.0)
            .toString()
    )
  }

  private class InMemory(private val bytes: ByteArray) : MediaDataSource() {
    override fun getSize() = bytes.size.toLong()

    override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
      if (position >= bytes.size) return -1
      val n = minOf(size, bytes.size - position.toInt())
      bytes.copyInto(buffer, offset, position.toInt(), position.toInt() + n)
      return n
    }

    override fun close() {}
  }
}
