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
  fun ticket(login: String, done: (ticket: String?, status: Int, error: String?) -> Unit) =
      ask("POST", "/api/calls/agent-ticket", login, JSONObject()) { body, status, error ->
        done(body?.optJSONObject("data")?.text("token"), status, error)
      }

  /** `works` is null when it failed, and false when the server can't send push messages. */
  fun register(login: String, push: String, done: (works: Boolean?, status: Int) -> Unit) =
      ask("PUT", "/api/calls/device", login, JSONObject().put("pushToken", push)) { body, status, _ ->
        done(if (status in 200..299) body?.optJSONObject("data")?.optBoolean("push") else null, status)
      }

  fun unregister(login: String, push: String, done: (Boolean) -> Unit) =
      ask("DELETE", "/api/calls/device", login, JSONObject().put("pushToken", push)) { _, status, _ -> done(status in 200..299) }

  /** A login with new 90 days, or null when this one can't have them. */
  fun renew(login: String, done: (String?) -> Unit) =
      ask("POST", "/api/auth/renew", login, JSONObject()) { body, _, _ -> done(body?.optJSONObject("data")?.text("token")) }

  private fun ask(method: String, path: String, login: String, json: JSONObject, done: (JSONObject?, status: Int, error: String?) -> Unit) {
    val request =
        Request.Builder()
            .url(url + path)
            .header("Authorization", "Bearer $login")
            .method(method, json.toString().toRequestBody("application/json".toMediaType()))
            .build()
    http.newCall(request).enqueue(
        object : Callback {
          override fun onFailure(call: Call, e: IOException) = done(null, 0, e.message)

          override fun onResponse(call: Call, response: Response) {
            response.use {
              val body = runCatching { JSONObject(it.body?.string().orEmpty()) }.getOrNull()
              done(body, it.code, body?.text("error"))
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
