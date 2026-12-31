package com.fewpercents.clinicmate.call

import com.fewpercents.clinicmate.BuildConfig
import java.io.IOException
import java.util.concurrent.TimeUnit
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject

/** The few requests that calls need, also while React Native is not running. */
object Backend {
  val url: String = BuildConfig.API_URL.trimEnd('/')

  private val http =
      OkHttpClient.Builder()
          .connectTimeout(10, TimeUnit.SECONDS)
          .readTimeout(20, TimeUnit.SECONDS)
          // Finds out about a dead connection, and keeps the network from closing a quiet one
          .pingInterval(20, TimeUnit.SECONDS)
          .build()

  /** Asks for the one-time token of the call connection. Answers on a background thread. */
  fun ticket(login: String, done: (ticket: String?, status: Int, error: String?) -> Unit) {
    val request =
        Request.Builder()
            .url("$url/api/calls/agent-ticket")
            .header("Authorization", "Bearer $login")
            .post("{}".toRequestBody("application/json".toMediaType()))
            .build()
    http.newCall(request).enqueue(
        object : Callback {
          override fun onFailure(call: Call, e: IOException) = done(null, 0, e.message)

          override fun onResponse(call: Call, response: Response) {
            response.use {
              val body = runCatching { JSONObject(it.body?.string().orEmpty()) }.getOrNull()
              val ticket = body?.optJSONObject("data")?.text("token")
              done(ticket, it.code, body?.text("error"))
            }
          }
        }
    )
  }

  /** A call's recording as a file. Waits for it, so never on the main thread. */
  fun recording(callId: String): Result<ByteArray> = runCatching {
    val request =
        Request.Builder()
            .url("$url/api/calls/$callId/recording")
            .header("Authorization", "Bearer ${CallCenter.session.token.orEmpty()}")
            .build()
    http.newCall(request).execute().use {
      if (!it.isSuccessful) {
        val error = runCatching { JSONObject(it.body?.string().orEmpty()).text("error") }.getOrNull()
        throw IOException(error ?: "The recording could not be loaded (${it.code})")
      }
      it.body!!.bytes()
    }
  }

  fun socket(path: String, ticket: String, listener: WebSocketListener): WebSocket =
      http.newWebSocket(
          Request.Builder().url("${url.replaceFirst("http", "ws")}$path?token=$ticket").build(),
          listener,
      )
}

/** optString() turns a JSON null into the word "null". */
fun JSONObject.text(key: String): String? = if (isNull(key)) null else optString(key).ifEmpty { null }
