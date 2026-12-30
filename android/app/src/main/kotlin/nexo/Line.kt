package nexo

import android.content.Context
import android.net.ConnectivityManager
import android.os.Handler
import android.os.Looper
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import java.time.Instant
import java.time.ZoneId

/** One question to Nexo on the PC and the answer as it grows (Turns). Listens to that one document, and only until the answer is whole. */
class Line(private val c: Context) {
    interface On { fun reply(r: Turns.Reply); fun nobody(why: Why) }
    enum class Why { SIGNED_OUT, OFFLINE, SILENT, STUCK }
    private val hand = Handler(Looper.getMainLooper())
    private var ear: ListenerRegistration? = null
    private var id: String? = null
    private fun turns(uid: String) = FirebaseFirestore.getInstance().collection("users").document(uid).collection("assist")
    private fun online() = c.getSystemService(ConnectivityManager::class.java).activeNetwork != null
    val busy get() = id != null

    /** The sheet is open: the PC reads what it needs while he is still speaking. */
    fun hello(session: String) {
        val u = Store.uid ?: return
        if (online()) turns(u).document(Turns.id(System.currentTimeMillis())).set(Turns.hello(session, Instant.now().toString()))
    }

    fun ask(session: String, turn: Int, readings: List<String>, lang: Lang, local: List<Pair<String, String>>, on: On) {
        stop()
        val u = Store.uid ?: return on.nobody(Why.SIGNED_OUT)
        if (!online()) return on.nobody(Why.OFFLINE)
        val me = Turns.id(System.currentTimeMillis())
        id = me
        val doc = turns(u).document(me)
        fun fail(why: Why) { if (id == me) { stop(); on.nobody(why) } }
        var seen = false
        var last = ""
        doc.set(Turns.new(session, turn, Instant.now().toString(), readings, lang, ZoneId.systemDefault().id, BuildConfig.VERSION_CODE, local))
        hand.postDelayed({ if (!seen) fail(Why.SILENT) }, Turns.NOBODY)
        hand.postDelayed({ fail(Why.STUCK) }, Turns.LONGEST)
        val quiet = Runnable { fail(Why.STUCK) }
        ear = doc.addSnapshotListener { d, e ->
            if (id != me) return@addSnapshotListener
            if (e != null) { fail(Why.SILENT); return@addSnapshotListener }
            val r = Turns.read(d?.data ?: return@addSnapshotListener)
            if (r.status == "new" || r.status == "stop") return@addSnapshotListener
            seen = true
            val what = "${r.status}|${r.note}|${r.say.length}"
            if (what == last) return@addSnapshotListener
            last = what
            hand.removeCallbacks(quiet)
            if (r.over) end() else hand.postDelayed(quiet, Turns.QUIET)
            on.reply(r)
        }
    }
    private fun end() { hand.removeCallbacksAndMessages(null); ear?.remove(); ear = null; id = null }
    /** Interrupted, closed or given up: the PC writes nothing more. */
    fun stop() {
        val i = id; end()
        val u = Store.uid
        if (i != null && u != null) turns(u).document(i).update("status", "stop")
    }
}
