package com.fewpercents.clinicmate.call

import android.content.Context
import android.os.Handler
import android.os.Looper
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import org.json.JSONObject

/** Talking with the AI from the settings page. The protocol is in Backend-CM/src/lib/monitorSession.ts. */
class TestCall(private val context: Context, private val tell: (String) -> Unit) {
  private val main = Handler(Looper.getMainLooper())
  private var ws: WebSocket? = null
  private var audio: CallAudio? = null

  fun start(ticket: String) {
    stop()
    if (CallCenter.state.call != null) return end("Finish the call you are on first")
    val sound =
        // The AI's voice arrives faster than it is spoken, so all of it is kept
        CallAudio(micRate = 16_000, speakerRate = 24_000, live = false) { samples ->
          ws?.let { if (it.queueSize() < 128_000) it.send(samples.toByteString()) }
        }
    PhoneLine.loud(context, true)
    audio = sound
    try {
      sound.start()
    } catch (e: Exception) {
      return end(e.message)
    }
    ws =
        Backend.socket(
            "/api/calls/monitor",
            ticket,
            object : WebSocketListener() {
              override fun onMessage(webSocket: WebSocket, text: String) {
                main.post {
                  if (webSocket !== ws) return@post
                  if (JSONObject(text).optString("type") == "interrupted") audio?.clear()
                  tell(text)
                }
              }

              override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                if (webSocket === ws) audio?.play(bytes.toByteArray())
              }

              override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
                main.post { if (webSocket === ws) end(null) }
              }

              override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                main.post { if (webSocket === ws) end("The connection was lost") }
              }
            },
        )
  }

  private fun end(error: String?) {
    stop()
    val message = JSONObject().put("type", if (error == null) "closed" else "error")
    error?.let { message.put("message", it) }
    tell(message.toString())
  }

  fun stop() {
    val open = ws
    ws = null
    open?.close(1000, null)
    if (audio == null) return
    audio?.stop()
    audio = null
    if (CallCenter.state.call == null) PhoneLine.loud(context, false)
  }
}
