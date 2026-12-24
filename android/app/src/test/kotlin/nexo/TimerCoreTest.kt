package nexo

import org.junit.Assert.*
import org.junit.Test

class TimerCoreTest {
    private val T = 1_798_000_000_000L
    private val run = Run("r1", "sink", "i1", T, T, null)
    private val sink = Chore("sink", mapOf("en" to "Clean the sink", "es" to "Limpiar"), 15, emptyList())
    private fun item(uid: String = "me", pinned: Boolean = false, with: List<Rider> = emptyList(), min: Int = 20) = Item("i1", "sink", uid, T, T + min * MIN, pinned, with)

    @Test fun openRunsSkipsEndedAndBroken() {
        val doc = mapOf("runs" to mapOf(
            "a" to mapOf("taskId" to "x", "createdAt" to 1L, "startedAt" to 1L),
            "b" to mapOf("taskId" to "y", "createdAt" to 5.0, "startedAt" to 5.0, "pausedAt" to 9L),
            "c" to mapOf("taskId" to "z", "createdAt" to 9L, "startedAt" to 9L, "ended" to "done"),
            "d" to mapOf("pausedAt" to 3L)))
        assertEquals(listOf("b", "a"), openRuns(doc).map { it.id })
        assertEquals(9L, openRuns(doc)[0].pausedAt)
        assertTrue(openRuns(null).isEmpty())
    }
    @Test fun runIdsMatchTheWebApp() {
        assertEquals("${T.toString(36)}00000", newRunId(T) { 0.0 })
        assertEquals(T.toString(36).length + 5, newRunId(T) { 0.999999 }.length)
        assertEquals("t-r1", logId("r1")); assertEquals("t-r1-bin", logId("r1", "bin"))
    }
    @Test fun aBreakIsNotCounted() {
        val paused = run.copy(pausedAt = T + 5 * MIN)
        assertEquals(5 * MIN, paused.elapsed(T + 60 * MIN))
        val p = resumePatch(paused, T + 65 * MIN, "d")["r1"]!!
        assertEquals(T + 60 * MIN, p["startedAt"]); assertNull(p["pausedAt"]); assertTrue(p.containsKey("pausedAt"))
    }
    @Test fun patchesTouchOnlyTheirOwnFields() {
        assertEquals(setOf("pausedAt", "changedAt", "device"), pausePatch(run, T, "d")["r1"]!!.keys)
        assertEquals(setOf("ended", "endedAt", "changedAt", "device"), endPatch(run, T, "d")["r1"]!!.keys)
    }
    @Test fun entryIsWhatTheWebAppWrites() {
        val e = logEntries(run, item(), "me", true, T + 12 * MIN)
        assertEquals(mapOf("id" to "t-r1", "taskId" to "sink", "uid" to "me", "kind" to "done", "at" to T + 12 * MIN, "start" to T, "minutes" to 12L, "planned" to true, "bonus" to true), e["t-r1"])
        assertFalse(logEntries(run, null, "me", false, T + MIN)["t-r1"]!!.containsKey("bonus"))
        assertEquals(false, logEntries(run, null, "me", false, T + MIN)["t-r1"]!!["planned"])
        assertEquals(1L, logEntries(run, null, "me", false, T + 1000)["t-r1"]!!["minutes"])
    }
    @Test fun choresInOneGoAreSplit() {
        val e = logEntries(run, item(with = listOf(Rider("bin", 5))), "me", false, T + 40 * MIN)
        assertEquals(30L, e["t-r1"]!!["minutes"]); assertEquals(10L, e["t-r1-bin"]!!["minutes"])
    }
    @Test fun whoseTurn() {
        val two = setOf("me", "her")
        fun s(c: Chore, vararg p: Item, day: Boolean = true) = suggestedToMe(c, p.toList(), "me", two) { day }
        assertEquals(true, s(sink, item())); assertEquals(false, s(sink, item("her")))
        assertNull(s(sink)); assertNull(s(sink, item(pinned = true))); assertNull(s(sink, item(), day = false))
        assertEquals(true, s(sink.copy(who = listOf("me")))); assertEquals(false, s(sink.copy(who = listOf("her"))))
    }
    @Test fun aFinishedChoreIsNotOfferedAgain() {
        val late = Item("i2", "bin", "me", T + 60 * MIN, T + 65 * MIN, false, emptyList())
        val plan = listOf(late, item(), item("her").copy(id = "i3", taskId = "floor", start = T - MIN))
        fun next(vararg l: Logged) = nextFor("me", plan, l.toList()) { true }?.id
        assertEquals("i1", next()); assertEquals("i1", next(Logged("sink", T - 7 * 60 * MIN)))
        assertEquals("i2", next(Logged("sink", T - 60 * MIN))); assertNull(next(Logged("sink", T), Logged("bin", T)))
        assertNull(nextFor("me", plan, emptyList()) { false })
    }
    @Test fun forgotten() {
        assertEquals(60L, forgottenAfter(sink, item(min = 10))); assertEquals(90L, forgottenAfter(sink, item(min = 30)))
    }
    @Test fun words() {
        assertEquals("07:42", clock(462_000)); assertEquals("1:02:03", clock(3_723_000))
        assertEquals("45 min", span(45)); assertEquals("2 h", span(120)); assertEquals("5 h 10 min", span(310)); assertEquals("Clean the sink", sink.name("ja"))
        assertTrue(isStartEcho(run, T + 500)); assertFalse(isStartEcho(run, T + 900))
    }
}
