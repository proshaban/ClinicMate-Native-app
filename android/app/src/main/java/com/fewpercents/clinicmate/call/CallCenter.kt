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
import com.fewpercents.clinicmate.MainActivity
import com.google.firebase.messaging.FirebaseMessaging
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import org.json.JSONArray
import org.json.JSONObject

enum class Status { OFFLINE, CONNECTING, ONLINE, RECONNECTING }

/** Someone at the other end. */
data class Other(
    val callId: String,
    val name: String?,
    val phone: String?,
    val patient: String?,
    val aiAnswers: Boolean,
    /** What this phone's contacts call them. */
    val saved: String? = null,
) {
  val title: String
    get() = patient ?: saved ?: name ?: phone?.let(::showPhone) ?: "Unknown caller"
}

data class ActiveCall(
    val other: Other,
    val incoming: Boolean,
    val connected: Boolean,
    /** Outgoing: the other phone rings. Not every network says so. */
    val ringing: Boolean,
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

fun ActiveCall.waitingText() = if (ringing) "Ringing…" else "Calling…"

fun showPhone(phone: String) = if (phone.length == 10) "${phone.take(5)} ${phone.drop(5)}" else phone

/**
 * This phone's side of the team's calls. It does not need React Native.
 *
 * Online means that the backend knows this phone. It is connected only while the
 * app is on screen, or while there is a call; otherwise a push message wakes it.
 * The protocol is described in Backend-CM/src/lib/memberCalls.ts.
 *
 * Everything here runs on the main thread.
 */
@SuppressLint("StaticFieldLeak") // only the application context
object CallCenter {
  private const val RETRY_MAX_MS = 15_000L
  private const val MAX_AWAKE_MS = 3 * 3600_000L
  /** The backend keeps a call this long for a lost connection. */
  private const val LOST_MS = 15_000L
  /** After a push message: as long as connecting may take, and then until the call is announced. */
  private const val WAKE_MS = 20_000L
  private const val ANNOUNCE_MS = 7_000L
  /** Connected, but nothing heard: the connection may be dead without knowing it. */
  private const val DOUBT_MS = 2_500L
  /** Going from one screen to another is not leaving the app. */
  private const val LEAVE_MS = 5_000L
  /** Connecting for longer than this is shown; before, there is nothing to worry about. */
  private const val SLOW_MS = 6_000L
  /** How long a call to be made waits for the connection. */
  private const val DIAL_WAIT_MS = 15_000L
  private const val REGISTER_AGAIN_MS = 12 * 3600_000L
  private const val RENEW_AGAIN_MS = 24 * 3600_000L

  private lateinit var context: Context
  lateinit var session: Session
    private set

  /**
   * Its status is what people care about: online, whether or not the phone is
   * connected this moment. [ready] tells the latter.
   */
  @Volatile
  var state = State()
    private set

  private val main = Handler(Looper.getMainLooper())
  private val watchers = LinkedHashSet<(State) -> Unit>()

  /** Woken by a push message, and still waiting to hear of the call. */
  private var waking = false
  private val sleep = Runnable {
    waking = false
    settle()
  }
  private val doubt = Runnable { if (waking && ws != null) reconnect() }
  private val settling = Runnable { settle() }

  /** Something that has to go on when the app is not on screen. */
  val busy: Boolean
    get() = waking || accepting != null || state.call != null || state.rings.isNotEmpty()

  private val wanted: Boolean
    get() = session.wantsOnline && (busy || MainActivity.visible)

  /** The login and the push address that the backend has, and since when. */
  private var registered: Pair<String, String>? = null
  private var registeredAt = 0L

  private var ws: WebSocket? = null
  private var connecting = false
  /** Connected, and the backend answers. */
  private var ready = false
  private var tries = 0
  private var slowing = false
  private val slow = Runnable { if (wanted && !ready) set(state.copy(status = Status.RECONNECTING)) }

  /** The call to ask the backend for once connected. */
  private var toDial: JSONObject? = null
  private val tooLate = Runnable {
    if (toDial != null) notice("There is no connection right now. Try the call again later.")
    toDial = null
  }
  private var waiting = false
  private val retry = Runnable {
    waiting = false
    connect()
  }
  private val lost = Runnable { callOver("The connection was lost, so the call ended") }
  /** Accepted here, and not yet confirmed by the backend. */
  private var accepting: String? = null

  /** Hung up here while there was no connection: the backend does not know yet. */
  private var hungUp: String? = null

  private var line: PhoneLine? = null
  private var audio: CallAudio? = null
  private lateinit var ear: Ear
  private lateinit var ringer: Ringer
  private val ringback = RingbackTone()
  private lateinit var names: SavedNames
  private lateinit var awake: PowerManager.WakeLock
  private var wantsSpeaker = false

  fun init(app: Context) {
    if (::context.isInitialized) return
    context = app.applicationContext
    session = Session(context)
    if (session.wantsOnline && session.token != null) state = State(status = Status.ONLINE)
    ear = Ear(context) { follow() }
    ringer = Ringer(context)
    names = SavedNames(context)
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
    val before = state.call
    state = next
    if (next.rings.isNotEmpty() && next.call == null && accepting == null) ringer.start() else ringer.stop()
    if (next.call == null && before != null) ringer.buzz(over = true)
    if (next.call?.connected == true && before?.connected != true) ringer.buzz(over = false)
    if (next.call?.ringing == true && !next.held) ringback.start() else ringback.stop()
    follow()
    watchers.toList().forEach { it(next) }
    settle()
  }

  /** Connects, and keeps the app alive, exactly while that is needed. */
  private fun settle() {
    if (busy && session.wantsOnline) {
      if (!awake.isHeld) awake.acquire(MAX_AWAKE_MS)
      CallService.start(context)
    } else {
      if (awake.isHeld) awake.release()
      CallService.stop(context)
    }
    if (wanted) {
      if (ws == null && !connecting && !waiting) connectSoon(0)
    } else if (ws != null || waiting || slowing) {
      disconnect()
      // A push message finds the phone, so it is as online as before
      if (session.wantsOnline) set(state.copy(status = Status.ONLINE))
    }
  }

  fun notice(text: String) {
    main.post { Toast.makeText(context, text, Toast.LENGTH_LONG).show() }
  }

  // ── Online and offline ────────────────────────────────────────────────

  fun goOnline() {
    if (session.token == null) return
    session.wantsOnline = true
    register()
    if (state.status == Status.OFFLINE) set(state.copy(status = Status.CONNECTING))
    settle()
    if (ws == null && !connecting) connectSoon(0) // don't wait for the next try
  }

  /** When the app opens or comes back to the screen. */
  fun restore() {
    main.removeCallbacks(settling)
    renew()
    if (session.wantsOnline && session.token != null) goOnline()
  }

  /** The app left the screen. */
  fun hidden() {
    main.removeCallbacks(settling)
    main.postDelayed(settling, LEAVE_MS)
  }

  /** A push message: a call is ringing for this phone. */
  fun wake() {
    if (!session.wantsOnline || session.token == null) return
    if (busy && !waking) return // already hears of everything
    stayAwake()
    main.removeCallbacks(doubt)
    if (ready) main.postDelayed(doubt, DOUBT_MS)
    settle()
    if (ws == null && !connecting) connectSoon(0)
  }

  /** Connected for a while also without a call and off the screen. */
  private fun stayAwake() {
    waking = true
    main.removeCallbacks(sleep)
    main.postDelayed(sleep, WAKE_MS)
  }

  private fun awoken() {
    waking = false
    main.removeCallbacks(sleep)
    main.removeCallbacks(doubt)
  }

  /** Tells the backend how to wake this phone. */
  fun register() {
    val login = session.token ?: return
    if (!session.wantsOnline) return
    pushToken { push ->
      if (push == null) return@pushToken notice("Calls ring only while ClinicMate is open: Google Play services did not answer.")
      val now = login to push
      if (registered == now && SystemClock.elapsedRealtime() - registeredAt < REGISTER_AGAIN_MS) return@pushToken
      if (!session.wantsOnline || session.token != login) return@pushToken
      Backend.register(login, push) { works, status ->
        main.post {
          if (!session.wantsOnline || session.token != login) return@post
          if (works == true) {
            registered = now
            registeredAt = SystemClock.elapsedRealtime()
          } else if (works == false) {
            notice("Calls ring only while ClinicMate is open: push messages are not set up on the server.")
          } else if (status != 401) {
            notice("Calls may not ring while ClinicMate is closed. Open it again with a good connection.")
          }
        }
      }
    }
  }

  private fun unregister() {
    registered = null
    val login = session.token
    pushToken { push ->
      if (push == null) return@pushToken
      // When the backend can't be told, the address itself is given up
      val giveUp = { runCatching { FirebaseMessaging.getInstance().deleteToken() } }
      if (login == null) giveUp() else Backend.unregister(login, push) { done -> if (!done) giveUp() }
    }
  }

  private fun pushToken(done: (String?) -> Unit) {
    runCatching {
          FirebaseMessaging.getInstance().token.addOnCompleteListener { done(if (it.isSuccessful) it.result else null) }
        }
        .onFailure { done(null) }
  }

  /** A login lasts 90 days from here on. */
  private fun renew() {
    val login = session.token ?: return
    if (System.currentTimeMillis() - session.renewedAt < RENEW_AGAIN_MS) return
    Backend.renew(login) { fresh ->
      main.post {
        if (fresh == null || session.token != login) return@post
        session.token = fresh
        session.renewedAt = System.currentTimeMillis()
        if (registered?.first == login) registered = registered?.copy(first = fresh)
      }
    }
  }

  /** The pages logged in, or changed the password. */
  fun signedIn(token: String) {
    session.token = token
    session.renewedAt = System.currentTimeMillis()
    restore()
  }

  fun goOffline() {
    if (session.wantsOnline) unregister()
    if (state.call != null) hangup()
    session.wantsOnline = false
    main.removeCallbacks(lost)
    main.removeCallbacks(tooLate)
    toDial = null
    awoken()
    accepting = null
    disconnect()
    closeLine()
    set(State())
    settle()
  }

  private fun disconnect() {
    main.removeCallbacks(retry)
    main.removeCallbacks(slow)
    slowing = false
    waiting = false
    connecting = false
    ready = false
    tries = 0
    val open = ws
    ws = null
    open?.close(1000, null)
  }

  private fun reconnect() {
    disconnect()
    connectSoon(0)
  }

  fun signOut() {
    goOffline()
    session.token = null
  }

  private fun connectSoon(delay: Long) {
    if (!slowing) {
      slowing = true
      main.postDelayed(slow, SLOW_MS)
    }
    main.removeCallbacks(retry)
    waiting = true
    main.postDelayed(retry, delay)
  }

  private fun connect() {
    val login = session.token ?: return goOffline()
    if (!wanted || ws != null || connecting) return
    connecting = true
    Backend.ticket(login) { ticket, status, error ->
      main.post {
        if (!connecting || ws != null) return@post
        if (ticket != null && wanted) return@post open(ticket)
        connecting = false
        if (!wanted) return@post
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
    val wasReady = ready
    ready = false
    if (!wanted) return
    if (state.call != null && wasReady) {
      main.removeCallbacks(lost)
      main.postDelayed(lost, LOST_MS)
    }
    // A ring is announced again after connecting
    if (state.rings.isNotEmpty()) stayAwake()
    accepting = null
    connectSoon(minOf(500L shl minOf(tries++, 10), RETRY_MAX_MS))
    // In a call one hears it at once; otherwise it is mostly back before anyone notices
    set(state.copy(status = if (state.call != null) Status.RECONNECTING else state.status, rings = emptyList()))
  }

  private fun send(type: String, callId: String? = null): Boolean = send(JSONObject().put("type", type).put("callId", callId))

  private fun send(message: JSONObject): Boolean = ws?.send(message.toString()) ?: false

  // ── Messages from the backend ─────────────────────────────────────────

  private fun other(m: JSONObject): Other {
    val client = m.optJSONObject("client")
    val callId = m.optString("callId")
    return Other(
        callId = callId,
        name = client?.text("name"),
        phone = client?.text("phone"),
        patient = m.optJSONObject("patient")?.text("name"),
        aiAnswers = m.optBoolean("aiAnswers"),
        saved = (state.rings + listOfNotNull(state.call?.other)).firstOrNull { it.callId == callId }?.saved,
    )
  }

  /** Puts the saved name on the call once it is found, wherever the call is by then. */
  private fun nameIt(other: Other) {
    if (other.saved != null || other.phone == null) return
    names.find(other.phone) { saved ->
      val named = { it: Other -> if (it.callId == other.callId) it.copy(saved = saved) else it }
      set(state.copy(rings = state.rings.map(named), call = state.call?.let { it.copy(other = named(it.other)) }))
    }
  }

  private fun receive(m: JSONObject) {
    val callId = m.text("callId")
    val without = state.rings.filter { it.callId != callId }
    when (m.optString("type")) {
      "ready" -> {
        connecting = false
        ready = true
        tries = 0
        main.removeCallbacks(slow)
        slowing = false
        main.removeCallbacks(lost)
        set(state.copy(status = Status.ONLINE, rings = emptyList()))
        // A call that goes on is named straight after "ready"
        if (state.call != null) main.postDelayed(lost, 1500)
        main.removeCallbacks(doubt)
        if (waking) {
          main.removeCallbacks(sleep)
          main.postDelayed(sleep, ANNOUNCE_MS)
        }
        dialNow()
      }
      "ringing" -> {
        val ring = other(m)
        awoken()
        set(state.copy(rings = without + ring))
        nameIt(ring)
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
        if (state.call?.other?.callId == callId) {
          val why = m.text("detail")?.let { "The call did not go through: $it" }
          return callOver(why ?: ENDED[reason] ?: "Call ended")
        }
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
    awoken()
    val connected = m.optString("type") == "connected"
    val before = state.call?.takeIf { it.other.callId == m.optString("callId") }
    val call =
        ActiveCall(
            other = other(m),
            incoming = m.optString("direction") == "inbound",
            connected = connected,
            ringing = !connected && m.optBoolean("phoneRings"),
            since = if (before?.connected == true) before.since else SystemClock.elapsedRealtime(),
        )
    if (line == null) {
      wantsSpeaker = false
      line = PhoneLine(context, lineEvents).also { it.open(call.other.title, call.other.phone, call.incoming) }
    }
    if (connected && !call.incoming && before?.connected != true) line?.connected()
    set(state.copy(rings = rings, call = call))
    nameIt(call.other)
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
    if (busy) CallService.refresh(context)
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

  /** Calls a client, about one patient if given. */
  fun dial(clientId: String, patientId: String?) = dial(JSONObject().put("clientId", clientId).put("patientId", patientId))

  /** Calls any number, as the dialer has it. */
  fun dialNumber(phone: String) = dial(JSONObject().put("phone", phone))

  /** While still connecting, the call waits for that. */
  private fun dial(whom: JSONObject) {
    if (state.call != null) return notice("Finish the call you are on first")
    if (!session.wantsOnline) return notice("Go online first, then call again")
    toDial = whom.put("type", "dial")
    main.removeCallbacks(tooLate)
    main.postDelayed(tooLate, DIAL_WAIT_MS)
    dialNow()
    if (toDial == null) return
    notice("Connecting. The call starts in a moment.")
    if (ws == null && !connecting) connectSoon(0) // don't wait for the next try
  }

  private fun dialNow() {
    val call = toDial ?: return
    if (!ready) return
    // Not from the pocket: the microphone opens only while the app is on screen
    if (MainActivity.visible && !send(call)) return
    toDial = null
    main.removeCallbacks(tooLate)
  }

  /** From CallActivity only: the microphone may be opened just while the app is on screen. */
  fun accept(callId: String) {
    if (state.call != null || state.rings.none { it.callId == callId } || accepting == callId) return
    accepting = callId
    ringer.stop()
    CallService.refresh(context, accepting = true)
    if (!send("accept", callId)) accepting = null
    settle()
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
      stayAwake() // the backend still has to hear of it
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
          "busy" to "The line is busy",
          "rejected" to "The call was declined",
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
                    .put("ringing", it.ringing)
                    .put("seconds", (SystemClock.elapsedRealtime() - it.since) / 1000)
              } ?: JSONObject.NULL,
          )
          .toString()

  fun openCallScreen() {
    if (state.call != null || state.rings.isNotEmpty()) CallActivity.show(context)
  }
}
