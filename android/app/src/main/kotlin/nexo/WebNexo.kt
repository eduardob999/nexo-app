package nexo

import com.google.firebase.firestore.Blob
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.MetadataChanges
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.security.SecureRandom

/** A command that is not carried out. Its words go back to Nexo. */
class Refused(text: String) : Exception(text)

/**
 * Nexo's line to the Web screen, for as long as the screen is in front of him. Three documents under users/{uid}/phoneweb:
 * `phone` says the screen is open and carries this session's public key, `ask` is one sealed command from the PC, `answer`
 * is what came of it. The PC side is nexo/phoneweb.py. Nothing is written while nothing is asked.
 */
class WebNexo(uid: String, private val off: Boolean, private val act: suspend (JSONObject, suspend (String) -> Unit) -> JSONObject) {
    private val col = FirebaseFirestore.getInstance().collection("users").document(uid).collection("phoneweb")
    private val sid = b64(ByteArray(18).also { SecureRandom().nextBytes(it) })
    private val half = Half()
    private val work = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var ears: ListenerRegistration? = null
    private var last = 0L                    // the highest number taken: a command runs once
    private var job: Job? = null

    private fun here() { col.document("phone").set(if (off) mapOf("sid" to sid, "off" to true) else mapOf("sid" to sid, "pub" to Blob.fromBytes(half.pub))) }

    fun start() {
        for (d in listOf("ask", "answer")) col.document(d).delete()     // left by an app that was stopped
        here()
        if (off) return
        ears = col.addSnapshotListener(MetadataChanges.INCLUDE) { all, _ ->
            if (all == null || all.metadata.isFromCache || all.metadata.hasPendingWrites()) return@addSnapshotListener
            if (all.documents.none { it.id == "phone" }) here()          // the PC took this screen for closed while there was no signal
            val d = all.documents.firstOrNull { it.id == "ask" && it.getString("sid") == sid } ?: return@addSnapshotListener
            take(d.getLong("n") ?: 0, d.getBlob("pub")?.toBytes(), d.getBlob("d")?.toBytes())
        }
    }

    fun stop() {
        ears?.remove(); ears = null
        work.cancel()
        for (d in listOf("phone", "ask", "answer")) col.document(d).delete()
    }

    private fun take(n: Long, pub: ByteArray?, sealed: ByteArray?) {
        if (n <= last || pub == null || sealed == null) return
        val ch = runCatching { half.meet(sid, pub) }.getOrNull() ?: return
        val c = ch.open("ask", n, sealed)?.let { runCatching { JSONObject(String(it)) }.getOrNull() } ?: return
        last = n
        col.document("ask").delete()                                    // tells the PC it was taken
        fun say(k: String, out: JSONObject) { col.document("answer").set(mapOf("sid" to sid, "n" to n, "k" to k, "d" to Blob.fromBytes(ch.seal(k, n, out.toString().toByteArray())))) }
        fun no(text: String?) = say("answer", JSONObject().put("ok", false).put("text", text))
        if (c.optString("do") == "cancel") { job?.cancel(); return say("answer", JSONObject().put("ok", true).put("text", "Withdrawn.")) }
        if (job?.isActive == true) return no("Another command is still running on the phone, perhaps waiting for him.")
        job = work.launch {
            try { say("answer", act(c) { say("wait", JSONObject().put("text", it)) }.put("ok", true)) }
            catch (e: CancellationException) { throw e }
            catch (e: Refused) { no(e.message) }
            catch (e: Exception) { no("That did not work (${e.javaClass.simpleName}).") }
        }
    }
}
