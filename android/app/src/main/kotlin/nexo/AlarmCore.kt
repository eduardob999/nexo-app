package nexo

import java.time.DayOfWeek
import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters
import java.util.Locale

/**
 * What was said to the side button, read on the phone: an alarm, a question back, or something else (English, Spanish, Japanese).
 * The clock app can only be given "the next 07:00", so anything further away is refused and nothing is guessed.
 */
object AlarmCore {
    enum class Half { AM, PM, NIGHT }
    sealed interface Day
    data object Today : Day
    data object Tomorrow : Day
    data class Later(val days: Int) : Day
    data class Weekday(val day: DayOfWeek) : Day

    /** What an unfinished request already said, so that "in the morning" answers the question. */
    data class Pending(val wake: Boolean, val day: Day? = null, val half: Half? = null, val hour: Int? = null, val minute: Int = 0)

    sealed interface Heard {
        data class Ring(val at: LocalDateTime) : Heard
        data class Ask(val why: String, val pending: Pending, val choices: List<LocalDateTime> = emptyList()) : Heard
        data class No(val why: String, val kind: Refused = Refused.PAST) : Heard
        data object Other : Heard
    }

    /** Why an alarm was not set. The assistant has another way for the first three. */
    enum class Refused { REMOVE, REPEAT, FAR, PAST }

    private val TIME = DateTimeFormatter.ofPattern("HH:mm", Locale.ENGLISH)
    private val DATE = DateTimeFormatter.ofPattern("EEE d MMM", Locale.ENGLISH)

    /** "Mon 28 Dec, 07:00 (in 8 h 30 min)" */
    fun say(at: LocalDateTime, now: LocalDateTime): String {
        val m = (Duration.between(now, at).seconds + 59) / 60
        val left = if (m < 60) "$m min" else if (m % 60 == 0L) "${m / 60} h" else "${m / 60} h ${m % 60} min"
        return "${at.format(DATE)}, ${at.format(TIME)} (in $left)"
    }

    /** The speech service's other readings of the same words. If one gives another time, he picks: a misheard time is never set by itself. */
    fun hearAll(said: List<String>, now: LocalDateTime, pending: Pending? = null, lang: Lang = Lang.EN): Heard {
        val first = hear(said.first(), now, pending, lang)
        if (first !is Heard.Ring) return first
        val other = said.drop(1).map { hear(it, now, pending, lang) }.filterIsInstance<Heard.Ring>().firstOrNull { it.at != first.at } ?: return first
        return Heard.Ask(lang.whichTime(), Pending(said.any { s -> WAKE.any { it.containsMatchIn(plain(s)) } } || pending?.wake == true),
            listOf(first.at, other.at))
    }

    fun hear(said: String, now: LocalDateTime, pending: Pending? = null, lang: Lang = Lang.EN): Heard {
        val marked = Marked(said)
        var s = marked.text
        val wake = WAKE.any { it.containsMatchIn(s) }
        val asked = wake || ALARM.any { it.containsMatchIn(s) }
        if (NEGATE.any { it.containsMatchIn(s) }) return Heard.No("Nexo cannot remove an alarm. Do that in the clock app.", Refused.REMOVE)
        if (!asked && pending == null) return Heard.Other
        if (REPEAT.containsMatchIn(s)) return Heard.No("A repeating alarm has to be set in the clock app.", Refused.REPEAT)
        val before = if (asked) null else pending
        val wakes = wake || before?.wake == true
        numbers(marked)
        s = marked.text

        var relative: Duration? = null
        for ((re, read) in RELATIVE) {
            val m = re.find(s) ?: continue
            relative = read(m.groupValues)
            s = s.removeRange(m.range)
            break
        }

        var day: Day? = null
        for ((re, d) in DAYS) if (re.containsMatchIn(s)) { day = d; s = re.replace(s, " "); break }
        val halves = mutableSetOf<Half>()
        for ((re, h) in HALVES) if (re.containsMatchIn(s)) { halves += h; s = re.replace(s, " ") }
        if (DATES.containsMatchIn(s)) return Heard.No("Only the next 24 hours can be set. Say a time, with today or tomorrow.", Refused.FAR)

        val times = mutableListOf<Clock>()
        for ((re, read) in TIMES) {
            s = re.replace(s) { m -> times += read(m.groupValues); " | " }
        }
        val stray = s.any { it.isDigit() }

        if (relative != null) {
            if (times.isNotEmpty() || stray) return Heard.Ask(lang.manyTimes(), Pending(wakes))
            if (relative.isZero || relative >= Duration.ofHours(24)) return Heard.No("Only the next 24 hours can be set.", Refused.FAR)
            var at = now.plus(relative)
            if (at.second > 0 || at.nano > 0) at = at.truncatedTo(ChronoUnit.MINUTES).plusMinutes(1)
            return Heard.Ring(at)
        }

        val d = day ?: before?.day
        if (halves.size > 1 && !(halves == setOf(Half.PM, Half.NIGHT))) return Heard.Ask(lang.morningOrEvening(), Pending(wakes, d))
        val half = if (Half.NIGHT in halves) Half.NIGHT else halves.firstOrNull() ?: before?.half
        if (times.size > 1 || stray) return Heard.Ask(lang.manyTimes(), Pending(wakes, d, half))
        val t = times.firstOrNull() ?: before?.hour?.let { Clock(it, before.minute) }
            ?: return Heard.Ask(lang.whatTime(), Pending(wakes, d, half))
        if (t.hour > 23 || t.minute > 59) return Heard.Ask(lang.notATime(), Pending(wakes, d))

        val morning = wakes && (t.hour in 5..11 || (d == Tomorrow && t.hour in 1..11))
        val hour = when {
            t.fixed -> t.hour
            t.hour == 0 || t.hour > 12 -> {
                if (half == Half.AM && t.hour > 12) return Heard.Ask(lang.notATime(), Pending(wakes, d))
                t.hour
            }
            half == Half.AM -> t.hour % 12
            half == Half.PM -> t.hour % 12 + 12
            half == Half.NIGHT -> if (t.hour == 12) 0 else if (t.hour <= 5) t.hour else t.hour + 12
            morning || (d == Tomorrow && t.hour in 5..11) -> t.hour
            else -> {
                val both = listOf(t.hour % 12, t.hour % 12 + 12).map { next(LocalTime.of(it, t.minute), now) }
                return Heard.Ask(lang.halfOf("${t.hour}:%02d".format(t.minute)), Pending(wakes, d, null, t.hour, t.minute),
                    both.filter { fits(d, it, now) })
            }
        }
        val at = next(LocalTime.of(hour, t.minute), now)
        if (fits(d, at, now)) return Heard.Ring(at)
        val wanted = date(d!!, at.toLocalTime(), now)
        return if (wanted == now.toLocalDate() && at.toLocalDate() != wanted) Heard.No(lang.passed(at.format(TIME)))
        else Heard.No("No alarm was set. The clock app only takes the next ${at.format(TIME)}, which is ${at.format(DATE)}.", Refused.FAR)
    }

    private fun next(t: LocalTime, now: LocalDateTime): LocalDateTime = now.toLocalDate().atTime(t).let { if (it > now) it else it.plusDays(1) }

    private fun date(d: Day, t: LocalTime, now: LocalDateTime): LocalDate {
        val today = now.toLocalDate()
        return when (d) {
            Today -> today
            Tomorrow -> today.plusDays(1)
            is Later -> today.plusDays(d.days.toLong())
            is Weekday -> (if (today.atTime(t) > now) today else today.plusDays(1)).with(TemporalAdjusters.nextOrSame(d.day))
        }
    }

    private fun fits(d: Day?, at: LocalDateTime, now: LocalDateTime): Boolean {
        if (d == null) return true
        // Before 4 at night, "tomorrow morning" is the morning after he sleeps.
        if (d == Tomorrow && now.hour < 4 && at.toLocalDate() == now.toLocalDate() && at.hour in 4..12) return true
        return date(d, at.toLocalTime(), now) == at.toLocalDate()
    }

    internal class Clock(val hour: Int, val minute: Int, val fixed: Boolean = false)

    private fun plain(said: String): String = Marked(said).text

    const val EN_LEAD = "^(?:(?:hey|ok|okay|hi|nexo|please|can you|could you|will you|would you|i need you to|i want you to|just|now|and|also) )*"
    const val ES_LEAD = "^(?:(?:oye|hola|nexo|por favor|porfa|puedes|podes|podrias|me puedes|me podrias|quiero que|necesito que|ahora|y|tambien) )*"
    internal val WAKE = listOf(
        Regex("$EN_LEAD(?:wake me|wake us|get me up|i (?:need|want|have) to (?:wake|get) up|wake up (?:call|at|in|tomorrow))\\b"),
        Regex("$ES_LEAD(?:despiertame|despertame|despiertenme|levantame|me despiertas|despertarme|(?:necesito|tengo que|quiero) (?:levantarme|despertarme))\\b"),
        Regex("起こして|起して|おこして"),
    )
    private val ALARM = listOf(
        Regex("$EN_LEAD(?:(?:set|create|put|make|start|add)(?: me)?(?: up)?(?: an?| the| my| 1| one)?(?: \\w+){0,2}? alarm\\b|(?:an? )?alarm (?:for|at|in|tomorrow|today|\\d)|i need an alarm\\b)"),
        Regex("$ES_LEAD(?:(?:pon|pone|ponme|poneme|poner|ponerme|configura|programa|activa|crea)(?:me)?(?: me)?(?: una| la)? alarma\\b|(?:una )?alarma (?:a|para|en|de|manana|\\d))"),
        Regex("(?:アラーム|目覚まし).*(?:セット|かけ|掛け|設定|して|お願い)|(?:時|分|半|後).{0,3}(?:アラーム|目覚まし)$|^(?:アラーム|目覚まし).*\\d"),
    )
    private val NEGATE = listOf(
        Regex("\\b(?:don't|do not|dont) wake me\\b"),
        Regex("$EN_LEAD(?:cancel|delete|remove|stop|disable|turn off)\\b.*\\balarms?\\b"),
        Regex("\\bno me despiertes\\b|$ES_LEAD(?:cancela|borra|quita|apaga|desactiva|elimina)\\b.*\\balarmas?\\b"),
        Regex("起こさないで|(?:アラーム|目覚まし).*(?:消して|止めて|取り消|削除|解除|オフ)"),
    )
    internal val REPEAT = Regex("\\b(?:every|daily|each|weekdays|weekends|cada|todos los|todas las|diari[ao]|entre semana|de lunes a viernes|fines de semana)\\b|毎|平日")

    private val EN = listOf("zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen",
        "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen")
    private val EN_TENS = listOf("twenty" to 20, "thirty" to 30, "forty" to 40, "fifty" to 50)
    private val ES = listOf("cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece",
        "catorce", "quince", "dieciseis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidos", "veintitres", "veinticuatro",
        "veinticinco", "veintiseis", "veintisiete", "veintiocho", "veintinueve")
    private val ES_TENS = listOf("treinta" to 30, "cuarenta" to 40, "cincuenta" to 50)
    private const val KANJI = "一二三四五六七八九"

    private val NUMBER_WORDS: List<Pair<Regex, (MatchResult) -> String>> = buildList {
        fun add(re: String, by: (MatchResult) -> String) { add(Regex(re) to by) }
        add("\\b(?:one|1) alarm\\b") { "alarm" }
        add("\\ba la una\\b") { "a las 1" }
        add("\\b(en|de|por|durante) una? (hora|minuto|segundo)\\b") { "${it.groupValues[1]} 1 ${it.groupValues[2]}" }
        for ((word, v) in EN_TENS) {
            for (u in 9 downTo 1) add("\\b$word ${EN[u]}\\b") { "${v + u}" }
            add("\\b$word\\b") { "$v" }
        }
        for (i in EN.indices.reversed()) add("\\b${EN[i]}\\b") { "$i" }
        for ((word, v) in ES_TENS) {
            for (u in 9 downTo 1) add("\\b$word y (?:${ES[u]}|$u${if (u == 1) "|un" else ""})\\b") { "${v + u}" }
            add("\\b$word\\b") { "$v" }
        }
        for (i in ES.indices.reversed()) if (i != 11) add("\\b${ES[i]}\\b") { "$i" }
        // "once" is eleven only where a time is expected.
        add("\\b(a las|las|para las) once\\b") { "${it.groupValues[1]} 11" }
        add("^once\\b|\\bonce(?= (?:minutos|horas|segundos|dias)\\b)") { "11" }
        add("\\b(?:cien|one hundred|a hundred)\\b") { "100" }
        add("\\b(\\d{1,2}) oh ([1-9])\\b") { "${it.groupValues[1]} 0${it.groupValues[2]}" }
        add("([$KANJI]?十[$KANJI]?|[$KANJI])(?=時|分|秒|日(?!曜)|月(?!曜)|週|年|パーセント|%)") { m ->
            val w = m.value
            val at = w.indexOf('十')
            if (at < 0) "${KANJI.indexOf(w[0]) + 1}"
            else "${(if (at == 0) 1 else KANJI.indexOf(w[0]) + 1) * 10 + (if (at == w.length - 1) 0 else KANJI.indexOf(w.last()) + 1)}"
        }
    }
    /** Number words as digits. "one" alarm and "a la una" are settled first, so that neither reads as a second time. */
    internal fun numbers(m: Marked) { for ((re, by) in NUMBER_WORDS) m.replace(re, by) }

    private fun minutes(h: Int = 0, m: Int = 0) = Duration.ofMinutes(h * 60L + m)
    internal fun n(s: String) = s.toIntOrNull()?.coerceAtMost(100_000) ?: if (s.isEmpty()) 0 else 1
    private const val N = "(\\d+|an?)"
    internal val RELATIVE: List<Pair<Regex, (List<String>) -> Duration>> = listOf(
        Regex("\\bin half an hour\\b|\\bhalf an hour from now\\b|\\b(?:en|dentro de) media hora\\b") to { _ -> minutes(m = 30) },
        Regex("\\bin (?:a )?quarter (?:of an )?hour\\b|\\b(?:en|dentro de) (?:un )?cuarto de hora\\b") to { _ -> minutes(m = 15) },
        Regex("\\bin $N and a half hours?\\b") to { g -> minutes(n(g[1]), 30) },
        Regex("\\bin $N hours? and a half\\b") to { g -> minutes(n(g[1]), 30) },
        Regex("\\bin $N (?:hours?|hrs?)(?: (?:and )?(\\d+)(?: (?:minutes?|mins?))?)?\\b") to { g -> minutes(n(g[1]), n(g[2])) },
        Regex("\\bin $N (?:minutes?|mins?)\\b") to { g -> minutes(m = n(g[1])) },
        Regex("\\b$N (?:hours?|hrs?)(?: (?:and )?(\\d+) (?:minutes?|mins?))? from now\\b") to { g -> minutes(n(g[1]), n(g[2])) },
        Regex("\\b$N (?:minutes?|mins?) from now\\b") to { g -> minutes(m = n(g[1])) },
        Regex("\\b(?:en|dentro de) (\\d+) horas? y media\\b") to { g -> minutes(n(g[1]), 30) },
        Regex("\\b(?:en|dentro de) (\\d+) horas?(?: (?:y )?(\\d+)(?: minutos?)?)?\\b") to { g -> minutes(n(g[1]), n(g[2])) },
        Regex("\\b(?:en|dentro de) (\\d+) minutos?\\b") to { g -> minutes(m = n(g[1])) },
        Regex("(\\d+) ?時間半 ?(?:後|たったら|経ったら)|あと ?(\\d+) ?時間半") to { g -> minutes(n(g[1].ifEmpty { g[2] }), 30) },
        Regex("(\\d+) ?時間(?: ?(\\d+) ?分)? ?(?:後|たったら|経ったら)") to { g -> minutes(n(g[1]), n(g[2])) },
        Regex("あと ?(\\d+) ?時間(?: ?(\\d+) ?分)?") to { g -> minutes(n(g[1]), n(g[2])) },
        Regex("(\\d+) ?分 ?(?:後|たったら|経ったら)|あと ?(\\d+) ?分") to { g -> minutes(m = n(g[1].ifEmpty { g[2] })) },
    )

    internal val DAYS: List<Pair<Regex, Day>> = listOf(
        Regex("\\b(?:the )?day after tomorrow\\b|\\bpasado manana\\b|明後日|あさって") to Later(2),
        Regex("\\btomorrow\\b|(?<!\\bla )(?<!\\besta )\\bmanana\\b|明日|あした|明朝") to Tomorrow,
        Regex("\\btoday\\b|\\bhoy\\b|今日|きょう") to Today,
    ) + listOf(
        "monday|lunes|月曜日?", "tuesday|martes|火曜日?", "wednesday|miercoles|水曜日?", "thursday|jueves|木曜日?",
        "friday|viernes|金曜日?", "saturday|sabado|土曜日?", "sunday|domingo|日曜日?",
    ).mapIndexed { i, w -> Regex(w) to Weekday(DayOfWeek.of(i + 1)) }

    private val HALVES: List<Pair<Regex, Half>> = listOf(
        Regex("\\bam\\b|\\b(?:in the )?morning\\b|\\b(?:de|por|en) la manana\\b|\\besta manana\\b|午前|朝") to Half.AM,
        Regex("\\bpm\\b|\\b(?:in the )?(?:afternoon|evening)\\b|\\b(?:(?:de|por|en) la|esta) tarde\\b|午後|夕方") to Half.PM,
        Regex("\\btonight\\b|\\b(?:at )?night\\b|\\b(?:(?:de|por|en) la|esta) noche\\b|今夜|今晩|深夜|夜中|夜") to Half.NIGHT,
    )
    private val DATES = Regex("\\b(?:january|february|march|april|june|july|august|september|october|november|december|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|next week|proxima semana|semana que viene)\\b|来週|\\d ?(?:st|nd|rd|th)\\b|\\d+ ?[月日]|\\bel (?:dia )?\\d")

    private const val H = "(\\d{1,2})"
    private val TIMES: List<Pair<Regex, (List<String>) -> Clock>> = listOf(
        Regex("\\b(?:noon|midday|mediodia)\\b|正午") to { _ -> Clock(12, 0, true) },
        Regex("\\b(?:midnight|medianoche)\\b|真夜中") to { _ -> Clock(0, 0, true) },
        Regex("\\bhalf (?:past )?$H\\b") to { g -> Clock(n(g[1]), 30) },
        Regex("\\b(?:a )?quarter (?:past|after) $H\\b") to { g -> Clock(n(g[1]), 15) },
        Regex("\\b(?:a )?quarter (?:to|before) $H\\b") to { g -> back(n(g[1]), 15) },
        Regex("\\b(\\d{1,2})(?: minutes?)? (?:past|after) $H\\b") to { g -> Clock(n(g[2]), n(g[1])) },
        Regex("\\b(\\d{1,2})(?: minutes?)? (?:to|before) $H\\b") to { g -> back(n(g[2]), n(g[1])) },
        Regex("\\b$H y media\\b") to { g -> Clock(n(g[1]), 30) },
        Regex("\\b$H y cuarto\\b") to { g -> Clock(n(g[1]), 15) },
        Regex("\\b$H menos cuarto\\b") to { g -> back(n(g[1]), 15) },
        Regex("\\b$H menos (\\d{1,2})\\b") to { g -> back(n(g[1]), n(g[2])) },
        Regex("\\b$H y (\\d{1,2})\\b") to { g -> Clock(n(g[1]), n(g[2])) },
        Regex("(\\d{1,2}) ?時 ?半") to { g -> at(g[1], 30) },
        Regex("(\\d{1,2}) ?時(?!間)(?: ?(\\d{1,2}) ?分)?") to { g -> at(g[1], n(g[2])) },
        Regex("(?<!\\d)$H ?: ?(\\d\\d)(?!\\d)") to { g -> at(g[1], n(g[2])) },
        Regex("\\b(\\d{1,2}) (\\d\\d)\\b") to { g -> at(g[1], n(g[2])) },
        Regex("\\b(\\d{1,2})(\\d\\d)\\b") to { g -> at(g[1], n(g[2])) },
        Regex("\\b$H(?: ?o'? ?clock| horas| hs)?\\b") to { g -> at(g[1], 0) },
    )
    /** "07" is a 24 hour time, so it needs no question. */
    private fun at(hour: String, minute: Int) = Clock(n(hour), minute, hour.length == 2 && hour[0] == '0')
    internal fun back(hour: Int, m: Int) = Clock(if (hour == 0) 23 else if (hour == 1) 12 else hour - 1, 60 - m)
}
