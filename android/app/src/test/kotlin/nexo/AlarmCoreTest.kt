package nexo

import nexo.AlarmCore.Heard
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime

class AlarmCoreTest {
    // Sunday evening.
    private val night = LocalDateTime.of(2026, 12, 27, 22, 30, 20)
    private val noon = LocalDateTime.of(2026, 12, 27, 12, 0)

    private fun check(now: LocalDateTime, want: String, vararg said: String) {
        for (s in said) {
            val h = AlarmCore.hear(s, now)
            val got = when (h) {
                is Heard.Ring -> h.at.toString().replace("2026-12-", "")
                is Heard.Ask -> "ask"
                is Heard.No -> "no"
                Heard.Other -> "other"
            }
            assertEquals("$s -> $h", want, got)
        }
    }

    @Test fun english() {
        check(night, "28T07:00", "wake me up at 7", "Wake me up at 7:00.", "wake me at seven", "please wake me up at 7 a.m.", "wake me tomorrow at 7", "set an alarm for 7am", "set an alarm for tomorrow at 7")
        check(night, "28T06:30", "wake me tomorrow at 6:30", "wake me up at half past six", "wake me at six thirty", "set an alarm for 6.30 in the morning", "wake me at 630", "alarm for 06:30")
        check(night, "28T06:45", "wake me at quarter to seven")
        check(night, "27T23:01", "alarm in 30 minutes", "set an alarm in half an hour", "wake me in thirty minutes")
        check(night, "28T00:01", "set a timer alarm in an hour and a half", "alarm in 1 hour and 30 minutes")
        check(night, "27T23:00", "set an alarm for 11 pm", "set an alarm for tonight at 11")
        check(night, "28T00:00", "set an alarm for midnight")
        check(night, "28T12:00", "set an alarm for noon")
        check(night, "28T19:00", "set an alarm for 19:00")
    }

    @Test fun spanish() {
        check(night, "28T07:00", "despiértame a las 7", "Despertame mañana a las siete", "pon una alarma a las 7 de la mañana", "ponme una alarma para mañana por la mañana a las 7")
        check(night, "28T07:30", "despiértame a las siete y media", "poneme una alarma a las 7:30 am")
        check(night, "28T07:45", "despiértame mañana a las ocho menos cuarto")
        check(night, "27T23:01", "alarma en 30 minutos", "pon una alarma en media hora", "despiértame dentro de treinta minutos")
        check(night, "28T00:31", "pon una alarma en dos horas")
        check(night, "28T11:00", "despiértame a las once")
        check(night, "28T13:00", "pon una alarma a la una de la tarde")
    }

    @Test fun japanese() {
        check(night, "28T07:00", "7時に起こして", "明日の朝７時に起こしてください", "七時に起こして", "朝7時にアラームをかけて", "午前7時に目覚ましをセットして")
        check(night, "28T06:30", "明日6時半に起こして", "6時30分に起こして")
        check(night, "27T23:01", "30分後にアラーム", "あと30分で起こして", "30分後に起こして")
        check(night, "28T00:01", "1時間半後に起こして")
        check(night, "28T19:00", "午後7時にアラームをセット")
        check(night, "ask", "7時にアラーム")
    }

    @Test fun notAnAlarm() {
        check(night, "other", "buy milk tomorrow", "remind me to set an alarm", "the fire alarm test is on Monday at 10", "call the office at 7", "comprar una alarma para la bici", "目覚まし時計を買う", "明日は7時に出る")
        check(night, "no", "cancel my alarm", "don't wake me up", "apaga la alarma", "アラームを消して", "wake me up every day at 7", "despiértame todos los días a las 7")
    }

    @Test fun neverGuesses() {
        check(night, "ask", "wake me up", "wake me up early", "set an alarm for 7", "alarm at 7:30", "pon una alarma a las 7", "wake me at 7 or 8", "wake me at 3", "set an alarm for 25:00", "wake me at 13 am")
        // The clock app only knows "the next 09:00", so a later one is refused.
        check(noon.minusHours(4), "no", "wake me tomorrow at 9", "wake me on Friday at 9", "wake me on the 30th at 9", "set an alarm for Tuesday at 7 am")
        check(noon, "no", "set an alarm for today at 7 am", "wake me the day after tomorrow at 7")
        check(noon, "28T09:00", "wake me tomorrow at 9", "wake me on Monday at 9")
        // At 00:30, "tomorrow at 7" is the morning after he sleeps.
        check(LocalDateTime.of(2026, 12, 28, 0, 30), "28T07:00", "wake me tomorrow at 7")
    }

    @Test fun answers() {
        val first = AlarmCore.hear("set an alarm for 7", night) as Heard.Ask
        assertEquals(2, first.choices.size)
        for (s in listOf("in the morning", "am", "por la mañana", "朝")) assertEquals(s, "2026-12-28T07:00", (AlarmCore.hear(s, night, first.pending) as Heard.Ring).at.toString())
        val what = AlarmCore.hear("wake me tomorrow", night) as Heard.Ask
        assertEquals("2026-12-28T06:15", (AlarmCore.hear("6:15", night, what.pending) as Heard.Ring).at.toString())
        assertTrue(AlarmCore.hear("um I don't know", night, what.pending) is Heard.Ask)
    }

    @Test fun asksWhenTheReadingsDisagree() {
        val h = AlarmCore.hearAll(listOf("wake me up at 10 am", "wake me up at 9:10 am"), night) as Heard.Ask
        assertEquals(listOf("2026-12-28T10:00", "2026-12-28T09:10"), h.choices.map { it.toString() })
        assertTrue(AlarmCore.hearAll(listOf("wake me up at 9:10 am", "wake me up at 9 10 a.m.", "wake me up"), night) is Heard.Ring)
    }

    @Test fun saysHowLong() { assertEquals("Mon 28 Dec, 07:00 (in 8 h 30 min)", AlarmCore.say(LocalDateTime.of(2026, 12, 28, 7, 0), night)) }
}
