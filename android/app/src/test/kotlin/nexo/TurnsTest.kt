package nexo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime

class TurnsTest {
    private val now = LocalDateTime.of(2026, 12, 31, 14, 0)

    @Test fun ask() {
        val d = Turns.new("s1", 1, "2026-12-31T05:00:00Z", listOf("what is due", "what is dew", "what is due"), Lang.EN, "Asia/Tokyo", 7, listOf("timer 5" to "Timer set"))
        assertEquals("new", d["status"]); assertEquals("what is due", d["text"]); assertEquals(listOf("what is dew"), d["alts"]); assertEquals("en-US", d["lang"]); assertEquals(1, d["turn"])
        assertEquals(listOf(mapOf("text" to "timer 5", "did" to "Timer set")), d["local"])
        assertTrue(Regex("5[a-z]{4}").matches(Turns.id(5)))
    }

    @Test fun actsAreChecked() {
        fun one(vararg p: Pair<String, Any?>) = Turns.acts(listOf(mapOf(*p)), now).firstOrNull()
        assertEquals(Act.Alarm(LocalDateTime.of(2027, 1, 1, 7, 0)), one("do" to "alarm", "at" to "2027-01-01T07:00"))
        assertEquals(Act.Timer(300, "Tea"), one("do" to "timer", "seconds" to 300L, "label" to "Tea"))
        assertEquals(Act.Remind(LocalDateTime.of(2026, 12, 31, 15, 0, 5), "Tea"), one("do" to "remind", "at" to "2026-12-31T15:00:05", "text" to "Tea"))
        assertEquals(Act.Event("Trip", LocalDateTime.of(2027, 1, 2, 0, 0), null, "", true), one("do" to "event", "title" to "Trip", "start" to "2027-01-02"))
        assertEquals(Act.Volume(100), one("do" to "volume", "set" to 400L)); assertEquals(Act.Volume(step = -1), one("do" to "volume", "step" to -1L))
        assertEquals(Act.Page("#/card/n1"), one("do" to "page", "path" to "#/card/n1"))
        for (bad in listOf(one("do" to "alarm", "at" to "2026-12-31T07:00"), one("do" to "alarm", "at" to "soon"), one("do" to "timer", "seconds" to 0L), one("do" to "page", "path" to "https://example.com"), one("do" to "page", "path" to "javascript:x"),
            one("do" to "message", "to" to "Ana"), one("do" to "wipe"), one("do" to "torch", "on" to "yes"), one("do" to "media", "op" to "eject"))) assertEquals(null, bad)
        assertEquals(4, Turns.acts(List(9) { mapOf("do" to "torch", "on" to true) } + "x", now).size)
        assertEquals(null, Turns.read(mapOf("cardId" to "../x")).cardId)
    }

    @Test fun readsEachSentenceOnce() {
        val r = Turns.Reader()
        assertEquals(listOf("You have two things today."), r.next("You have two things today.", false))
        assertEquals(emptyList<String>(), r.next("You have two things today. The first", false))
        assertEquals(listOf("The first is at 3:30 p.m."), r.next("You have two things today. The first is at 3:30 p.m. Then", false))
        assertEquals(listOf("Then rest"), r.next("You have two things today. The first is at 3:30 p.m. Then rest", true))
        assertEquals(emptyList<String>(), r.next("You have two things today. The first is at 3:30 p.m. Then rest", true))
        assertEquals(listOf("予定は二つです。", "最初は会議です。"), Turns.Reader().next("予定は二つです。最初は会議です。", false))
        assertEquals(listOf("Dr. Example is in room 3."), Turns.Reader().next("Dr. Example is in room 3.", true))
    }
}
