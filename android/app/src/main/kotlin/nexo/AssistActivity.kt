package nexo

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.AlarmClock
import android.provider.ContactsContract
import android.provider.Settings
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.method.LinkMovementMethod
import android.text.style.URLSpan
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDateTime
import java.util.Locale

private const val MIC = 2
private const val PEOPLE = 3
private const val NOTIFY = 4
private const val WHO = 5

/** The conversation, kept for ten minutes after the sheet closes so that "and tomorrow?" still makes sense. Never written to disk. */
private object Talk {
    class Row(val mine: Boolean, var text: String)
    var session = ""; var turn = 0; var at = 0L
    val rows = ArrayList<Row>()
    /** What the phone did by itself since the PC was last asked. */
    val local = ArrayList<Pair<String, String>>()
    var last: Act? = null
    fun open() {
        if (session.isEmpty() || System.currentTimeMillis() - at > Turns.SESSION) { session = Turns.id(System.currentTimeMillis()); turn = 0; rows.clear(); local.clear(); last = null }
        at = System.currentTimeMillis()
    }
}

/**
 * What a long press of the side button opens: a conversation over whatever is on screen, already listening. What the phone can do it does
 * at once (AssistCore, Hands). The rest goes to Nexo on the PC (Line), whose answer is spoken as it arrives. A tap interrupts.
 */
class AssistActivity : Activity(), Ears.On, Line.On {
    private enum class Phase { IDLE, LISTENING, THINKING, SPEAKING }
    private val hand = Handler(Looper.getMainLooper())
    private lateinit var ears: Ears
    private lateinit var mouth: Mouth
    private lateinit var line: Line
    private lateinit var hands: Hands
    private lateinit var focus: Focus
    private var phase = Phase.IDLE
    private var pending: Pending? = null
    private var chores = false
    private var typed = false
    /** What follows when the voice is done. */
    private var next: (() -> Unit)? = null
    /** Another screen of ours or Android's is on top for a moment, and the conversation goes on after it. */
    private var away = false
    private var start = false
    private var brief = false
    private var turn: Reading? = null
    private var retry: (() -> Unit)? = null
    private val script = ArrayDeque<String>()
    /** An alarm, timer or reminder about to be set. A set one is awkward to take back, so its time is shown large first. */
    private class Trial(var act: Act, val lang: Lang, val all: List<String>, val then: (() -> Unit)?) {
        /** Seconds until it is set by itself. Null while he speaks, or when nothing is set without his tap. */
        var left: Int? = null
        /** He said the time is wrong: closing the sheet then sets nothing. */
        var wrong = false
    }
    private var trial: Trial? = null

    private class Reading(val words: List<String>, val lang: Lang) { val reader = Turns.Reader(); var row: Talk.Row? = null; var said = false; var acts = emptyList<Act>(); var over = false; var ask = false }

    private fun <T : View> v(id: Int): T = findViewById(id)
    private fun prefs() = getSharedPreferences("sheet", MODE_PRIVATE)
    private var lang: Lang
        get() = Lang.of(prefs().getString("speech", null)) ?: Lang.of(Locale.getDefault().language) ?: Lang.EN
        set(l) = prefs().edit().putString("speech", l.tag).apply()
    private val locked get() = getSystemService(KeyguardManager::class.java).isKeyguardLocked
    /** TalkBack reads the screen itself. Two voices at once help nobody. */
    private val talkBack get() = getSystemService(AccessibilityManager::class.java).isTouchExplorationEnabled
    private val aloud get() = prefs().getBoolean("aloud", true) && (!focus.hushed || prefs().getBoolean("aloudOnSilent", false)) && !talkBack

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        setShowWhenLocked(true)
        setContentView(R.layout.assist)
        window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
        ears = Ears(this, this); line = Line(this); hands = Hands(this); focus = Focus(this)
        mouth = Mouth(this, { spoken() }, { status(lang.noVoice()) })
        v<View>(R.id.sheet).setOnApplyWindowInsetsListener { s, w ->
            val i = w.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime() or WindowInsets.Type.displayCutout())
            s.setPadding(px(16) + i.left, px(8), px(16) + i.right, i.bottom); w
        }
        v<View>(R.id.outside).setOnClickListener { leave() }
        v<View>(R.id.close).setOnClickListener { leave() }
        fun go(id: Int, path: String) = v<View>(id).setOnClickListener { free { startActivity(page(this, path)); finish() } }
        go(R.id.chat, "#/chat"); go(R.id.note, "?add=voice"); go(R.id.card, "?add=1"); go(R.id.today, "")
        v<View>(R.id.language).setOnClickListener { lang = Lang.entries[(lang.ordinal + 1) % 3]; words(); if (!typed) listen() }
        v<View>(R.id.voice).setOnClickListener {
            val on = aloud
            prefs().edit().putBoolean("aloud", !on || focus.hushed).putBoolean("aloudOnSilent", if (focus.hushed) !on else prefs().getBoolean("aloudOnSilent", false)).apply()
            if (on && mouth.busy) { mouth.stop(); spoken() }
            words()
        }
        v<View>(R.id.mic).setOnClickListener { press() }
        v<View>(R.id.set).setOnClickListener { commit() }
        v<View>(R.id.drop).setOnClickListener { drop() }
        v<View>(R.id.redo).setOnClickListener { redo() }
        for (id in listOf(R.id.rows, R.id.start)) v<View>(id).setOnClickListener { if (phase == Phase.SPEAKING) press() }
        v<View>(R.id.keys).setOnClickListener { if (typed) { typing(false); listen() } else typing(true) }
        // Enter sends, and long words still wrap: the many-lines input type would turn the key into a new line.
        v<EditText>(R.id.type).run { setRawInputType(android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or android.text.InputType.TYPE_TEXT_FLAG_AUTO_CORRECT) }
        v<EditText>(R.id.type).setOnEditorActionListener { _, a, e -> if (a == EditorInfo.IME_ACTION_SEND || e?.keyCode == android.view.KeyEvent.KEYCODE_ENTER && e.action == android.view.KeyEvent.ACTION_DOWN) { send(); true } else false }
        Talk.open()
        if (locked) v<View>(R.id.more).visibility = View.GONE else { while (Talk.rows.size > 2) Talk.rows.removeAt(0); Talk.rows.forEach(::draw); if (Talk.rows.isNotEmpty()) begun() }
        words(); phase(Phase.IDLE)
        start = b == null
        if (!locked && start) line.hello(Talk.session)
        if (!locked) show()
        script(intent)
    }
    /** A second long press while the sheet is up starts again. */
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); setIntent(i); leftBehind(); quiet(); pending = null; choices(emptyList()); start = true; script(i) }
    /** Test builds only: the virtual phone cannot hear, so the words come with the intent. '|' parts turns, '~' parts readings of one. */
    private fun script(i: Intent) { script.clear(); if (BuildConfig.EMU) i.getStringExtra("said")?.split('|')?.let { script += it } }

    override fun onResume() {
        super.onResume()
        away = false
        if (start) { start = false; if (typed) typing(false); listen() }
    }
    override fun onStop() { super.onStop(); if (!away && !isChangingConfigurations) { leftBehind(); finish() } }
    override fun onDestroy() { hand.removeCallbacksAndMessages(null); ears.stop(); mouth.close(); line.stop(); focus.give(); super.onDestroy() }
    override fun onUserInteraction() { hand.removeCallbacks(leave) }
    private val leave = Runnable { finish() }
    @Deprecated("Deprecated in Java") override fun onBackPressed() = leave()

    // ---- what is on screen
    private fun px(d: Int) = (d * resources.displayMetrics.density).toInt()
    private fun words() {
        v<TextView>(R.id.greeting).text = lang.greeting(); v<TextView>(R.id.examples).text = lang.examples()
        v<TextView>(R.id.language).run { text = lang.code(); contentDescription = lang.changeLanguage() }
        v<ImageButton>(R.id.voice).run { val on = aloud; setImageResource(if (on) R.drawable.say_voice else R.drawable.say_mute); contentDescription = if (on) lang.voiceOn() else lang.voiceOff() }
        v<View>(R.id.close).contentDescription = lang.close()
        v<ImageButton>(R.id.keys).run { setImageResource(if (typed) R.drawable.say_mic else R.drawable.say_keys); contentDescription = if (typed) lang.tapToSpeak() else lang.keyboard() }
        v<EditText>(R.id.type).hint = lang.typeHere()
        v<TextView>(R.id.chat).text = lang.t("Live chat", "Chat en vivo", "チャット"); v<TextView>(R.id.note).text = lang.t("Voice note", "Nota de voz", "音声メモ")
        v<TextView>(R.id.card).text = lang.t("New card", "Nueva tarjeta", "新しいカード"); v<TextView>(R.id.today).text = lang.t("Today", "Hoy", "今日")
        phase(phase)
    }
    private fun status(text: String) { v<TextView>(R.id.phase).text = text }
    private fun phase(p: Phase, text: String? = null) {
        phase = p
        status(text ?: when (p) { Phase.LISTENING -> lang.listening(); Phase.THINKING -> lang.thinking(); Phase.SPEAKING -> if (aloud) lang.speaking() else ""; Phase.IDLE -> if (typed) "" else lang.tapToSpeak() })
        v<ImageButton>(R.id.mic).run {
            scaleX = 1f; scaleY = 1f
            setImageResource(if (p == Phase.THINKING || p == Phase.SPEAKING) R.drawable.say_stop else if (typed) R.drawable.say_send else R.drawable.say_mic)
            contentDescription = when (p) { Phase.THINKING -> lang.stopHere(); Phase.SPEAKING -> lang.speaking(); Phase.LISTENING -> lang.stopHere(); Phase.IDLE -> if (typed) lang.send() else lang.tapToSpeak() }
        }
        if (p == Phase.IDLE) window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
    private fun begun() { v<View>(R.id.start).visibility = View.GONE; v<View>(R.id.more).visibility = View.GONE }
    private val views = HashMap<Talk.Row, TextView>()
    private fun draw(r: Talk.Row) {
        val t = TextView(this)
        write(t, r.text); t.setTextColor(getColor(R.color.ink)); t.textSize = if (r.mine) 17f else 21f
        val side = LinearLayout.LayoutParams(if (r.mine) LinearLayout.LayoutParams.WRAP_CONTENT else LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
        if (r.mine) { side.gravity = Gravity.END; side.marginStart = px(48); t.setBackgroundResource(R.drawable.said); t.setPadding(px(14), px(8), px(14), px(8)) }
        else { t.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE; t.setLineSpacing(0f, 1.12f) }
        side.topMargin = px(12)
        views[r] = t
        v<LinearLayout>(R.id.rows).addView(t, side)
        down()
    }
    private fun row(mine: Boolean, text: String): Talk.Row { begun(); val r = Talk.Row(mine, text); Talk.rows += r; draw(r); return r }
    private fun rewrite(r: Talk.Row, text: String) { r.text = text; views[r]?.let { write(it, text) }; down() }
    /** Links by their name, "[name](https://...)", and bare addresses. */
    private fun write(t: TextView, text: String) {
        if ("http" !in text) { t.text = text; return }
        val b = SpannableStringBuilder(); var at = 0
        for (m in LINK.findAll(text)) {
            b.append(text, at, m.range.first)
            val name = m.groupValues[1].ifEmpty { Uri.parse(m.value).host ?: m.value }; val from = b.length
            b.append(name).setSpan(URLSpan(m.groupValues[2].ifEmpty { m.value }), from, b.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            at = m.range.last + 1
        }
        b.append(text, at, text.length)
        t.text = b; t.setLinkTextColor(getColor(R.color.accent)); t.movementMethod = LinkMovementMethod.getInstance()
    }
    private val LINK = Regex("\\[([^\\]]+)]\\((https?://[^)\\s]+)\\)|https?://[^\\s)]+")
    private fun down() { val s = v<ScrollView>(R.id.scroll); s.post { s.smoothScrollTo(0, s.getChildAt(0).height) } }
    private fun live(text: String?) { v<TextView>(R.id.live).run { this.text = text; visibility = if (text.isNullOrEmpty()) View.GONE else View.VISIBLE }; if (!text.isNullOrEmpty()) { v<View>(R.id.start).visibility = View.GONE; down() } }
    private fun choices(of: List<Pair<String, () -> Unit>>) {
        val box = v<LinearLayout>(R.id.choices); box.removeAllViews()
        of.forEachIndexed { i, (text, go) ->
            val t = layoutInflater.inflate(R.layout.choice, box, false) as TextView
            t.text = text; t.setBackgroundResource(if (i == 0 || of.size == 2) R.drawable.pill_main else R.drawable.pill); t.setTextColor(getColor(if (i == 0 || of.size == 2) R.color.on else R.color.ink))
            t.setOnClickListener { quiet(); choices(emptyList()); direct = true; go(); direct = false }
            box.addView(t)
        }
        if (of.isNotEmpty()) down()
    }

    // ---- turns of the conversation
    private fun quiet() { hand.removeCallbacks(leave); hand.removeCallbacks(tick); next = null; ears.stop(); mouth.stop(); turn = null; line.stop(); live(null) }
    private fun press() {
        when (phase) {
            Phase.LISTENING -> ears.enough()
            Phase.SPEAKING, Phase.THINKING -> { quiet(); if (typed) phase(Phase.IDLE) else listen() }
            Phase.IDLE -> if (typed) send() else listen()
        }
    }
    private fun typing(on: Boolean) {
        typed = on
        if (on) { quiet(); phase(Phase.IDLE) }
        for (id in listOf(R.id.gap1, R.id.gap2, R.id.even)) v<View>(id).visibility = if (on) View.GONE else View.VISIBLE
        v<View>(R.id.mic).layoutParams = v<View>(R.id.mic).layoutParams.apply { width = px(if (on) 56 else 76); height = width }
        val e = v<EditText>(R.id.type); e.visibility = if (on) View.VISIBLE else View.GONE
        (e.layoutParams as LinearLayout.LayoutParams).marginStart = px(8)
        val keys = getSystemService(InputMethodManager::class.java)
        if (on) { e.requestFocus(); e.post { keys.showSoftInput(e, 0) } } else keys.hideSoftInputFromWindow(e.windowToken, 0)
        words()
    }
    private fun send() { val e = v<EditText>(R.id.type); val s = e.text.toString().trim(); if (s.isEmpty()) return; e.text.clear(); quiet(); turn(listOf(s), null) }

    private fun listen() {
        quiet()
        if (typed) { phase(Phase.IDLE); return }
        script.removeFirstOrNull()?.let { s -> phase(Phase.LISTENING); live(s.substringBefore('~')); hand.postDelayed({ live(null); turn(s.split('~'), null) }, 700); return }
        if (BuildConfig.EMU && intent.hasExtra("said")) { nothing(); return }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { microphone(); return }
        focus.take()
        phase(Phase.LISTENING)
        ears.start(lang)
    }
    private fun microphone() {
        phase(Phase.IDLE, lang.needMic())
        fun ask() { away = true; prefs().edit().putBoolean("asked", true).apply(); requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), MIC) }
        if (!prefs().getBoolean("asked", false)) { ask(); return }
        choices(listOf(lang.allow() to {
            // Once Android stops asking, only its settings page can allow it.
            if (!shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))) else ask()
        }))
    }

    // ---- Ears.On
    override fun part(text: String) { hand.removeCallbacks(tick); live(text) }
    override fun loud(level: Float) { v<View>(R.id.mic).run { val s = 1f + level * .22f; scaleX = s; scaleY = s } }
    override fun heard(all: List<String>, lang: Lang?) { live(null); turn(all, lang) }
    override fun nothing() {
        live(null); focus.give()
        if (trial != null) { phase(Phase.IDLE, trial!!.run { if (wrong) lang.notSetYet() else lang.sayNo() }); count(trial!!.left ?: 3); return }
        val first = Talk.rows.isEmpty()
        phase(Phase.IDLE, if (first) lang.heardNothing() else lang.tapToSpeak())
        // After a finished order and a silence it goes away by itself. An answer he may still be reading stays.
        if (brief && pending == null) hand.postDelayed(leave, 6_000)
    }
    override fun failed(why: Ears.Why) {
        live(null); focus.give()
        if (trial != null) { nothing(); return }
        phase(Phase.IDLE, when (why) { Ears.Why.NO_SERVICE -> lang.noSpeech(); Ears.Why.NO_MIC -> lang.needMic(); Ears.Why.LANGUAGE -> lang.noLanguage(); Ears.Why.NETWORK -> lang.noNet(); Ears.Why.OTHER -> lang.noHearing() })
    }

    private fun turn(all: List<String>, detected: Lang?) {
        hand.removeCallbacks(leave); choices(emptyList()); Talk.at = System.currentTimeMillis()
        val l = tongue(all.first(), detected ?: lang)
        row(true, all.first())
        val t = trial
        val p = pending ?: t?.let { Pending.Trial(it.act) }; pending = null
        val out = AssistCore.hear(all, Ctx(LocalDateTime.now(), l, chores, focus.music, Talk.last), p)
        if (t != null) when (out) {
            Out.Yes -> { commit(); return }
            Out.No, Out.Stop -> { drop(); return }
            Out.Wrong -> { redo(); return }
            // A stray word: the time stands, and the count goes on. A whole question: the time is set, and the question goes on.
            Out.Other -> if (all.first().trim().run { if (l == Lang.JA) length < 6 else split(' ').size < 3 }) { nothing(); return } else set(t)
            is Out.Do -> if (out.fix) { hide(); trial(out.act, t.lang, t.all, t.then); return } else set(t)
            else -> if (out is Out.Ask && out.pending is Pending.Pick && out.choices.all { it.act::class == t.act::class }) hide() else set(t)
        }
        done(all, l, out)
    }

    // ---- the time on trial
    private fun trial(x: Act, l: Lang, all: List<String>, then: (() -> Unit)? = null) {
        quiet(); choices(emptyList()); begun()
        val t = Trial(x, l, all, then); trial = t
        v<TextView>(R.id.redo).text = l.sayAgain(); v<TextView>(R.id.drop).text = l.cancel()
        val steps = if (x is Act.Timer) listOf(-5, -1, 1, 5) else listOf(-60, -5, 5, 60)
        listOf(R.id.step1, R.id.step2, R.id.step3, R.id.step4).zip(steps).forEach { (id, m) ->
            v<TextView>(id).run {
                text = (if (m < 0) "\u2212" else "+") + if (kotlin.math.abs(m) == 60) "1 h" else "${kotlin.math.abs(m)}"
                contentDescription = l.step(m)
                // Long enough to press again: the count starts over with every tap.
                setOnClickListener { quiet(); t.act = AssistCore.shift(t.act, m.toLong(), LocalDateTime.now()); t.wrong = false; paint(); phase(Phase.IDLE, l.sayNo()); count(8) }
            }
        }
        v<View>(R.id.trial).visibility = View.VISIBLE
        t.left = 3
        paint(); down()
        phase(Phase.SPEAKING, l.sayNo())
        val go: () -> Unit = { if (trial === t) hear(t) }
        next = go
        if (aloud && !typed) { focus.take(); mouth.say(l.spoken(l.trial(x, LocalDateTime.now())), l) } else hand.postDelayed({ if (next === go) spoken() }, 200)
    }
    /** He can say "no, 9:10" while it counts down. The count stops as soon as he speaks. */
    private fun hear(t: Trial) {
        if (typed || talkBack) { phase(Phase.IDLE, t.lang.sayNo()); count(3); return }
        if (script.isNotEmpty()) { listen(); return }
        if (!(BuildConfig.EMU && intent.hasExtra("said")) && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { listen(); status(t.lang.sayNo()) } else phase(Phase.IDLE, t.lang.sayNo())
        count(3)
    }
    private fun paint() {
        val t = trial ?: return
        v<TextView>(R.id.kind).text = t.lang.kind(t.act); v<TextView>(R.id.big).text = big(t.act); v<TextView>(R.id.under).text = t.lang.under(t.act, LocalDateTime.now())
        v<TextView>(R.id.set).run { text = t.lang.setIt(t.left); contentDescription = t.lang.setIt(null) }
    }
    /** With TalkBack nothing is set by itself: hearing the screen read takes longer than any count. */
    private fun count(from: Int) {
        val t = trial ?: return
        hand.removeCallbacks(tick)
        t.left = if (talkBack || t.wrong) null else from
        paint()
        if (t.left != null) hand.postDelayed(tick, 1000)
    }
    private val tick: Runnable = object : Runnable {
        override fun run() {
            val t = trial ?: return
            val n = (t.left ?: return) - 1
            if (n <= 0) { commit(); return }
            t.left = n; paint(); hand.postDelayed(this, 1000)
        }
    }
    private fun hide() { hand.removeCallbacks(tick); trial = null; v<View>(R.id.trial).visibility = View.GONE }
    private fun commit() { val t = trial ?: return; quiet(); hide(); act(t.act, t.lang, t.all, sure = true, then = t.then) }
    private fun drop() { val t = trial ?: return; quiet(); hide(); say(t.lang.notSet(), t.lang, t.all.first(), then = t.then) }
    private fun redo() {
        val t = trial ?: return
        quiet(); t.wrong = true; t.left = null; paint()
        phase(Phase.SPEAKING, t.lang.notSetYet())
        val go: () -> Unit = { if (typed) phase(Phase.IDLE, t.lang.notSetYet()) else { listen(); if (phase == Phase.LISTENING) status(t.lang.notSetYet()) } }
        next = go
        if (aloud && !typed) { focus.take(); mouth.say(t.lang.whatTime(), t.lang) } else hand.postDelayed({ if (next === go) spoken() }, 200)
    }
    /** Another order while one is on trial: this one is as good as confirmed. */
    private fun set(t: Trial) { hide(); val d = hands.run(t.act, t.lang); if (d is Hands.Done.Said) { row(false, d.text); Talk.local += t.all.first() to d.text; if (d.ok) Talk.last = t.act } }
    /** Closed by hand while it counts: closing is not Cancel, and an alarm he asked for must not be lost. */
    private fun leave() {
        trial?.takeIf { !it.wrong }?.let { t -> set(t); android.widget.Toast.makeText(applicationContext, Talk.rows.lastOrNull()?.text ?: return@let, android.widget.Toast.LENGTH_LONG).show() }
        finish()
    }
    /** The screen went off or another app came up while it counted. The clock app cannot be opened from behind, so Nexo rings by itself. */
    private fun leftBehind() {
        val t = trial ?: return; hide()
        if (t.wrong) return
        val now = LocalDateTime.now()
        when (val x = t.act) {
            is Act.Alarm -> if (Alarm.allowed(this) && x.days.isEmpty()) Remind.add(this, x.at, "", true, t.lang) else hands.run(x, t.lang)
            is Act.Timer -> if (Alarm.allowed(this)) Remind.add(this, now.plusSeconds(x.seconds), x.label.ifEmpty { t.lang.kind(x) }, true, t.lang) else hands.run(x, t.lang)
            else -> hands.run(x, t.lang)
        }
        Talk.last = t.act
    }
    private fun done(all: List<String>, l: Lang, out: Out) {
        when (out) {
            is Out.Do -> act(out.act, l, all, out.fix)
            is Out.Ask -> { pending = out.pending; say(out.say, l, all.first(), options(out.choices, l, all)) }
            is Out.Tell -> say(out.say, l, all.first())
            is Out.Local -> own(out.what, l, all)
            is Out.Keep -> free { card(out.words) }
            Out.Yes, Out.No, Out.Wrong -> listen()
            Out.Stop -> { Talk.rows.removeLastOrNull(); finish() }
            Out.Other -> if (locked) unlock(l) { ask(all, l) } else ask(all, l)
        }
    }
    private fun options(of: List<Choice>, l: Lang, all: List<String>) = of.map { c -> c.label to { pending = null; act(c.act, l, all) } }
    private fun card(words: String) { startActivity(page(this, "?add=1#say=" + Uri.encode(words))); finish() }

    /** Says and shows a short line, then listens again. */
    private fun say(text: String, l: Lang, asked: String? = null, options: List<Pair<String, () -> Unit>> = emptyList(), voice: String? = null, then: (() -> Unit)? = null) {
        row(false, text)
        if (asked != null) Talk.local += asked to text
        choices(options)
        brief = options.isEmpty()
        speak(voice ?: text, l, then ?: { listen() })
    }
    private fun speak(text: String, l: Lang, then: () -> Unit) {
        next = then
        phase(Phase.SPEAKING)
        if (aloud && !typed) { focus.take(); mouth.say(l.spoken(text), l) }
        else { if (Talk.rows.count { !it.mine } == 1 && focus.hushed && !typed && !talkBack) status(lang.silentPhone()); hand.postDelayed({ if (next === then) spoken() }, if (talkBack) 0 else 900) }
    }
    /** The voice has nothing left. The recogniser would hear the last echo, so it starts a moment later. */
    private fun spoken() {
        val t = turn
        if (t != null && !t.over) { if (phase == Phase.SPEAKING && !line.busy) phase(Phase.IDLE); return }
        val n = next ?: return
        next = null
        if (talkBack || typed) { phase(Phase.IDLE); if (n !== again) n() ; return }
        hand.postDelayed({ if (!isFinishing && phase == Phase.SPEAKING) n() }, 250)
    }
    private val again: () -> Unit = { listen() }

    // ---- doing
    /** A time he has just picked by hand needs no second look. */
    private var direct = false
    private fun act(x: Act, l: Lang, all: List<String>, fix: Boolean = false, sure: Boolean = false, then: (() -> Unit)? = null) {
        if (locked && !Turns.lockSafe(x)) { unlock(l) { act(x, l, all, fix) }; return }
        // Music that was lowered for us would take the order late, or not at all.
        if (x is Act.Media) focus.give()
        if (!sure && !direct && (x is Act.Alarm || x is Act.Timer || x is Act.Remind)) { undoFixed(x, fix); trial(x, l, all, then); return }
        when (val d = hands.run(x, l)) {
            is Hands.Done.Said -> {
                if (d.ok) Talk.last = x
                val left = if (stale != null && x is Act.Alarm) " " + l.oldOne(stale!!) else ""
                stale = null
                val see = listOf(l.alarms() to { free { runCatching { startActivity(Intent(AlarmClock.ACTION_SHOW_ALARMS)) }; finish() } })
                say(d.text + left, l, all.first(), voice = if (sure && d.ok && left.isEmpty() && d.text.length < 160) l.set() else null, then = then, options = if (left.isNotEmpty() || x is Act.Alarm && !d.ok) see else emptyList())
                brief = d.ok && left.isEmpty()
                if (d.clock && x is Act.Alarm && x.days.isEmpty()) hand.postDelayed({
                    val n = hands.nextAlarm()
                    if (!isFinishing && (n == null || n > x.at.plusMinutes(1))) { row(false, l.unsure()); choices(see); brief = false; hand.removeCallbacks(leave) }
                }, 2500)
            }
            is Hands.Done.Go -> {
                focus.give()
                Talk.last = x; Talk.local += all.first() to d.text
                if (d.any.any { i -> runCatching { startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess }) { Talk.rows += Talk.Row(false, d.text); finish() }
                else say(d.none, l, all.first())
            }
            is Hands.Done.Which -> { pending = Pending.Pick(d.of); say(d.say, l, all.first(), options(d.of, l, all)) }
            is Hands.Done.Allow -> {
                away = true; retry = { act(x, l, all, fix, sure || direct, then) }
                if (d.permission == Manifest.permission.READ_CONTACTS) hands.askedPeople = true
                requestPermissions(arrayOf(d.permission), if (d.permission == Manifest.permission.READ_CONTACTS) PEOPLE else NOTIFY)
            }
            is Hands.Done.Pick -> say(l.pickWho(d.name), l, null, listOf(l.t("Pick from contacts", "Elegir en contactos", "連絡先から選ぶ") to { pick(d, l, all) }))
        }
    }
    /** The one he is correcting. What Nexo keeps goes at once; what the clock app has, only he can remove there. */
    private var stale: String? = null
    private fun undoFixed(x: Act, fix: Boolean) {
        val old = Talk.last
        stale = null
        if (!fix) return
        if (old is Act.Remind) Remind.rows(this).lastOrNull { it.at == old.at && it.text == old.text }?.let { Remind.remove(this, it.id) }
        if (old is Act.Alarm && x is Act.Alarm) Remind.rows(this).lastOrNull { it.at == old.at && it.alarm }.let { if (it != null) Remind.remove(this, it.id) else stale = clockOf(old.at) }
    }
    private var who: ((String) -> Unit)? = null
    private fun pick(d: Hands.Done.Pick, l: Lang, all: List<String>) {
        away = true
        who = { n -> hands.remember(d.name, n); act(d.then(n), l, all) }
        if (runCatching { startActivityForResult(Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI), WHO) }.isFailure) { away = false; say(l.t("This phone has no contacts app.", "Este teléfono no tiene una app de contactos.", "連絡先アプリがありません。"), l) }
    }
    @Deprecated("Deprecated in Java") override fun onActivityResult(code: Int, r: Int, i: Intent?) {
        if (code != WHO) return
        val n = i?.data?.takeIf { r == RESULT_OK }?.let { u -> runCatching { contentResolver.query(u, arrayOf(ContactsContract.CommonDataKinds.Phone.NUMBER), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null } }.getOrNull() }
        if (n != null) who?.invoke(n) else listen()
        who = null
    }
    override fun onRequestPermissionsResult(code: Int, p: Array<out String>, r: IntArray) {
        away = false
        val yes = r.firstOrNull() == PackageManager.PERMISSION_GRANTED
        val again = retry; retry = null
        when (code) {
            MIC -> if (yes) listen() else microphone()
            // Without contacts it goes on all the same: he points the person out.
            PEOPLE -> again?.invoke()
            NOTIFY -> if (yes) again?.invoke() else say(lang.refused(false), lang)
        }
    }

    /** Runs it once he has unlocked the phone, or at once when it is not locked. */
    private fun free(go: () -> Unit) { if (locked) unlock(lang, go) else go() }
    private fun unlock(l: Lang, go: () -> Unit) {
        phase(Phase.IDLE, l.unlock())
        away = true
        getSystemService(KeyguardManager::class.java).requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
            override fun onDismissSucceeded() { away = false; go() }
            override fun onDismissCancelled() { away = false; say(l.unlock(), l) }
            override fun onDismissError() { away = false; say(l.unlock(), l) }
        })
    }

    // ---- what this phone knows by itself
    private fun own(o: Own, l: Lang, all: List<String>) {
        if (locked && !Turns.lockSafe(o)) { unlock(l) { own(o, l, all) }; return }
        val now = LocalDateTime.now(); val asked = all.first()
        when (o) {
            Own.TIME -> say(l.time(now), l, asked); Own.DATE -> say(l.date(now), l, asked); Own.BATTERY -> say(l.battery(hands.battery()), l, asked)
            Own.ALARM -> say(l.nextAlarm(hands.nextAlarm(), now), l, asked)
            Own.REMINDERS -> {
                val rows = Remind.rows(this)
                if (rows.isEmpty()) say(l.noReminders(), l, asked)
                else say(rows.take(5).joinToString("\n") { r -> "${l.moment(r.at, now).replaceFirstChar(Char::uppercase)}: ${r.text.ifEmpty { l.t("alarm", "alarma", "アラーム") }}." }, l, asked,
                    rows.take(4).map { r -> l.removeIt(r.text.ifEmpty { clockOf(r.at) }) to { Remind.remove(this, r.id); say(l.removed(r.text.ifEmpty { clockOf(r.at) }), l, asked) } })
            }
            Own.UNDO -> {
                val r = Remind.rows(this).maxByOrNull { it.id }
                when (Talk.last) {
                    is Act.Timer -> act(Act.Timers, l, all)
                    is Act.Alarm -> if (r?.alarm == true) { Remind.remove(this, r.id); say(l.removed(l.moment(r.at, now)), l, asked) } else act(Act.Alarms, l, all)
                    else -> if (r == null) say(l.nothingToUndo(), l, asked) else { Remind.remove(this, r.id); say(l.removed(r.text.ifEmpty { l.moment(r.at, now) }), l, asked) }
                }
            }
            Own.NEXT -> later(l, { Store.next(true) }) { rows -> say(if (Store.uid == null) l.nobody(Line.Why.SIGNED_OUT) else if (rows.isEmpty()) l.nothingNext() else l.nextIs(rows), l, asked) }
            else -> later(l, { chore(o) }) { (text, page) -> if (page) { say(text(l), l, asked, listOf(l.t("Open Kaji", "Abrir Kaji", "Kajiを開く") to { startActivity(page(this, "#/kaji")); finish() })) } else say(text(l), l, asked) }
        }
    }
    private fun <T> later(l: Lang, get: suspend () -> T, then: (T) -> Unit) {
        phase(Phase.THINKING, l.t("One moment", "Un momento", "少々お待ちください"))
        scope.launch { val x = get(); withContext(Dispatchers.Main) { if (!isFinishing && phase == Phase.THINKING) then(x) } }
    }
    private suspend fun chore(o: Own): Pair<(Lang) -> String, Boolean> {
        val c = applicationContext
        val s = Store.screen(c, true)
        if (s is Screen.SignedOut) return Pair({ l -> l.nobody(Line.Why.SIGNED_OUT) }, false)
        val run = s as? Screen.Running
        val name = run?.name ?: (s as? Screen.Idle)?.name.orEmpty()
        val what = when (o) { Own.KAJI_START -> START; Own.KAJI_PAUSE -> PAUSE; Own.KAJI_RESUME -> RESUME; else -> DONE }
        if (if (what == START) run != null || (s as Screen.Idle).next == null else run == null) return Pair({ l -> if (what == START && run != null) l.kaji(Own.KAJI_RESUME, name) else l.kajiNone(o) }, false)
        // Done with a chore that has to be asked about first is finished in Kaji.
        if (what == DONE && run?.here == false || !Store.act(c, what, run?.run?.id)) return Pair({ l -> l.kajiOpen() }, true)
        chores = what != DONE
        Show.all(c, false); Sync.now(c)
        return Pair({ l -> l.kaji(o, name) }, false)
    }

    // ---- Nexo on the PC
    private fun ask(all: List<String>, l: Lang) {
        val t = Reading(all, l); turn = t
        brief = false
        phase(Phase.THINKING)
        Talk.turn++
        val local = Talk.local.toList(); Talk.local.clear()
        line.ask(Talk.session, Talk.turn, all, l, local, this)
    }
    override fun reply(r: Turns.Reply) {
        val t = turn ?: return
        t.over = r.over; t.ask = r.ask
        Talk.at = System.currentTimeMillis()
        val text = r.say.trim()
        if (text.isNotEmpty()) (t.row ?: row(false, text).also { t.row = it }).let { rewrite(it, text) }
        val new = t.reader.next(r.say, r.over)
        if (new.isNotEmpty() && aloud && !typed) { t.said = true; phase(Phase.SPEAKING); focus.take(); new.forEach { mouth.say(t.lang.spoken(it), t.lang) } }
        // A wait is on screen only: a voice that says "searching" delays the answer.
        if (!r.over) { if (r.note.isNotEmpty() && !mouth.busy) phase(Phase.THINKING, r.note) else if (!t.said) phase(Phase.THINKING); return }
        if (r.show.isNotBlank() && r.show.trim() != text) rewrite(t.row ?: row(false, "").also { t.row = it }, listOf(text, plain(r.show)).filter { it.isNotEmpty() }.joinToString("\n\n"))
        val acts = Turns.acts(r.acts, LocalDateTime.now())
        val leaving = acts.filter(Turns::leaves)
        val asked = t.words.first()
        val card = r.cardId?.let { id -> listOf(t.lang.openCard() to { startActivity(page(this, "#/card/$id")); finish() }) }.orEmpty()
        // More than one that opens another screen: he picks, since only one can be on top.
        choices((if (leaving.size > 1) leaving.map { a -> t.lang.label(a, LocalDateTime.now()) to { act(a, t.lang, t.words) } } else emptyList()) + card)
        val silent = acts - leaving.toSet()
        val then: () -> Unit = { when { silent.isNotEmpty() -> several(silent, t.lang, asked, leaving.singleOrNull()); leaving.size == 1 -> act(leaving[0], t.lang, t.words); else -> listen() } }
        turn = null
        if (!t.said || !mouth.busy) { next = then; phase(Phase.SPEAKING); hand.postDelayed({ if (next === then) spoken() }, if (t.said) 0 else 600) } else next = then
        if (typed) { next = null; phase(Phase.IDLE); if (acts.isNotEmpty() && leaving.size < 2) then() }
    }
    /** Alarms and the like the PC understood: those with a time are shown one after another, the others are done at once. */
    private fun several(of: List<Act>, l: Lang, asked: String, after: Act?) {
        val (timed, now) = of.partition { it is Act.Alarm || it is Act.Timer || it is Act.Remind }
        val text = now.mapNotNull { (hands.run(it, l) as? Hands.Done.Said)?.text }.joinToString(if (l == Lang.JA) "" else " ")
        fun step(i: Int) { if (i < timed.size) act(timed[i], l, listOf(asked)) { step(i + 1) } else if (after != null) act(after, l, listOf(asked)) else listen() }
        if (text.isEmpty()) step(0) else say(text, l, asked) { step(0) }
    }
    private fun plain(md: String) = md.trim().replace(Regex("(?m)^#{1,6} +"), "").replace(Regex("\\*\\*([^*]+)\\*\\*"), "$1").replace(Regex("(?m)^[*-] +"), "• ").replace("`", "")

    override fun nobody(why: Line.Why) {
        val t = turn ?: return
        turn = null
        val words = t.words.first(); val l = t.lang
        // The next question starts where this one was: the PC never saw it.
        if (why != Line.Why.STUCK) Talk.turn--
        if (why == Line.Why.STUCK && t.row != null) { say(l.nobody(why), l); return }
        later(l, { if (TODAY.containsMatchIn(Marked(words).text)) Store.next(false) else emptyList() }) { rows ->
            if (rows.isNotEmpty()) { say("${l.nobody(why)} ${l.fromPhone()} ${l.nextIs(rows)}", l); return@later }
            pending = Pending.Keep(words)
            say("${l.nobody(why)} ${l.keepIt()}", l, null, listOfNotNull(l.keep() to { card(words) }, l.again() to { pending = null; ask(t.words, l) }, (l.settings() to { startActivity(Intent(this, SetupActivity::class.java)); finish() }).takeIf { why == Line.Why.SIGNED_OUT }))
        }
    }
    private val TODAY = Regex("\\b(?:what do i have|what's on|my day|que tengo|mi dia)\\b|(?:今日|明日)の予定")

    /** The same view as the widget, so the timer is handled in one place. */
    @SuppressLint("MissingInflatedId")
    private fun show() {
        for (server in listOf(false, true)) scope.launch {
            val s = Store.screen(this@AssistActivity, server)
            withContext(Dispatchers.Main) {
                if (isDestroyed) return@withContext
                chores = s is Screen.Running
                val box = v<FrameLayout>(R.id.timer)
                box.removeAllViews()
                box.addView(Show.timer(this@AssistActivity, s).apply(applicationContext, box))
            }
        }
    }
}
