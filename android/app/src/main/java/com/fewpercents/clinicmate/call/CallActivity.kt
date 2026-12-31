package com.fewpercents.clinicmate.call

import android.annotation.SuppressLint
import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.TextView
import com.fewpercents.clinicmate.MainActivity
import com.fewpercents.clinicmate.R

/** The whole screen of a call, also over the lock screen. */
class CallActivity : Activity() {
  private lateinit var kind: TextView
  private lateinit var name: TextView
  private lateinit var detail: TextView
  private lateinit var note: TextView
  private lateinit var choices: LinearLayout
  private lateinit var ends: LinearLayout
  private var unwatch: (() -> Unit)? = null
  private var shown: List<Any?>? = null
  private var toAccept: String? = null
  private val main = Handler(Looper.getMainLooper())
  private val tick =
      object : Runnable {
        override fun run() {
          showTime(CallCenter.state)
          main.postDelayed(this, 500)
        }
      }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= 27) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    setContentView(build())
    read(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    read(intent)
  }

  private fun read(intent: Intent) {
    if (intent.action == ACCEPT) toAccept = intent.getStringExtra(CallService.CALL_ID)
    intent.action = null // not again when the screen turns
  }

  override fun onStart() {
    super.onStart()
    unwatch = CallCenter.watch(::show)
    main.post(tick)
  }

  override fun onResume() {
    super.onResume()
    toAccept?.let(CallCenter::accept)
    toAccept = null
  }

  override fun onStop() {
    unwatch?.invoke()
    unwatch = null
    main.removeCallbacks(tick)
    super.onStop()
  }

  // ── What is on it ─────────────────────────────────────────────────────

  private fun show(state: State) {
    val call = state.call
    val ring = state.rings.firstOrNull()
    if (call == null && ring == null) return finish()
    val other = call?.other ?: ring!!
    kind.text = if (call == null) "Incoming call" else "ClinicMate"
    name.text = other.title
    // Whose number it is, when the title is the patient
    detail.text =
        listOfNotNull(other.name?.takeIf { it != other.title }, other.phone?.let(::showPhone)?.takeIf { it != other.title }).joinToString("  ")
    note.text =
        when {
          call != null -> ""
          other.aiAnswers -> "If nobody answers, the AI does."
          else -> "The AI is off. If nobody answers, the call is missed."
        }
    showTime(state)

    // Buttons are made again only when something about them changed
    val look = listOf(call?.other?.callId, call?.connected, ring?.callId, state.muted, state.route, state.routes, other.aiAnswers)
    if (look == shown) return
    shown = look
    choices.removeAllViews()
    ends.removeAllViews()
    if (call == null) {
      ends.addView(button(R.drawable.ic_call_end, "Cut", RED) { CallCenter.decline(other.callId) })
      if (other.aiAnswers) ends.addView(button(R.drawable.ic_ai, "Transfer to AI", TEAL) { CallCenter.transfer(other.callId) })
      ends.addView(button(R.drawable.ic_call, "Receive", GREEN) { CallCenter.accept(other.callId) })
      return
    }
    if (call.connected) {
      choices.addView(
          button(if (state.muted) R.drawable.ic_mic_off else R.drawable.ic_mic, if (state.muted) "Muted" else "Mute", chosen(state.muted)) {
            CallCenter.mute(!CallCenter.state.muted)
          }
      )
    }
    if (Route.SPEAKER in state.routes) {
      val on = state.route == Route.SPEAKER
      choices.addView(
          button(R.drawable.ic_speaker, "Speaker", chosen(on)) {
            CallCenter.use(if (on) quiet(state) else Route.SPEAKER)
          }
      )
    }
    if (Route.BLUETOOTH in state.routes) {
      val on = state.route == Route.BLUETOOTH
      choices.addView(
          button(R.drawable.ic_bluetooth, "Bluetooth", chosen(on)) { CallCenter.use(if (on) Route.EARPIECE else Route.BLUETOOTH) }
      )
    }
    if (call.connected && other.aiAnswers) {
      choices.addView(button(R.drawable.ic_ai, "Transfer to AI", chosen(false)) { CallCenter.transfer(other.callId) })
    }
    ends.addView(button(R.drawable.ic_call_end, "Hang up", RED) { CallCenter.hangup() })
  }

  /** Where the sound goes when the speaker is turned off. */
  private fun quiet(state: State) =
      when {
        Route.HEADSET in state.routes -> Route.HEADSET
        Route.BLUETOOTH in state.routes -> Route.BLUETOOTH
        else -> Route.EARPIECE
      }

  private fun showTime(state: State) {
    val call = state.call ?: return
    note.text =
        when {
          state.status != Status.ONLINE -> "Connection lost, trying again…"
          state.held -> "On hold"
          !call.connected -> call.waitingText()
          else -> {
            val seconds = (SystemClock.elapsedRealtime() - call.since) / 1000
            "%d:%02d".format(seconds / 60, seconds % 60)
          }
        }
  }

  private fun build(): View {
    val pad = dp(24)
    val root =
        LinearLayout(this).apply {
          orientation = LinearLayout.VERTICAL
          gravity = Gravity.CENTER_HORIZONTAL
          setBackgroundColor(BACK)
          setPadding(pad, pad * 3, pad, pad * 2)
        }
    if (Build.VERSION.SDK_INT >= 30) {
      root.setOnApplyWindowInsetsListener { view, insets ->
        val bars = insets.getInsets(WindowInsets.Type.systemBars())
        view.setPadding(pad, pad * 2 + bars.top, pad, pad + bars.bottom)
        insets
      }
    }
    kind = text(16f, SOFT)
    name = text(32f, Color.WHITE)
    detail = text(18f, SOFT)
    note = text(18f, Color.WHITE)
    choices = row()
    ends = row()
    listOf(kind, name, detail, note).forEach { root.addView(it, margins(top = 10)) }
    // The rest of the app stays within reach, for example the patient's page
    val back =
        text(16f, SOFT).apply {
          text = "Open ClinicMate"
          setPadding(pad, dp(14), pad, dp(14))
          setOnClickListener { openApp() }
        }
    root.addView(View(this), LinearLayout.LayoutParams(1, 0, 1f))
    root.addView(back, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
    root.addView(choices, margins(top = 16))
    root.addView(ends, margins(top = 32))
    return root
  }

  private fun openApp() {
    val open = { startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)) }
    val keyguard = getSystemService(KeyguardManager::class.java)
    if (!keyguard.isKeyguardLocked) return open()
    keyguard.requestDismissKeyguard(
        this,
        object : KeyguardManager.KeyguardDismissCallback() {
          override fun onDismissSucceeded() = open()
        },
    )
  }

  @SuppressLint("ClickableViewAccessibility")
  private fun button(icon: Int, label: String, color: Int, onClick: () -> Unit): View {
    val size = dp(68)
    val circle = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(color) }
    val image =
        ImageButton(this).apply {
          setImageResource(icon)
          imageTintList = ColorStateList.valueOf(if (color == Color.WHITE) BACK else Color.WHITE)
          background = RippleDrawable(ColorStateList.valueOf(0x40FFFFFF), circle, null)
          contentDescription = label
          setPadding(dp(19), dp(19), dp(19), dp(19))
          scaleType = android.widget.ImageView.ScaleType.FIT_CENTER
          setOnClickListener { onClick() }
        }
    return LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      layoutParams = LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f)
      addView(image, LinearLayout.LayoutParams(size, size))
      addView(text(14f, Color.WHITE).apply { text = label; importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }, margins(top = 8))
    }
  }

  private fun row() = LinearLayout(this).apply { gravity = Gravity.CENTER_HORIZONTAL }

  private fun text(size: Float, color: Int) =
      TextView(this).apply {
        textSize = size
        setTextColor(color)
        gravity = Gravity.CENTER
      }

  private fun margins(top: Int) = LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(top) }

  private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

  private fun chosen(on: Boolean) = if (on) Color.WHITE else RAISED

  companion object {
    const val ACCEPT = "accept"
    private const val BACK = 0xFF0B2B2A.toInt()
    private const val RAISED = 0xFF27504D.toInt()
    private const val SOFT = 0xFFA9C9C6.toInt()
    private const val RED = 0xFFC4281C.toInt()
    private const val GREEN = 0xFF1A8A48.toInt()
    private const val TEAL = 0xFF0F8F88.toInt()

    fun show(context: Context) {
      context.startActivity(
          Intent(context, CallActivity::class.java)
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
      )
    }

    /** Elsewhere the notification does it: Android lets no app come to the front by itself. */
    fun showIfAppIsOpen(context: Context) {
      if (MainActivity.visible) show(context)
    }
  }
}
