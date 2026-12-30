package nexo

import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

private val VOICE = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()

/** Hears one turn at a time, with the phone's own speech service. */
class Ears(private val c: Context, private val on: On) {
    interface On { fun part(text: String); fun heard(all: List<String>, lang: Lang?); fun nothing(); fun failed(why: Why); fun loud(level: Float) }
    enum class Why { NO_SERVICE, NO_MIC, LANGUAGE, NETWORK, OTHER }
    private var r: SpeechRecognizer? = null
    private val hand = Handler(Looper.getMainLooper())
    val open get() = r != null

    fun stop() { hand.removeCallbacksAndMessages(null); r?.run { cancel(); destroy() }; r = null }
    /** He has finished: use what was heard so far. */
    fun enough() { r?.stopListening() }

    /** `plain`: without following him into another language. `here`: the recogniser on the phone, when the network one fails. */
    fun start(lang: Lang, plain: Boolean = false, here: Boolean = false, again: Boolean = true) {
        stop()
        if (!here && !SpeechRecognizer.isRecognitionAvailable(c)) { on.failed(Why.NO_SERVICE); return }
        val s = if (here) SpeechRecognizer.createOnDeviceSpeechRecognizer(c) else SpeechRecognizer.createSpeechRecognizer(c)
        r = s
        var tongue: Lang? = null
        s.setRecognitionListener(object : RecognitionListener {
            private fun all(b: Bundle) = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION).orEmpty().filter { it.isNotBlank() }
            override fun onResults(b: Bundle) { if (r !== s) return; val x = all(b); stop(); if (x.isEmpty()) on.nothing() else on.heard(x, tongue) }
            override fun onPartialResults(b: Bundle) { if (r === s) all(b).firstOrNull()?.let { on.part(it) } }
            override fun onLanguageDetection(b: Bundle) { if (r === s) tongue = Lang.of(b.getString(SpeechRecognizer.DETECTED_LANGUAGE)) }
            override fun onRmsChanged(v: Float) { if (r === s) on.loud(((v + 2) / 12).coerceIn(0f, 1f)) }
            override fun onError(e: Int) {
                if (r !== s) return
                stop()
                val offline = e == SpeechRecognizer.ERROR_NETWORK || e == SpeechRecognizer.ERROR_NETWORK_TIMEOUT || e == SpeechRecognizer.ERROR_SERVER
                when {
                    e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> on.nothing()
                    e == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> on.failed(Why.NO_MIC)
                    offline && !here && SpeechRecognizer.isOnDeviceRecognitionAvailable(c) -> start(lang, true, true)
                    offline -> on.failed(Why.NETWORK)
                    e == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED || e == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> if (!plain) start(lang, true, here) else on.failed(Why.LANGUAGE)
                    // The service was still letting go of the last turn.
                    again -> hand.postDelayed({ start(lang, plain, here, false) }, 400)
                    else -> on.failed(Why.OTHER)
                }
            }
            override fun onReadyForSpeech(p: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onBufferReceived(b: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(t: Int, p: Bundle?) {}
        })
        val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang.tag).putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true).putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
        // Android 14 can follow him into one of the other two.
        if (Build.VERSION.SDK_INT >= 34 && !plain) {
            val all = ArrayList(Lang.entries.map { it.tag })
            i.putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_DETECTION, true).putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_DETECTION_ALLOWED_LANGUAGES, all)
                .putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_SWITCH, RecognizerIntent.LANGUAGE_SWITCH_BALANCED).putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES, all)
        }
        s.startListening(i)
    }
}

/**
 * Speaks with the phone's own voice, sentence after sentence. `quiet` is called on the main thread when nothing is left to say, also
 * when the phone has no voice for the language or its speech service stops answering, so the conversation never waits for ever.
 */
class Mouth(private val c: Context, private val quiet: () -> Unit, private val noVoice: (Lang) -> Unit) {
    private val hand = Handler(Looper.getMainLooper())
    private var ready: Boolean? = null
    private val waiting = ArrayList<Pair<String, Lang>>()
    private val left = HashSet<String>()
    private var n = 0
    private var lang: Lang? = null
    private var can = true
    private val told = HashSet<Lang>()
    private val tts = TextToSpeech(c) { s -> hand.post { ready = s == TextToSpeech.SUCCESS; val w = waiting.toList(); waiting.clear(); if (w.isEmpty()) check() else w.forEach { say(it.first, it.second) } } }
    private val stuck = Runnable { left.clear(); runCatching { tts.stop() }; quiet() }

    init {
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            private fun end(id: String?) { hand.post { if (left.remove(id)) check() } }
            override fun onStart(id: String?) {}
            override fun onDone(id: String?) = end(id)
            @Deprecated("Deprecated in Java") override fun onError(id: String?) = end(id)
            override fun onError(id: String?, code: Int) = end(id)
        })
    }
    val busy get() = left.isNotEmpty() || waiting.isNotEmpty()
    private fun check() { if (!busy) { hand.removeCallbacks(stuck); quiet() } }

    fun say(text: String, l: Lang) {
        if (text.isBlank()) return
        if (ready == null) { waiting += text to l; hand.removeCallbacks(stuck); hand.postDelayed(stuck, 5_000); return }
        if (ready == true && l != lang) {
            tts.setAudioAttributes(VOICE)
            can = (if (l == Lang.ES) listOf("es-US", "es-MX", "es-ES") else listOf(l.tag)).any { tts.setLanguage(Locale.forLanguageTag(it)) >= TextToSpeech.LANG_AVAILABLE }
            lang = l
        }
        if (ready == false || !can) { if (told.add(l)) noVoice(l); hand.post { check() }; return }
        val id = "n${n++}"
        left += id
        if (tts.speak(text.take(TextToSpeech.getMaxSpeechInputLength() - 1), TextToSpeech.QUEUE_ADD, null, id) != TextToSpeech.SUCCESS) { left -= id; hand.post { check() }; return }
        hand.removeCallbacks(stuck); hand.postDelayed(stuck, 12_000L + left.size * 6_000L + text.length * 160L)
    }
    fun stop() { hand.removeCallbacks(stuck); left.clear(); waiting.clear(); runCatching { tts.stop() } }
    fun close() { stop(); runCatching { tts.shutdown() } }
}

/** Music goes lower while the sheet talks and listens. */
class Focus(c: Context) {
    private val m = c.getSystemService(AudioManager::class.java)
    private val ask = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(VOICE).build()
    private var held = false
    val music = m.isMusicActive
    fun take() { if (!held) held = m.requestAudioFocus(ask) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED }
    fun give() { if (held) m.abandonAudioFocusRequest(ask); held = false }
    /** On silent or vibrate he does not want a voice out of the speaker. In his ears it bothers nobody. */
    val hushed get() = m.ringerMode != AudioManager.RINGER_MODE_NORMAL && m.getDevices(AudioManager.GET_DEVICES_OUTPUTS).none { it.type in EARS }
    private companion object { val EARS = setOf(AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_BLE_HEADSET, AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_HEARING_AID) }
}
