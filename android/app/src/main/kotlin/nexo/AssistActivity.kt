package nexo

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.AlarmClock
import android.provider.Settings
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.TextView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

private val LANGUAGES = listOf(R.id.en to "en-US", R.id.es to "es-ES", R.id.ja to "ja-JP")
private const val MIC = 2

/**
 * What a long press of the side button opens: a sheet over whatever is on screen, already listening.
 * An alarm is set here on the phone (AlarmCore); anything else goes to a new card with the words in it.
 */
class AssistActivity : Activity() {
    private var ears: SpeechRecognizer? = null
    private var pending: AlarmCore.Pending? = null
    private var listenOnResume = false
    private var asking = false

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        setContentView(R.layout.assist)
        window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
        findViewById<View>(R.id.outside).setOnClickListener { finish() }
        fun go(id: Int, path: String) = findViewById<View>(id).setOnClickListener { startActivity(page(this, path)); finish() }
        go(R.id.chat, "#/chat"); go(R.id.voice, "?add=voice"); go(R.id.card, "?add=1"); go(R.id.today, "")
        for ((id, tag) in LANGUAGES) findViewById<View>(id).setOnClickListener { prefs().edit().putString("speech", tag).apply(); marks(); listen() }
        findViewById<View>(R.id.again).setOnClickListener { listen() }
        marks()
        say(getString(R.string.say_hint))
        listenOnResume = b == null
    }
    /** A second long press while the sheet is up starts again. */
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); setIntent(i); pending = null; listenOnResume = true }
    override fun onResume() {
        super.onResume(); show(false); show(true)
        if (!listenOnResume) return
        listenOnResume = false
        // Test builds only: the virtual phone cannot hear, so the words come with the intent.
        val typed = if (BuildConfig.EMU) intent.getStringExtra("said") else null
        if (typed != null) typed.split('|').forEach { heard(listOf(it)) } else listen()
    }
    override fun onPause() { super.onPause(); hush() }

    private fun prefs() = getSharedPreferences("sheet", MODE_PRIVATE)
    private fun language() = prefs().getString("speech", null)
        ?: LANGUAGES.map { it.second }.firstOrNull { it.startsWith(Locale.getDefault().language) } ?: "en-US"
    private fun marks() {
        for ((id, tag) in LANGUAGES) findViewById<TextView>(id).run {
            val on = tag == language()
            isSelected = on
            setBackgroundResource(if (on) R.drawable.tile_main else R.drawable.tile)
            setTextColor(getColor(if (on) R.color.on else R.color.ink))
        }
    }

    private fun status(text: String, under: String = "") {
        findViewById<TextView>(R.id.status).text = text
        findViewById<TextView>(R.id.heard).run { this.text = under; visibility = if (under.isEmpty()) View.GONE else View.VISIBLE }
    }
    private fun say(under: String) = status(getString(R.string.listen), under)

    private fun hush() { ears?.run { cancel(); destroy() }; ears = null }

    private fun listen() {
        hush()
        findViewById<View>(R.id.choices).visibility = View.GONE
        button(R.string.listen) { listen() }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            status(getString(R.string.say_no_mic))
            button(R.string.allow) {
                // Once Android stops asking, only its settings page can allow it.
                if (prefs().getBoolean("asked", false) && !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO))
                    startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
                else ask()
            }
            if (!prefs().getBoolean("asked", false)) ask()
            return
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { status(getString(R.string.say_no_service)); return }
        val r = SpeechRecognizer.createSpeechRecognizer(this)
        ears = r
        r.setRecognitionListener(object : RecognitionListener {
            override fun onResults(b: Bundle) {
                if (ears !== r) return
                val all = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION).orEmpty().filter { it.isNotBlank() }
                hush()
                if (all.isEmpty()) status(getString(R.string.say_nothing), getString(R.string.say_hint)) else heard(all)
            }
            override fun onPartialResults(b: Bundle) {
                if (ears === r) b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.takeIf { it.isNotBlank() }?.let { status(getString(R.string.say_listening), it) }
            }
            override fun onError(e: Int) {
                if (ears !== r) return
                hush()
                status(getString(when (e) {
                    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> R.string.say_nothing
                    SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> R.string.say_language
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> R.string.say_no_mic
                    else -> R.string.say_failed
                }), getString(R.string.say_hint))
            }
            override fun onReadyForSpeech(p: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(v: Float) {}
            override fun onBufferReceived(b: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(t: Int, p: Bundle?) {}
        })
        val tag = language()
        val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, tag)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
        // Android 14 can follow him into one of the other two.
        if (Build.VERSION.SDK_INT >= 34) {
            val all = ArrayList(LANGUAGES.map { it.second })
            i.putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_DETECTION, true)
                .putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_DETECTION_ALLOWED_LANGUAGES, all)
                .putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_SWITCH, RecognizerIntent.LANGUAGE_SWITCH_BALANCED)
                .putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES, all)
        }
        status(getString(R.string.say_listening), getString(R.string.say_hint))
        r.startListening(i)
    }

    private fun ask() {
        if (asking) return
        asking = true
        prefs().edit().putBoolean("asked", true).apply()
        requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), MIC)
    }
    override fun onRequestPermissionsResult(code: Int, p: Array<out String>, r: IntArray) {
        asking = false
        if (r.firstOrNull() == PackageManager.PERMISSION_GRANTED) listenOnResume = true
    }

    private fun button(text: Int, go: () -> Unit) = findViewById<TextView>(R.id.again).run { setText(text); setOnClickListener { go() } }

    private fun heard(all: List<String>) {
        val words = all.first()
        val now = LocalDateTime.now()
        val under = getString(R.string.say_heard, words)
        findViewById<View>(R.id.choices).visibility = View.GONE
        when (val h = AlarmCore.hearAll(all, now, pending)) {
            is AlarmCore.Heard.Ring -> ring(h.at, under)
            is AlarmCore.Heard.No -> { pending = null; status(h.why, under) }
            is AlarmCore.Heard.Ask -> {
                pending = h.pending
                status(h.why, under)
                if (h.choices.size == 2) {
                    findViewById<View>(R.id.choices).visibility = View.VISIBLE
                    listOf(R.id.first, R.id.second).zip(h.choices).forEach { (id, at) ->
                        findViewById<TextView>(id).run { text = at.format(DateTimeFormatter.ofPattern("HH:mm")); setOnClickListener { hush(); ring(at, under) } }
                    }
                }
                // Listens for the answer by itself; test builds get it from the intent.
                if (!(BuildConfig.EMU && intent.hasExtra("said"))) window.decorView.postDelayed({ if (!isFinishing && hasWindowFocus() && pending != null && ears == null) { listen(); status(h.why, under) } }, 600)
            }
            AlarmCore.Heard.Other -> { startActivity(page(this, "?add=1#say=" + Uri.encode(words))); finish() }
        }
    }

    private fun ring(at: LocalDateTime, under: String) {
        pending = null
        findViewById<View>(R.id.choices).visibility = View.GONE
        // A time picked long after it was offered may have gone by, and the clock would take it for the next day.
        val now = LocalDateTime.now()
        if (!at.isAfter(now)) { status(getString(R.string.say_failed), under); return }
        val set = Intent(AlarmClock.ACTION_SET_ALARM)
            .putExtra(AlarmClock.EXTRA_HOUR, at.hour).putExtra(AlarmClock.EXTRA_MINUTES, at.minute)
            .putExtra(AlarmClock.EXTRA_MESSAGE, "Nexo").putExtra(AlarmClock.EXTRA_SKIP_UI, true)
        if (runCatching { startActivity(set) }.isFailure) { status(getString(R.string.say_no_clock), under); return }
        status(getString(R.string.say_set, AlarmCore.say(at, now)), under)
        button(R.string.alarms) { runCatching { startActivity(Intent(AlarmClock.ACTION_SHOW_ALARMS)) }; finish() }
    }

    /** The same view as the widget, so the timer is handled in one place. */
    private fun show(server: Boolean) {
        scope.launch {
            val s = Store.screen(this@AssistActivity, server)
            withContext(Dispatchers.Main) {
                if (isDestroyed) return@withContext
                val box = findViewById<FrameLayout>(R.id.timer)
                box.removeAllViews()
                box.addView(Show.timer(this@AssistActivity, s).apply(applicationContext, box))
            }
        }
    }
}
