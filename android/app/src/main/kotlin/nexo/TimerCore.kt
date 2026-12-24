package nexo

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * The shared chore timer as the web app keeps it (src/modules/kaji/sharedtimer.ts). Pure: no Android, no Firebase.
 * The document, the patches, the ids and the log entry must stay the same as there; TimerCoreTest holds the examples.
 */
const val KIND = "kaji-timer"
const val MIN = 60_000L

data class Run(val id: String, val taskId: String, val itemId: String?, val createdAt: Long, val startedAt: Long, val pausedAt: Long?) {
    fun elapsed(now: Long) = max(0L, (pausedAt ?: now) - startedAt)
}
data class Rider(val taskId: String, val minutes: Int)
data class Item(val id: String, val taskId: String, val uid: String, val start: Long, val end: Long, val pinned: Boolean, val with: List<Rider>)
data class Chore(val id: String, val names: Map<String, String>, val prior: Int, val who: List<String>) {
    fun name(lang: String) = names[lang]?.ifBlank { null } ?: names["en"] ?: id
}

private fun long(x: Any?) = (x as? Number)?.toLong()

/** Open runs, newest first. A run without a chore or a start is what a late write left behind, not a timer. */
@Suppress("UNCHECKED_CAST")
fun openRuns(doc: Map<String, Any?>?): List<Run> = ((doc?.get("runs") as? Map<String, Any?>) ?: emptyMap()).mapNotNull { (id, v) ->
    val r = v as? Map<String, Any?> ?: return@mapNotNull null
    if (r["ended"] != null) return@mapNotNull null
    Run(id, r["taskId"] as? String ?: return@mapNotNull null, r["itemId"] as? String, long(r["createdAt"]) ?: return@mapNotNull null, long(r["startedAt"]) ?: return@mapNotNull null, long(r["pausedAt"]))
}.sortedWith(compareByDescending<Run> { it.createdAt }.thenByDescending { it.id })

fun newRunId(now: Long, rand: () -> Double = Math::random): String =
    now.toString(36) + (rand() * 60466176).toLong().toString(36).padStart(5, '0')

fun logId(run: String, extra: String? = null) = "t-$run" + (extra?.let { "-$it" } ?: "")
fun capMinutes(m: Int) = m.coerceIn(1, 1440)
/** JavaScript's Math.round, for lengths that are never negative. */
fun minutesOf(ms: Long) = max(1, (ms / MIN.toDouble() + 0.5).toInt())

private fun mark(now: Long, device: String) = mapOf<String, Any?>("changedAt" to now, "device" to device)
fun startPatch(id: String, taskId: String, itemId: String?, now: Long, device: String) =
    mapOf(id to (mapOf<String, Any?>("taskId" to taskId, "itemId" to itemId, "createdAt" to now, "startedAt" to now, "pausedAt" to null) + mark(now, device)))
fun pausePatch(r: Run, now: Long, device: String) = mapOf(r.id to (mapOf<String, Any?>("pausedAt" to now) + mark(now, device)))
fun resumePatch(r: Run, now: Long, device: String) =
    mapOf(r.id to (mapOf<String, Any?>("startedAt" to r.startedAt + max(0L, now - (r.pausedAt ?: now)), "pausedAt" to null) + mark(now, device)))
fun endPatch(r: Run, now: Long, device: String) = mapOf(r.id to (mapOf<String, Any?>("ended" to "done", "endedAt" to now) + mark(now, device)))
fun timerDoc(uid: String, runs: Map<String, Any?>) = mapOf("id" to "timer-$uid", "kind" to KIND, "uid" to uid, "v" to 1L, "runs" to runs)

/** Past this a timer was forgotten, not slow, and the web app asks how long it really took. */
fun forgottenAfter(chore: Chore, item: Item?): Long = max(60.0, 3.0 * (item?.let { (it.end - it.start) / MIN.toDouble() } ?: chore.prior.toDouble())).toLong()

/**
 * Whether the person the day board suggested is doing it, which counts extra. True and false are certain; null means the board
 * would have to work out whose turn it is from the whole log, so the finish is left to the web app.
 */
fun suggestedToMe(chore: Chore, plan: List<Item>, uid: String, members: Set<String>, sameDay: (Long) -> Boolean): Boolean? {
    val allowed = members.filter { chore.who.isEmpty() || it in chore.who }
    if (allowed.size == 1) return allowed[0] == uid
    if (allowed.isEmpty()) return false
    val item = plan.firstOrNull { it.taskId == chore.id && !it.pinned && sameDay(it.start) }
    return if (item != null && item.uid in allowed) item.uid == uid else null
}

data class Logged(val taskId: String, val at: Long)

/** A planned chore is finished once the log has it from (roughly) its start on, whoever did it: isDone in src/modules/kaji/view.ts. */
fun isDone(i: Item, log: List<Logged>) = log.any { it.taskId == i.taskId && it.at >= i.start - 6 * 60 * MIN }

/** The planned chore Start begins: today's first unfinished one, an overdue one included, as on the day board. */
fun nextFor(uid: String, plan: List<Item>, log: List<Logged>, sameDay: (Long) -> Boolean): Item? =
    plan.filter { it.uid == uid && sameDay(it.start) && !isDone(it, log) }.minByOrNull { it.start }

/** The log entries of a finish, by id: the chore and any done in the same go. */
fun logEntries(r: Run, item: Item?, uid: String, bonus: Boolean, now: Long): Map<String, Map<String, Any?>> {
    val total = capMinutes(minutesOf(r.elapsed(now)))
    val riders = item?.with.orEmpty()
    val planned = item?.let { max(1, ((it.end - it.start) / MIN.toDouble()).roundToInt()) } ?: 1
    val split = riders.map { Rider(it.taskId, (total * it.minutes / planned.toDouble()).roundToInt()) }
    fun entry(id: String, task: String, minutes: Int, isPlanned: Boolean) = mapOf<String, Any?>(
        "id" to id, "taskId" to task, "uid" to uid, "kind" to "done", "at" to now, "start" to r.startedAt, "minutes" to capMinutes(minutes).toLong(), "planned" to isPlanned)
    val main = logId(r.id)
    return buildMap {
        put(main, entry(main, r.taskId, total - split.sumOf { it.minutes }, item != null) + if (bonus) mapOf("bonus" to true) else emptyMap())
        split.forEach { val id = logId(r.id, it.taskId); put(id, entry(id, it.taskId, it.minutes, true)) }
    }
}

/** A second tap that lands just after Start, when the button under the finger has become Done. */
fun isStartEcho(r: Run, now: Long) = r.pausedAt == null && abs(now - r.createdAt) < 800

fun clock(ms: Long): String {
    val s = max(0L, ms / 1000)
    return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s % 3600 / 60, s % 60) else "%02d:%02d".format(s / 60, s % 60)
}
fun span(min: Long) = listOfNotNull("${min / 60} h".takeIf { min >= 60 }, "${min % 60} min".takeIf { min % 60 > 0 || min < 60 }).joinToString(" ")
