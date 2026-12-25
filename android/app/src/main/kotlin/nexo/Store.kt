package nexo

import android.content.Context
import com.google.android.gms.tasks.Task
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.QuerySnapshot
import com.google.firebase.firestore.SetOptions
import com.google.firebase.firestore.Source
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeoutOrNull
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale

data class NextRow(val id: String, val time: String, val title: String, val sub: String, val until: Long)

/** What the widgets and the notification show. */
sealed interface Screen {
    data object SignedOut : Screen
    /** `next`: the chore planned for today that Start begins. */
    data class Idle(val next: Item?, val name: String, val at: String) : Screen
    /** `here`: Done can log it from here; otherwise it opens Kaji, which asks what is missing. */
    data class Running(val run: Run, val name: String, val usual: Int?, val here: Boolean, val long: Boolean) : Screen
}

object Store {
    private const val HOUSE = "casa"
    private const val CHORES_FRESH = 12 * 3_600_000L
    private val db get() = FirebaseFirestore.getInstance()
    private val one = Mutex()          // two quick taps are handled one after the other, each on what the last one left
    val uid get() = FirebaseAuth.getInstance().currentUser?.uid

    private fun house() = db.collection("households").document(HOUSE)
    private fun timer(uid: String) = house().collection("settings").document("timer-$uid")
    private fun prefs(c: Context) = c.getSharedPreferences("nexo", Context.MODE_PRIVATE)
    fun device(c: Context): String = prefs(c).run { getString("device", null) ?: "android-${(1..4).map { ('a'..'z').random() }.joinToString("")}".also { edit().putString("device", it).apply() } }

    /** The server's answer when it comes soon, else what this phone has saved. */
    private suspend fun DocumentReference.read(server: Boolean): DocumentSnapshot? =
        (if (server) soon { get(Source.SERVER) } else null) ?: saved { get(Source.CACHE) } ?: if (server) null else soon { get(Source.SERVER) }
    private suspend fun Query.read(server: Boolean): QuerySnapshot? {
        if (server) soon { get(Source.SERVER) }?.let { return it }
        return saved { get(Source.CACHE) }?.takeIf { !it.isEmpty || server } ?: soon { get(Source.SERVER) }
    }
    private suspend fun <T> soon(t: () -> Task<T>): T? = withTimeoutOrNull(6_000) { runCatching { t().await() }.getOrNull() }
    private suspend fun <T> saved(t: () -> Task<T>): T? = runCatching { t().await() }.getOrNull()

    private class House(val uid: String, val lang: String, val members: Set<String>, val chores: Map<String, Chore>, val plan: List<Item>, val runs: List<Run>, val log: List<Logged>)

    @Suppress("UNCHECKED_CAST")
    private suspend fun load(c: Context, uid: String, server: Boolean): House {
        val p = prefs(c)
        val now = System.currentTimeMillis()
        val doc = timer(uid).read(server)?.data
        val stale = server && now - p.getLong("choresAt", 0) > CHORES_FRESH
        val h = house().read(stale)
        val chores = house().collection("tasks").read(stale)
        if (stale && chores?.metadata?.isFromCache == false) p.edit().putLong("choresAt", now).apply()
        val plan = house().collection("plan").document("current").read(server)
        val log = house().collection("log").whereGreaterThan("at", now - 30 * 3_600_000L).read(server)?.documents.orEmpty()
            .filter { it.get("kind") == "done" }.mapNotNull { Logged(it.get("taskId") as? String ?: return@mapNotNull null, (it.get("at") as? Number)?.toLong() ?: return@mapNotNull null) }
        return House(uid, (h?.get("langs") as? Map<String, String>)?.get(uid) ?: Locale.getDefault().language, (h?.get("members") as? Map<String, Any>)?.keys.orEmpty(),
            chores?.documents.orEmpty().associate { d ->
                d.id to Chore(d.id, d.get("names") as? Map<String, String> ?: emptyMap(), (d.get("priorMinutes") as? Number)?.toInt() ?: 15, d.get("who") as? List<String> ?: emptyList())
            },
            (plan?.get("items") as? List<Map<String, Any?>>).orEmpty().mapNotNull(::item), openRuns(doc), log)
    }
    @Suppress("UNCHECKED_CAST")
    private fun item(m: Map<String, Any?>): Item? = Item(m["id"] as? String ?: return null, m["taskId"] as? String ?: return null, m["uid"] as? String ?: return null,
        (m["start"] as? Number)?.toLong() ?: return null, (m["end"] as? Number)?.toLong() ?: return null, m["pinned"] == true,
        (m["with"] as? List<Map<String, Any?>>).orEmpty().mapNotNull { Rider(it["taskId"] as? String ?: return@mapNotNull null, (it["minutes"] as? Number)?.toInt() ?: 0) })

    private fun day(ms: Long): LocalDate = Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()).toLocalDate()
    private fun today(ms: Long) = day(ms) == LocalDate.now()

    private suspend fun see(h: House): Screen {
        val now = System.currentTimeMillis()
        val r = h.runs.firstOrNull()
        if (r != null) {
            val chore = h.chores[r.taskId]
            val item = h.plan.firstOrNull { it.id == r.itemId }
            // an entry already there means it was finished by an app version that did not close the timer
            val logged = saved { house().collection("log").document(logId(r.id)).get(Source.CACHE) }?.exists() == true
            if (!logged) {
                val long = chore != null && minutesOf(r.elapsed(now)) > forgottenAfter(chore, item)
                val known = chore != null && suggestedToMe(chore, h.plan, h.uid, h.members, ::today) != null
                return Screen.Running(r, chore?.name(h.lang) ?: "", chore?.let { c -> item?.let { ((it.end - it.start) / MIN).toInt() } ?: c.prior }, known && !long, long)
            }
        }
        val next = nextFor(h.uid, h.plan, h.log, ::today)
        return Screen.Idle(next, next?.let { h.chores[it.taskId]?.name(h.lang) ?: it.taskId } ?: "", next?.let { Instant.ofEpochMilli(it.start).atZone(ZoneId.systemDefault()).toLocalTime().toString().take(5) } ?: "")
    }

    suspend fun screen(c: Context, server: Boolean): Screen { val u = uid ?: return Screen.SignedOut; return see(load(c, u, server)) }

    /** One tap. Written to this phone at once, sent when there is signal. False when it has to be finished in Kaji. */
    suspend fun act(c: Context, what: String, runId: String?): Boolean = one.withLock {
        val u = uid ?: return false
        val h = load(c, u, false)
        val now = System.currentTimeMillis()
        val r = h.runs.firstOrNull()
        val dev = device(c)
        fun write(patch: Map<String, Any?>) { timer(u).set(timerDoc(u, patch), SetOptions.merge()) }
        if (what == START) {
            if (r != null) return true
            val i = (see(h) as? Screen.Idle)?.next ?: return true
            write(startPatch(newRunId(now), i.taskId, i.id, now, dev))
            return true
        }
        if (r == null || r.id != runId) return true          // the button belonged to a timer that is over: show what holds now
        when (what) {
            PAUSE -> if (r.pausedAt == null) write(pausePatch(r, now, dev))
            RESUME -> if (r.pausedAt != null) write(resumePatch(r, now, dev))
            DONE -> {
                if (isStartEcho(r, now)) return true
                val s = see(h) as? Screen.Running ?: return true
                val chore = h.chores[r.taskId]
                if (!s.here || chore == null) return false
                val bonus = suggestedToMe(chore, h.plan, u, h.members, ::today) ?: return false
                val b = db.batch()
                logEntries(r, h.plan.firstOrNull { it.id == r.itemId }, u, bonus, now).forEach { (id, e) -> b.set(house().collection("log").document(id), e) }
                b.set(timer(u), timerDoc(u, endPatch(r, now, dev)), SetOptions.merge())
                b.commit()                                     // refused whole if another device finished it first
            }
        }
        true
    }
    suspend fun sent() { withTimeoutOrNull(60_000) { runCatching { db.waitForPendingWrites().await() } } }

    // ---- next up: one small document the PC keeps (relaunch/phone.py)
    suspend fun next(server: Boolean): List<NextRow> {
        val u = uid ?: return emptyList()
        val d = db.collection("users").document(u).collection("meta").document("phone").read(server) ?: return emptyList()
        val now = System.currentTimeMillis()
        return (d.get("rows") as? List<*>).orEmpty().mapNotNull { x ->
            val m = x as? Map<*, *> ?: return@mapNotNull null
            NextRow(m["id"] as? String ?: return@mapNotNull null, m["time"] as? String ?: "", m["title"] as? String ?: "", m["sub"] as? String ?: "", (m["until"] as? Number)?.toLong() ?: 0)
        }.filter { it.until > now }
    }

    // ---- where the PC sends "the timer changed"
    private fun devices(uid: String) = db.collection("users").document(uid).collection("devices")
    /** Tells the PC what this phone can do. `notes`: it shows Nexo's notifications itself, so the web copy on the same phone is not used. */
    suspend fun register(c: Context) {
        val u = uid ?: return
        val token = runCatching { FirebaseMessaging.getInstance().token.await() }.getOrNull() ?: return
        val now = System.currentTimeMillis()
        val what = "$u|$token|${Alarm.allowed(c)}|${Notes.allowed(c)}|${BuildConfig.VERSION_CODE}"
        if (prefs(c).getString("registered", "") == what && now - prefs(c).getLong("registeredAt", 0) < 24 * 60 * MIN) return
        val saved = withTimeoutOrNull(20_000) {
            runCatching { devices(u).document(device(c)).set(mapOf("token" to token, "kind" to "nexo-android", "alarm" to Alarm.allowed(c), "notes" to Notes.allowed(c), "code" to BuildConfig.VERSION_CODE, "at" to now)).await() }.isSuccess
        }
        if (saved == true) prefs(c).edit().putString("registered", what).putLong("registeredAt", now).apply()
    }
    suspend fun signOut(c: Context) {
        uid?.let { u -> withTimeoutOrNull(5_000) { runCatching { devices(u).document(device(c)).delete().await() } } }
        FirebaseAuth.getInstance().signOut()
        prefs(c).edit().remove("choresAt").remove("registered").apply()
    }
}
