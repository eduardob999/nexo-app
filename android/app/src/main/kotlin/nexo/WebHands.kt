package nexo

import android.app.AlertDialog
import android.os.SystemClock
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.webkit.WebView
import android.widget.TextView
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener

/** Nexo's hands on the Web screen: one command at a time, in his sight. assets/page.js does the part inside the page. */
class WebHands(private val on: WebActivity) {
    /** While true, whatever the page does next is Nexo's doing, so nothing leaves for another app by itself. */
    var busy = false; private set
    private val script by lazy { on.assets.open("page.js").bufferedReader().readText() }
    private var read: Pair<Tab, String>? = null             // the tab of the last read, and the name its controls are kept under
    private var waiting: CompletableDeferred<String?>? = null
    private var asking: AlertDialog? = null
    private var doing: Int? = null

    suspend fun act(c: JSONObject, wait: suspend (String) -> Unit): JSONObject {
        busy = true
        doing = when (c.optString("do")) { "read", "status", "tabs" -> R.string.web_does_read; "open" -> R.string.web_does_open; "click" -> R.string.web_does_click; "fill" -> R.string.web_does_fill; else -> R.string.web_does_other }
        redraw()
        try { return go(c, wait) } finally { busy = false; gone.run { on.findViewById<View>(R.id.nexo).let { it.removeCallbacks(this); it.postDelayed(this, 2500) } } }
    }
    private val gone = Runnable { if (!busy) { doing = null; redraw() } }

    /** The sign that Nexo is at work, with the way to stop it. */
    fun redraw() {
        val d = doing
        on.findViewById<View>(R.id.nexo).run { removeCallbacks(gone); visibility = if (d == null) View.GONE else View.VISIBLE; if (d != null && !busy) postDelayed(gone, 2500) }
        if (d != null) on.findViewById<TextView>(R.id.nexoText).setText(d)
        on.findViewById<TextView>(R.id.nexoDo).run { setText(R.string.web_nexo_stop); setOnClickListener { on.allowNexo(false) } }
    }
    /** He left the screen, or stopped Nexo. */
    fun leave() { read = null; doing = null; asking?.dismiss(); waiting?.complete(null); redraw() }
    fun boxed() { waiting?.complete(null) }

    private suspend fun go(c: JSONObject, wait: suspend (String) -> Unit): JSONObject {
        val what = c.optString("do")
        if (what == "status" || what == "tabs") return JSONObject().put("text", "The screen is open and Nexo may act on it.").put("tabs", tabs())
        if (what == "read") return page(c.optInt("limit", 6000))
        if (on.box != null) throw Refused("The page shows a box, which is his to answer. Run read to see it.")
        when (what) {
            "open" -> {
                val u = c.optString("url").takeIf { isWeb(it) } ?: throw Refused("Not an address.")
                if (isGoogleSignIn(u)) { on.load(u); throw Refused("Google's sign-in does not work here. He is offered to open it in Chrome, where Nexo cannot follow.") }
                if (c.optBoolean("new") && on.tab.url.isNotEmpty()) on.newTab() ?: throw Refused("Too many tabs are open.")
                on.load(u)
            }
            "back" -> { val w = web(); if (!w.canGoBack()) throw Refused("There is nothing to go back to."); w.goBack() }
            "tab" -> on.show(on.tabs.firstOrNull { it.id == c.optInt("id") } ?: throw Refused("No such tab. Run tabs."))
            "scroll" -> { val r = js(JSONObject().put("op", "scroll").put("dy", c.optDouble("dy", 500.0))); return JSONObject().put("text", "Scrolled ${r.optInt("moved")}. ${r.optInt("left")} left below.") }
            "click" -> click(c, wait)
            "fill" -> if (!fill(c, wait)) return JSONObject().put("text", "Filled.")
            else -> throw Refused("Unknown command $what.")
        }
        settle()
        return page(1500)
    }

    private fun web(): WebView = on.tab.view?.takeIf { on.tab.url.isNotEmpty() } ?: throw Refused("No page is open in this tab.")
    private fun tabs() = JSONArray().apply { for (t in on.tabs) put(JSONObject().put("id", t.id).put("url", t.url.substringBefore('#').substringBefore('?').take(300)).put("title", t.title.take(120)).put("on", t === on.tab)) }

    private suspend fun page(limit: Int): JSONObject {
        on.box?.let { return JSONObject().put("text", "The page shows a box, which is his to answer: $it") }
        on.tab.failed?.let { throw Refused("The page did not open: " + it.replace('\n', ' ')) }
        val key = "_" + b64(ByteArray(9).also { java.security.SecureRandom().nextBytes(it) })
        val t = on.tab
        val p = js(JSONObject().put("op", "read").put("key", key).put("limit", limit.coerceIn(1, 100_000)))
        read = t to key
        return JSONObject().put("page", p)
    }

    /** Runs one step of page.js in the page in front. */
    private suspend fun js(a: JSONObject): JSONObject {
        val got = CompletableDeferred<String?>()
        waiting = got
        web().evaluateJavascript("($script)($a)") { got.complete(it) }
        val raw = withTimeoutOrNull(8000) { got.await() } ?: throw Refused(if (on.box != null) "The page opened a box, which is his to answer. Run read to see it." else "The page did not answer.")
        return JSONTokener(raw).nextValue() as? JSONObject ?: throw Refused("The page did not let itself be read.")
    }
    private suspend fun step(op: String, c: JSONObject, name: String? = null, text: String? = null): JSONObject {
        val key = read?.takeIf { it.first === on.tab }?.second ?: throw Refused("Run read first: the numbers come from it.")
        val r = js(JSONObject().put("op", op).put("key", key).put("n", c.optInt("n")).put("name", name).put("text", text))
        if (r.optBoolean("changed")) throw Refused("The page changed. Run read again.")
        if (r.optBoolean("gone")) throw Refused("No such control now. Run read again.")
        return r
    }

    private suspend fun click(c: JSONObject, wait: suspend (String) -> Unit) {
        val a = step("about", c)
        val name = a.optString("name")
        if (a.optString("kind") == "file") throw Refused("Only he can choose a file. Ask him.")
        if (a.optBoolean("disabled")) throw Refused("That control is switched off on the page.")
        if (isLoss(name) && !a.optBoolean("search")) allow(on.getString(R.string.web_ask_press, name, a.optString("host")), c, wait)
        val at = step("aim", c, name)
        if (at.has("x")) {
            touch(web(), at.getDouble("x"), at.getDouble("y"))
            for (i in 1..8) {
                delay(100)
                if (on.box != null || on.tab.loading) return
            }
            // on the page it led to, there is no trace of the touch, and that is an answer too
            val g = runCatching { js(JSONObject().put("op", "landed").put("key", read!!.second)) }.getOrNull() ?: return
            if (g.optBoolean("on") || g.optBoolean("fresh")) return   // fresh: another page is there already
            if (on.box != null || on.tab.loading) return
        }
        step("press", c, name)                             // something lies over it, or the touch was thrown away
    }
    private fun touch(w: WebView, x: Double, y: Double) {
        val t = SystemClock.uptimeMillis(); val px = (x * w.width).toFloat(); val py = (y * w.width).toFloat()
        for ((k, late) in listOf(MotionEvent.ACTION_DOWN to 0L, MotionEvent.ACTION_UP to 60L)) MotionEvent.obtain(t, t + late, k, px, py, 0).run { source = InputDevice.SOURCE_TOUCHSCREEN; w.dispatchTouchEvent(this); recycle() }
    }

    /** True when Enter was pressed too, so the page may be another now. */
    private suspend fun fill(c: JSONObject, wait: suspend (String) -> Unit): Boolean {
        val a = step("about", c)
        val name = a.optString("name")
        if (a.optBoolean("secret")) throw Refused("Only he can type here: a password, a code or a card. Ask him.")
        if (!a.optBoolean("textual") && a.optString("kind") != "select") throw Refused("That is not a field.")
        val r = step("fill", c, name, c.optString("text"))
        if (r.optBoolean("none")) throw Refused("It has no such choice.")
        if (!r.optBoolean("done")) throw Refused("The field does not take text now.")
        if (!c.optBoolean("enter")) return false
        val button = a.optString("enter")
        if (!a.optBoolean("search") && isLoss("$name ${on.tab.title} $button")) allow(on.getString(R.string.web_ask_enter, button.ifEmpty { name }, a.optString("host")), c, wait)
        if (step("about", c).run { optString("name") != name || optString("enter") != button }) throw Refused("The page changed. Enter was not pressed.")
        web().run { requestFocus(); for (k in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) dispatchKeyEvent(KeyEvent(k, KeyEvent.KEYCODE_ENTER)) }
        return true
    }

    /** Shows him the press, in the page's own words. Goes on only when he taps Allow. */
    private suspend fun allow(what: String, c: JSONObject, wait: suspend (String) -> Unit) {
        val said = CompletableDeferred<Boolean?>()
        val why = c.optString("why").takeIf { it.isNotBlank() }?.let { "\n\n" + on.getString(R.string.web_ask_why, it.take(200)) }.orEmpty()
        val d = AlertDialog.Builder(on).setTitle(R.string.web_ask).setMessage(what + why)
            .setPositiveButton(R.string.allow) { _, _ -> said.complete(true) }.setNegativeButton(R.string.web_ask_no) { _, _ -> said.complete(false) }
            .setOnDismissListener { said.complete(false) }.create()
        d.setCanceledOnTouchOutside(false)
        d.show()
        d.getButton(AlertDialog.BUTTON_POSITIVE).filterTouchesWhenObscured = true      // nothing may lie over it when he taps
        asking = d
        try {
            wait("He is asked on the phone to allow this press. Waiting for his answer.")
            when (withTimeoutOrNull((c.optDouble("timeout", 600.0) * 1000).toLong()) { said.await() }) {
                true -> Unit
                false -> throw Refused("He did not allow it. Nothing was pressed.")
                null -> throw Refused("He did not answer. Nothing was pressed.")
            }
        } finally { asking = null; d.dismiss() }
    }

    private suspend fun settle() {
        delay(700)
        for (i in 1..120) { if (!on.tab.loading || on.box != null) break; delay(100) }
        delay(300)
    }
}
