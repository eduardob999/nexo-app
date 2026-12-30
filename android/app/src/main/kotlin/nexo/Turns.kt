package nexo

import java.time.LocalDate
import java.time.LocalDateTime
import java.time.temporal.ChronoUnit

/**
 * What the phone and the PC write to each other in users/{uid}/assist/{id}, one document per turn. The PC's side is `nexo-assist`.
 * Nothing here is trusted: an action the PC sends is checked and then done by the same code as one the phone understood itself.
 */
object Turns {
    /** Still not picked up: the PC is off or without network. */
    const val NOBODY = 6_000L
    /** Picked up, then nothing new. A long job changes `note` as it goes. */
    const val QUIET = 60_000L
    const val LONGEST = 180_000L
    /** The sheet opened again within this goes on with the same conversation. */
    const val SESSION = 10 * 60_000L

    fun id(now: Long, rand: () -> Double = Math::random) = "$now" + (1..4).map { "abcdefghijkmnpqrstuvwxyz"[(rand() * 24).toInt().coerceIn(0, 23)] }.joinToString("")

    fun hello(session: String, ts: String) = mapOf<String, Any?>("status" to "hello", "session" to session, "ts" to ts)
    fun new(session: String, turn: Int, ts: String, readings: List<String>, lang: Lang, tz: String, code: Int, local: List<Pair<String, String>>) = mapOf<String, Any?>(
        "status" to "new", "session" to session, "turn" to turn, "ts" to ts, "text" to readings.first().take(2000), "alts" to readings.drop(1).filter { it != readings.first() }.distinct().take(4),
        "lang" to lang.tag, "tz" to tz, "client" to "android", "code" to code, "local" to local.takeLast(8).map { (text, did) -> mapOf("text" to text.take(300), "did" to did.take(300)) })

    data class Reply(val status: String, val say: String, val show: String, val note: String, val ask: Boolean, val cardId: String?, val acts: List<*>) {
        val over get() = status == "done" || status == "error"
    }
    fun read(d: Map<String, Any?>) = Reply(d["status"] as? String ?: "", (d["say"] as? String).orEmpty(), (d["show"] as? String).orEmpty(), (d["note"] as? String).orEmpty(), d["ask"] == true,
        (d["cardId"] as? String)?.takeIf { Regex("[\\w-]{1,80}").matches(it) }, d["acts"] as? List<*> ?: emptyList<Any>())

    private fun time(x: Any?): LocalDateTime? = (x as? String)?.let { s -> runCatching { LocalDateTime.parse(s.take(19)) }.getOrNull() }
    private fun words(x: Any?, most: Int = 300) = (x as? String)?.trim()?.takeIf { it.isNotEmpty() }?.take(most)
    private fun number(x: Any?) = (x as? Number)?.toLong()
    private val PAGE = Regex("(?:#/[\\w./?=&%-]{0,200}|\\?add=(?:1|voice))?")

    /** The ones that make sense, at most four. Unknown ones are left out. */
    fun acts(list: List<*>, now: LocalDateTime): List<Act> = list.mapNotNull { x -> (x as? Map<*, *>)?.let { act(it, now) } }.take(4)

    private fun act(m: Map<*, *>, now: LocalDateTime): Act? {
        fun ahead(k: String, days: Long = 400) = time(m[k])?.takeIf { it > now && ChronoUnit.DAYS.between(now, it) <= days }
        return when (m["do"]) {
            "alarm" -> Act.Alarm(ahead("at") ?: return null)
            "timer" -> Act.Timer(number(m["seconds"])?.takeIf { it in 1..86_400 } ?: return null, words(m["label"], 60) ?: "")
            "remind" -> Act.Remind(ahead("at") ?: return null, words(m["text"]) ?: return null)
            "event" -> {
                val day = (m["start"] as? String)?.takeIf { it.length == 10 }?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
                val start = day?.atStartOfDay() ?: time(m["start"]) ?: return null
                Act.Event(words(m["title"]) ?: return null, start, time(m["end"])?.takeIf { it > start }, words(m["place"]) ?: "", day != null)
            }
            "open" -> Act.Open(words(m["app"], 60) ?: return null)
            "nav" -> Act.Nav(words(m["to"]) ?: return null)
            "search" -> Act.Search(words(m["q"]) ?: return null)
            "call" -> Act.Call(words(m["to"], 80) ?: return null)
            "message" -> Act.Message(words(m["to"], 80) ?: return null, words(m["text"], 2000) ?: return null, (m["via"] as? String)?.takeIf { it in setOf("sms", "whatsapp", "line") })
            "mail" -> Act.Mail(words(m["to"], 200) ?: "", words(m["subject"]) ?: "", words(m["body"], 5000) ?: return null)
            "torch" -> Act.Torch(m["on"] as? Boolean ?: return null)
            "volume" -> number(m["set"])?.let { Act.Volume(it.toInt().coerceIn(0, 100)) } ?: number(m["step"])?.takeIf { it != 0L }?.let { Act.Volume(step = if (it > 0) 1 else -1) }
            "media" -> Act.Media((m["op"] as? String)?.takeIf { it in setOf("play", "pause", "next", "previous") } ?: return null)
            "page" -> Act.Page((m["path"] as? String)?.takeIf { PAGE.matches(it) } ?: return null)
            else -> null
        }
    }

    /** Leaves the sheet for another screen, so what is said comes first and only one of them runs. */
    fun leaves(a: Act) = when (a) { is Act.Alarm, is Act.Timer, is Act.Remind, is Act.Torch, is Act.Volume, is Act.Media -> false; else -> true }
    /** Safe with the phone locked: shows nothing of his and can be undone. */
    fun lockSafe(a: Act) = when (a) { is Act.Alarm, is Act.Timer, is Act.Remind, is Act.Torch, is Act.Volume, is Act.Media -> true; else -> false }
    fun lockSafe(o: Own) = o == Own.TIME || o == Own.DATE || o == Own.BATTERY || o == Own.UNDO

    /** Gives the voice each sentence once, as soon as it is whole. */
    class Reader {
        private var at = 0
        private val end = Regex("[.!?…]+[\"”’)]*(?=\\s)|[。！？]+[」』）]*|\\n+")
        fun next(say: String, over: Boolean): List<String> {
            if (say.length <= at) return emptyList()
            val out = ArrayList<String>()
            while (at < say.length) {
                // "Dr. Smith" and "3. Item": a few letters are not a sentence yet.
                val m = end.findAll(say, at).firstOrNull { it.range.last + 1 - at >= 12 || say[it.range.first] in "。！？\n" } ?: break
                out += say.substring(at, m.range.last + 1).trim(); at = m.range.last + 1
            }
            // The PC writes whole sentences, so one that ends the text is whole although no space follows.
            val left = say.substring(at).trim()
            if (left.isNotEmpty() && (over || (left.length >= 12 && left.last() in ".!?…"))) { out += left; at = say.length }
            return out.filter { it.isNotEmpty() }
        }
    }
}
