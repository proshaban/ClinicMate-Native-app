package com.fewpercents.clinicmate.call

import android.annotation.SuppressLint
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.widget.Toast
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import org.json.JSONArray
import org.json.JSONObject

enum class Status { OFFLINE, CONNECTING, ONLINE, RECONNECTING }

/** Someone at the other end. */
data class Other(val callId: String, val name: String?, val phone: String?, val patient: String?, val aiAnswers: Boolean) {
  val title: String
    get() = patient ?: name ?: phone?.let(::showPhone) ?: "Unknown caller"
}

data class ActiveCall(
    val other: Other,
    val incoming: Boolean,
    val connected: Boolean,
    /** SystemClock.elapsedRealtime() */
    val since: Long,
)

data class State(
    val status: Status = Status.OFFLINE,
    val rings: List<Other> = emptyList(),
    val call: ActiveCall? = null,
    val muted: Boolean = false,
    /** A SIM call has the line for now. */
    val held: Boolean = false,
    val route: Route = Route.EARPIECE,
    val routes: Set<Route> = setOf(Route.EARPIECE, Route.SPEAKER),
)

fun showPhone(phone: String) = if (phone.length == 10) "${phone.take(5)} ${phone.drop(5)}" else phone

/**
 * This phone's side of the team's calls. It lives in the app's process, next to
 * CallService that keeps the process alive, and does not need React Native.
 * The protocol is described in Backend-CM/src/lib/memberCalls.ts.
 *
 * Everything here runs on the main thread.
 */
@SuppressLint("StaticFieldLeak") // only the application context
object CallCenter {
  private const val RETRY_MAX_MS = 15_000L
  /** The backend keeps a call this long for a lost connection. */
  private const val LOST_MS = 15_000L

  private lateinit var context: Context
  lateinit var session: Session
    private set

  var state = State()
    private set

  private val main = Handler(Looper.getMainLooper())
  private val watchers = LinkedHashSet<(State) -> Unit>()

  private var wanted = false
  private var ws: WebSocket? = null
  private var connecting = false
  private var tries = 0
  private val retry = Runnable { connect() }
  private val lost = Runnable { callOver("The connection was lost, so the call ended") }
  /** Accepted here, and not yet confirmed by the backend. */
  private var accepting: String? = null

  /** Hung up here while there was no connection: the backend does not know yet. */
  private var hungUp: String? = null

  private var line: PhoneLine? = null
  private var audio: CallAudio? = null
  private lateinit var ear: Ear
  private lateinit var ringer: Ringer
  private lateinit var awake: PowerManager.WakeLock
  private var wantsSpeaker = false

  fun init(app: Context) {
    if (::context.isInitialized) return
    context = app.applicationContext
    session = Session(context)
    ear = Ear(context) { follow() }
    ringer = Ringer(context)
    awake =
        context.getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "clinicmate:online")
            .apply { setReferenceCounted(false) }
    context.getSystemService(ConnectivityManager::class.java)
        .registerDefaultNetworkCallback(
            object : ConnectivityManager.NetworkCallback() {
              override fun onAvailable(network: Network) {
                // Don't wait for the next try when the network is back
                main.post { if (wanted && ws == null && !connecting) connectSoon(0) }
              }
            }
        )
  }

  fun watch(watcher: (State) -> Unit): () -> Unit {
    watchers += watcher
    watcher(state)
    return { watchers -= watcher }
  }

  private fun set(next: State) {
    if (next == state) return
    state = next
    if (next.rings.isNotEmpty() && next.call == null && accepting == null) ringer.start() else ringer.stop()
    follow()
    watchers.toList().forEach { it(next) }
  }

  fun notice(text: String) {
    main.post { Toast.makeText(context, text, Toast.LENGTH_LONG).show() }
  }

  // ── Online and offline ────────────────────────────────────────────────

  /** Call it while the app is on screen: Android allows the service only then. */
  fun goOnline() {
    if (session.token == null) return
    session.wantsOnline = true
    if (wanted) return
    if (!CallService.start(context)) return notice("Android did not allow calls in the background. Open the app and try again.")
    wanted = true
    @SuppressLint("WakelockTimeout") // a sleeping phone would not hear of a call
    if (!awake.isHeld) awake.acquire()
    set(state.copy(status = Status.CONNECTING))
    connectSoon(0)
  }

  /** When the app opens, or Android starts the service again. */
  fun restore() {
    if (session.wantsOnline && session.token != null) goOnline()
  }

  fun goOffline() {
    session.wantsOnline = false
    if (state.call != null) hangup()
    wanted = false
    main.removeCallbacks(retry)
    main.removeCallbacks(lost)
    val open = ws
    ws = null
    open?.close(1000, null)
    connecting = false
    tries = 0
    accepting = null
    closeLine()
    set(State())
    if (awake.isHeld) awake.release()
    CallService.stop(context)
  }

  fun signOut() {
    goOffline()
    session.token = null
  }

  private fun connectSoon(delay: Long) {
    main.removeCallbacks(retry)
    main.postDelayed(retry, delay)
  }

  private fun connect() {
    val login = session.token ?: return goOffline()
    if (!wanted || ws != null || connecting) return
    connecting = true
    Backend.ticket(login) { ticket, status, error ->
      main.post {
        if (!wanted || !connecting) return@post
        if (ticket != null) return@post open(ticket)
        connecting = false
        if (status == 401 || status == 403) {
          goOffline()
          notice(error ?: "Log in again to take calls")
        } else {
          tryAgain()
        }
      }
    }
  }

  private fun open(ticket: String) {
    val listener =
        object : WebSocketListener() {
          override fun onMessage(webSocket: WebSocket, text: String) {
            main.post { if (webSocket === ws) receive(JSONObject(text)) }
          }

          override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
            // Straight to the speaker: the main thread may be busy drawing
            if (webSocket === ws) audio?.play(bytes.toByteArray())
          }

          override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
            webSocket.close(1000, null)
            gone(webSocket)
          }

          override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = gone(webSocket)

          private fun gone(webSocket: WebSocket) {
            main.post {
              if (webSocket !== ws) return@post
              ws = null
              connecting = false
              tryAgain()
            }
          }
        }
    ws = Backend.socket("/api/calls/agent", ticket, listener)
  }

  private fun tryAgain() {
    if (!wanted) return
    if (state.call != null && state.status == Status.ONLINE) {
      main.removeCallbacks(lost)
      main.postDelayed(lost, LOST_MS)
    }
    accepting = null
    set(state.copy(status = Status.RECONNECTING, rings = emptyList()))
    connectSoon(minOf(500L shl minOf(tries++, 10), RETRY_MAX_MS))
  }

  private fun send(type: String, callId: String? = null, patientId: String? = null): Boolean {
    val message = JSONObject().put("type", type)
    callId?.let { message.put("callId", it) }
    patientId?.let { message.put("patientId", it) }
    return ws?.send(message.toString()) ?: false
  }

  // ── Messages from the backend ─────────────────────────────────────────

  private fun other(m: JSONObject): Other {
    val client = m.optJSONObject("client")
    return Other(
        callId = m.optString("callId"),
        name = client?.text("name"),
        phone = client?.text("phone"),
        patient = m.optJSONObject("patient")?.text("name"),
        aiAnswers = m.optBoolean("aiAnswers"),
    )
  }

  private fun receive(m: JSONObject) {
    val callId = m.text("callId")
    val without = state.rings.filter { it.callId != callId }
    when (m.optString("type")) {
      "ready" -> {
        connecting = false
        tries = 0
        main.removeCallbacks(lost)
        set(state.copy(status = Status.ONLINE, rings = emptyList()))
        // A call that goes on is named straight after "ready"
        if (state.call != null) main.postDelayed(lost, 1500)
      }
      "ringing" -> {
        val ring = other(m)
        set(state.copy(rings = without + ring))
        if (state.call == null) CallActivity.showIfAppIsOpen(context)
      }
      "dialling",
      "connected" -> begin(m, without)
      "taken" -> {
        set(state.copy(rings = without))
        notice("A colleague took the call")
      }
      "ended" -> {
        val reason = m.optString("reason")
        if (callId == accepting) accepting = null
        if (state.call?.other?.callId == callId) return callOver(ENDED[reason] ?: "Call ended")
        set(state.copy(rings = without))
        if (reason == "taken") notice("This call is already taken")
      }
      "error" -> {
        accepting = null
        // The ring goes on when accepting it did not work
        if (state.rings.isNotEmpty() && state.call == null) ringer.start()
        notice(m.text("message") ?: "Something went wrong with the call")
      }
    }
  }

  private fun begin(m: JSONObject, rings: List<Other>) {
    main.removeCallbacks(lost)
    if (m.text("callId") == hungUp) {
      send("hangup", hungUp)
      return
    }
    accepting = null
    val connected = m.optString("type") == "connected"
    val before = state.call?.takeIf { it.other.callId == m.optString("callId") }
    val call =
        ActiveCall(
            other = other(m),
            incoming = m.optString("direction") == "inbound",
            connected = connected,
            since = if (before?.connected == true) before.since else SystemClock.elapsedRealtime(),
        )
    if (line == null) {
      wantsSpeaker = false
      line = PhoneLine(context, lineEvents).also { it.open(call.other.title, call.other.phone, call.incoming) }
    }
    if (connected && !call.incoming && before?.connected != true) line?.connected()
    set(state.copy(rings = rings, call = call))
    CallService.refresh(context)
    if (connected) openAudio()
    if (!call.incoming && before == null) CallActivity.show(context)
  }

  private fun openAudio() {
    audio?.let { return it.clear() }
    val sound =
        CallAudio(micRate = 8000, speakerRate = 8000, live = true) { samples ->
          ws?.let { if (it.queueSize() < 32_000) it.send(samples.toByteString()) }
        }
    sound.muted = state.muted || state.held
    try {
      sound.start()
      audio = sound
    } catch (e: Exception) {
      notice(e.message ?: "The microphone could not be opened")
      hangup()
    }
  }

  private val lineEvents =
      object : PhoneLine.Events {
        override fun onRoute(route: Route, available: Set<Route>) = set(state.copy(route = route, routes = available))

        override fun onHold(held: Boolean) {
          audio?.muted = held || state.muted
          set(state.copy(held = held))
        }

        override fun onEndedOutside() = hangup()
      }

  private fun closeLine() {
    audio?.stop()
    audio = null
    line?.close()
    line = null
    wantsSpeaker = false
  }

  private fun callOver(text: String) {
    main.removeCallbacks(lost)
    if (state.call == null) return
    closeLine()
    set(state.copy(call = null, muted = false, held = false, route = Route.EARPIECE))
    CallService.refresh(context)
    notice(text)
  }

  /** Earpiece near the ear, with the display off; the speaker again when that was chosen. */
  private fun follow() {
    val call = state.call
    ear.listen(call != null)
    if (call == null) return
    if (wantsSpeaker) {
      if (ear.near && state.route == Route.SPEAKER) line?.use(Route.EARPIECE)
      if (!ear.near && state.route == Route.EARPIECE) line?.use(Route.SPEAKER)
    }
    ear.darken(state.route == Route.EARPIECE && (!wantsSpeaker || ear.near))
  }

  // ── What the person does ──────────────────────────────────────────────

  fun dial(patientId: String) {
    when {
      state.call != null -> notice("Finish the call you are on first")
      state.status != Status.ONLINE || !send("dial", patientId = patientId) ->
          notice("Go online first, then call again")
    }
  }

  /** From CallActivity only: the microphone may be opened just while the app is on screen. */
  fun accept(callId: String) {
    if (state.call != null || state.rings.none { it.callId == callId } || accepting == callId) return
    accepting = callId
    ringer.stop()
    CallService.refresh(context, accepting = true)
    if (!send("accept", callId)) accepting = null
  }

  fun decline(callId: String) {
    send("decline", callId)
    set(state.copy(rings = state.rings.filter { it.callId != callId }))
  }

  /** Gives the call to the AI, while it rings or in the middle of it. */
  fun transfer(callId: String) {
    if (!send("transfer", callId)) notice("There is no connection right now")
  }

  fun hangup() {
    val call = state.call ?: return
    // Without a connection the backend ends it by itself after a while
    if (!send("hangup", call.other.callId)) {
      hungUp = call.other.callId
      callOver("Call ended")
    }
  }

  fun mute(muted: Boolean) {
    audio?.muted = muted || state.held
    set(state.copy(muted = muted))
  }

  fun use(route: Route) {
    wantsSpeaker = route == Route.SPEAKER
    line?.use(route)
    follow()
  }

  private val ENDED =
      mapOf(
          "no_answer" to "Nobody answered",
          "failed" to "The call could not be placed",
          "hangup" to "The call was cut off",
          "normal_hangup" to "Call ended",
          "transferred" to "The AI has taken over the call",
      )

  /** For the pages in React Native. */
  fun asJson(s: State = state): String =
      JSONObject()
          .put("status", s.status.name.lowercase())
          .put("rings", JSONArray(s.rings.map { it.title }))
          .put(
              "call",
              s.call?.let {
                JSONObject()
                    .put("title", it.other.title)
                    .put("connected", it.connected)
                    .put("seconds", (SystemClock.elapsedRealtime() - it.since) / 1000)
              } ?: JSONObject.NULL,
          )
          .toString()

  fun openCallScreen() {
    if (state.call != null || state.rings.isNotEmpty()) CallActivity.show(context)
  }
}
