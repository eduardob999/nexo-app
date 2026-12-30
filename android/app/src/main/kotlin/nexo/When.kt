package nexo

import nexo.AlarmCore.Clock
import nexo.AlarmCore.Half
import nexo.AlarmCore.Later
import nexo.AlarmCore.Today
import nexo.AlarmCore.Tomorrow
import nexo.AlarmCore.Weekday
import nexo.AlarmCore.n
import java.time.DayOfWeek
import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters

/**
 * The time inside a longer sentence ("remind me on Friday at 5 to buy 2 lemons"), for reminders, calendar events and alarms further
 * than a day away. What it understands is cut from the sentence, so the rest is the title. Only marked times count: "2 lemons" is no time.
 */
object When {
    sealed interface Day
    data class Of(val day: AlarmCore.Day) : Day
    /** The weekday strictly after today, or `weeks` calendar weeks on. */
    data class Next(val day: DayOfWeek, val weeks: Int?) : Day
    data class On(val month: Int?, val day: Int) : Day

    /** What was found so far. An unfinished one is kept, so that the answer to "when?" adds to it. */
    data class Found(val after: Duration? = null, val day: Day? = null, val half: Half? = null, val hour: Int? = null, val minute: Int = 0, val fixed: Boolean = false,
                     val untilHour: Int? = null, val untilMinute: Int = 0, val untilFixed: Boolean = false, val length: Duration? = null, val many: Boolean = false) {
        val empty get() = after == null && day == null && half == null && hour == null && !many
        fun plus(o: Found) = if (o.empty) this else if (o.after != null || o.many) o
            else Found(null, o.day ?: day, o.half ?: half, o.hour ?: hour, if (o.hour != null) o.minute else minute, if (o.hour != null) o.fixed else fixed,
                o.untilHour ?: untilHour, if (o.untilHour != null) o.untilMinute else untilMinute, o.untilFixed || untilFixed, o.length ?: length)
    }

    sealed interface At {
        /** `guess`: he gave no hour, so one was chosen and has to be said. */
        data class Ok(val at: LocalDateTime, val end: LocalDateTime? = null, val guess: Boolean = false) : At
        data class AllDay(val day: LocalDate) : At
        data class Either(val a: LocalDateTime, val b: LocalDateTime) : At
        data class Past(val at: LocalDateTime) : At
        data object Many : At
        data object Missing : At
    }

    private const val PRE = "(?:\\b(?:at|by|around|about|on|for|from) )?"
    private const val H = "(\\d{1,2})"
    private val MONTHS_EN = listOf("january|jan", "february|feb", "march", "april", "may", "june", "july", "august|aug", "september|sept", "october|oct", "november|nov", "december|dec")
    private val MONTHS_ES = listOf("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre|setiembre", "octubre", "noviembre", "diciembre")
    private val WEEK = listOf("monday|lunes|月曜日?", "tuesday|martes|火曜日?", "wednesday|miercoles|水曜日?", "thursday|jueves|木曜日?", "friday|viernes|金曜日?", "saturday|sabado|土曜日?", "sunday|domingo|日曜日?")
    private val ORDINALS = listOf("first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth",
        "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth")
    private val ALL_MONTHS = (MONTHS_EN + MONTHS_ES).joinToString("|")

    private fun part(g: String?): Half? = when {
        g.isNullOrEmpty() -> null
        g in setOf("am", "morning", "manana", "午前", "朝") -> Half.AM
        g in setOf("night", "noche", "夜", "晩", "今夜", "今晩") -> Half.NIGHT
        else -> Half.PM
    }

    /** Reads and cuts. `bare`: the sentence answers "when?", so a lone number is a time. `lengths`: "for 2 hours" is how long it lasts, not part of the title. */
    fun read(m: Marked, bare: Boolean = false, lengths: Boolean = false): Found {
        var f = Found()
        // ---- how long it lasts, and from when to when
        if (lengths) m.take(Regex("(?:\\bfor|\\bdurante|\\bpor) (?:(\\d+|an?|una?) (?:hours?|horas?)( and a half| y media)?|(\\d+) (?:minutes?|minutos?|mins?))\\b"))?.let {
            val g = it.groupValues
            f = f.copy(length = if (g[3].isNotEmpty()) Duration.ofMinutes(n(g[3]).toLong()) else Duration.ofMinutes(n(g[1]) * 60L + if (g[2].isNotEmpty()) 30 else 0))
        }
        val t = "(\\d{1,2})(?:[: ](\\d\\d))?(?: (am|pm))?"
        (m.take(Regex("(?:\\b(from|between) )$t (?:to|until|till|and) $t(?!\\d)"))
            ?: m.take(Regex("\\b(de|desde|entre) (?:las? )?$t (?:a|hasta|y) (?:las? )?$t(?! ?\\d)(?! (?:de )?(?:$ALL_MONTHS))")))?.let {
            val g = it.groupValues
            f = span(f, g[2], g[3], part(g[4]) ?: part(g[7]), g[5], g[6], part(g[7]))
        }
        m.take(Regex("(午前|午後|朝|夜)?の?(\\d{1,2})時(半|(\\d{1,2})分)?(?:から|~|〜|～)(午前|午後|朝|夜)?の?(\\d{1,2})時(半|(\\d{1,2})分)?(?:まで)?(?:の間)?(?:に|で|の)?"))?.let {
            val g = it.groupValues
            f = span(f, g[2], if (g[3] == "半") "30" else g[4], part(g[1]), g[6], if (g[7] == "半") "30" else g[8], part(g[5]) ?: part(g[1]))
        }
        if (lengths) m.take(Regex("(\\d+)時間(半)?(?!後|半|たったら|経ったら)(?:の|くらい)?"))?.let { f = f.copy(length = Duration.ofMinutes(n(it.groupValues[1]) * 60L + if (it.groupValues[2].isNotEmpty()) 30 else 0)) }

        // ---- counted from now
        for ((re, by) in AlarmCore.RELATIVE) {
            val r = m.take(Regex(re.pattern + "(?:に|の)?")) ?: continue
            return f.copy(after = by(r.groupValues))
        }
        val days = m.take(Regex("\\bin (\\d+|a) (days?|weeks?)\\b(?: time)?|\\b(?:en|dentro de) (\\d+|una?) (dias?|semanas?)\\b|(\\d+)(日|週間)後(?:に|の)?"))
        if (days != null) {
            val g = days.groupValues
            val unit = g[2] + g[4] + g[6]
            f = f.copy(day = Of(Later(n(g[1] + g[3] + g[5]).coerceAtMost(700) * if (unit.startsWith("week") || unit.startsWith("semana") || unit == "週間") 7 else 1)))
        }

        // ---- the hour. "at 5 pm" and "a las 5 de la tarde" come first, since they need no question.
        val times = ArrayList<Pair<Clock, Half?>>()
        fun hour(re: String, by: (List<String>) -> Pair<Clock, Half?>) { while (true) { val r = m.take(Regex(re)) ?: break; times += by(r.groupValues) } }
        fun c(h: String, min: String, half: String? = null) = Clock(n(h), n(min), half.isNullOrEmpty() && h.length == 2 && h[0] == '0') to part(half)
        hour("$PRE\\b$H(?:[: ](\\d\\d))? (am|pm)\\b") { c(it[1], it[2], it[3]) }
        val es = "(?: horas| en punto)?(?: (?:de|por|en) la (manana|tarde|noche|madrugada)\\b)?"
        fun es(g: String) = if (g == "madrugada") Half.AM else part(g)
        hour("$PRE(?:\\b(?:a|para|desde|sobre) )?\\blas? $H y media\\b$es") { Clock(n(it[1]), 30) to es(it[2]) }
        hour("$PRE(?:\\b(?:a|para|desde|sobre) )?\\blas? $H y cuarto\\b$es") { Clock(n(it[1]), 15) to es(it[2]) }
        hour("$PRE(?:\\b(?:a|para|desde|sobre) )?\\blas? $H menos cuarto\\b$es") { AlarmCore.back(n(it[1]), 15) to es(it[2]) }
        hour("$PRE(?:\\b(?:a|para|desde|sobre) )?\\blas? $H menos (\\d{1,2})\\b$es") { AlarmCore.back(n(it[1]), n(it[2])) to es(it[3]) }
        hour("$PRE(?:\\b(?:a|para|desde|sobre) )?\\blas? $H y (\\d{1,2})\\b$es") { Clock(n(it[1]), n(it[2])) to es(it[3]) }
        hour("$PRE(?:\\b(?:a|para|desde|sobre) )?\\blas? $H(?:[: ](\\d\\d))?\\b$es") { g -> c(g[1], g[2]).first to es(g[3]) }
        hour("$PRE\\b(?:noon|midday)\\b|\\b(?:al? )?mediodia\\b|(?:お昼|正午)(?=に|の|$)に?") { Clock(12, 0, true) to null }
        hour("$PRE\\bmidnight\\b|\\b(?:a )?(?:la )?medianoche\\b|真夜中に?") { Clock(0, 0, true) to null }
        hour("$PRE\\bhalf past $H\\b") { Clock(n(it[1]), 30) to null }
        hour("$PRE\\b(?:a )?quarter past $H\\b") { Clock(n(it[1]), 15) to null }
        hour("$PRE\\b(?:a )?quarter to $H\\b") { AlarmCore.back(n(it[1]), 15) to null }
        hour("$PRE\\b(\\d{1,2})(?: minutes?)? past $H\\b") { Clock(n(it[2]), n(it[1])) to null }
        hour("(午前|午後|朝|昼|夕方|夜|晩|今夜|今晩)?の?(\\d{1,2}) ?時(?!間) ?(半|(\\d{1,2}) ?分)?(?:ごろ|頃|ちょうど)?(?:に|まで|から|の)?") { c(it[2], if (it[3] == "半") "30" else it[4], it[1]) }
        hour("(午前|午後|朝|夜)?の?(?<!\\d)$H:(\\d\\d)(?!\\d)に") { c(it[2], it[3], it[1]) }
        hour("$PRE(?<!\\d)$H:(\\d\\d)(?!\\d)$es") { g -> c(g[1], g[2]).first to es(g[3]) }
        hour("$PRE\\b$H o'? ?clock\\b") { c(it[1], "") }
        hour("\\b(?:at|by|around) (\\d{1,2}) (\\d\\d)\\b") { c(it[1], it[2]) }
        hour("\\b(?:at|by|around) (\\d{1,2})(\\d\\d)\\b(?! \\p{L}+ (?:street|avenue|road))") { c(it[1], it[2]) }
        hour("\\b(?:at|by|around) $H\\b(?! \\p{L}+ (?:street|avenue|road))") { c(it[1], "") }

        // ---- the day
        val part = "(morning|afternoon|evening|night)"
        val half = ArrayList<Half>()
        m.take(Regex("$PRE\\btomorrow $part\\b"))?.let { f = f.copy(day = f.day ?: Of(Tomorrow)); half += part(it.groupValues[1])!! }
        m.take(Regex("\\b(?:para )?(?:el )?pasado manana\\b|$PRE\\b(?:the )?day after tomorrow\\b|(?:明後日|あさって)(?:に|の)?"))?.let { f = f.copy(day = f.day ?: Of(Later(2))) }
        m.take(Regex("$PRE\\btomorrow\\b|(?:\\bpara )?(?<!\\bla )(?<!\\besta )\\bmanana\\b|(?:明日|あした)(?:に|の)?(?!は)|明日は|明朝"))?.let { f = f.copy(day = f.day ?: Of(Tomorrow)); if (it.value == "明朝") half += Half.AM }
        m.take(Regex("\\btoday\\b|\\bhoy\\b|(?:今日|きょう)(?:中に|の|は|に)?"))?.let { f = f.copy(day = f.day ?: Of(Today)) }
        m.take(Regex("\\btonight\\b|\\besta noche\\b|(?:今夜|今晩)(?:に|の)?"))?.let { f = f.copy(day = f.day ?: Of(Today)); half += Half.NIGHT }
        m.take(Regex("\\bthis $part\\b|\\besta (manana|tarde)\\b|(?:今朝)"))?.let { f = f.copy(day = f.day ?: Of(Today)); half += part((it.groupValues[1] + it.groupValues[2]).ifEmpty { "朝" })!! }
        WEEK.forEachIndexed { i, w ->
            val d = DayOfWeek.of(i + 1)
            val (en, sp, ja) = w.split('|')
            m.take(Regex("$PRE\\b(next |this |coming )?$en\\b(?: $part\\b)?"))?.let { r ->
                f = f.copy(day = f.day ?: if (r.groupValues[1] == "next ") Next(d, null) else Of(Weekday(d))); part(r.groupValues[2])?.let { half += it }
            }
            m.take(Regex("(?:\\b(?:para |de )?(?:el |este )(proximo )?|\\b)$sp\\b( que viene| proximo)?"))?.let { r ->
                f = f.copy(day = f.day ?: if (r.groupValues[1].isEmpty() && r.groupValues[2].isEmpty()) Of(Weekday(d)) else Next(d, null))
            }
            m.take(Regex("(今週|来週|再来週)?の?${ja.removeSuffix("日?")}(?:日)?(?:に|の|は)?"))?.let { r ->
                f = f.copy(day = f.day ?: when (r.groupValues[1]) { "来週" -> Next(d, 1); "再来週" -> Next(d, 2); else -> Of(Weekday(d)) })
            }
        }
        for ((i, w) in ORDINALS.withIndex().reversed()) m.replace(Regex("\\bthe (?:(twenty|thirty) )?$w\\b(?= of|$| \\|)")) { r ->
            "the ${i + 1 + when (r.groupValues[1]) { "twenty" -> 20; "thirty" -> 30; else -> 0 }}th" }
        for ((i, w) in MONTHS_EN.withIndex()) {
            val r = m.take(Regex("$PRE\\b(?:$w) (?:the )?(\\d{1,2})(?:st|nd|rd|th)?\\b(?! ?(?:[:\\d]|am|pm))")) ?: m.take(Regex("$PRE\\b(?:the )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(?:$w)\\b")) ?: continue
            f = f.copy(day = f.day ?: On(i + 1, n(r.groupValues[1])))
        }
        for ((i, w) in MONTHS_ES.withIndex()) m.take(Regex("(?:\\b(?:para )?(?:el )?(?:dia )?)?\\b(\\d{1,2}) de (?:$w)\\b"))?.let { r -> f = f.copy(day = f.day ?: On(i + 1, n(r.groupValues[1]))) }
        m.take(Regex("(\\d{1,2}) ?月 ?(\\d{1,2}) ?日(?:に|の|は)?"))?.let { r -> f = f.copy(day = f.day ?: On(n(r.groupValues[1]), n(r.groupValues[2]))) }
        m.take(Regex("(\\d{1,2}) ?日(?!間|後|前|目)(?:に|の|は)?"))?.let { r -> f = f.copy(day = f.day ?: On(null, n(r.groupValues[1]))) }
        m.take(Regex("$PRE\\bthe (\\d{1,2})(?:st|nd|rd|th)\\b|\\b(?:para )?el (?:dia )?(\\d{1,2})\\b(?! (?:por|de))"))?.let { r -> f = f.copy(day = f.day ?: On(null, n(r.groupValues[1] + r.groupValues[2]))) }

        // ---- the part of the day, only where it cannot be part of the title
        m.take(Regex("\\bin the $part\\b|\\bat (night)\\b|\\b(?:de|por|en|a) la (manana|tarde|noche)\\b|(?<=\\| )(朝|昼|夕方|夜|晩)(?:に)?"))?.let { r -> part(r.groupValues.drop(1).firstOrNull { it.isNotEmpty() })?.let { half += it } }
        if (bare) {
            m.take(Regex("^\\W*(am|pm|(?:the )?(?:morning|afternoon|evening|night)|(?:la )?(?:manana|tarde|noche)|午前|午後|朝|夜)中?\\W*$"))?.let { r -> part(r.groupValues[1].removePrefix("the ").removePrefix("la "))?.let { half += it } }
            if (times.isEmpty()) hour("(?<![\\d:_])$H(?:[: ]?(\\d\\d))?(?![\\d:_])") { c(it[1], it[2]) }
        }

        val all = times.distinctBy { it.first.hour to it.first.minute }
        if (all.size > 1 || half.toSet().size > 1) return f.copy(many = true)
        half.firstOrNull()?.let { f = f.copy(half = it) }
        all.firstOrNull()?.let { (k, h) -> if (f.hour == null) f = f.copy(hour = k.hour, minute = k.minute, fixed = k.fixed, half = h ?: f.half) else f = f.copy(many = true) }
        return f
    }

    private fun span(f: Found, h1: String, m1: String, p1: Half?, h2: String, m2: String, p2: Half?): Found {
        // "from 10 to 1 pm": the first half of the day is only the second's when that keeps the order.
        val same = p1 == Half.PM && p2 == Half.PM && n(h1) % 12 > n(h2) % 12
        return f.copy(hour = n(h1), minute = n(m1), half = if (same) Half.AM else p1, fixed = h1.length == 2 && h1[0] == '0', untilHour = n(h2), untilMinute = n(m2), untilFixed = n(h2) > 12)
    }

    fun date(d: Day, t: LocalTime?, now: LocalDateTime): LocalDate? {
        val today = now.toLocalDate()
        return when (d) {
            is Of -> when (val x = d.day) {
                Today -> today
                // Before 4 at night, tomorrow is the day after he sleeps.
                Tomorrow -> if (now.hour < 4 && (t == null || t.hour >= 4)) today else today.plusDays(1)
                is Later -> today.plusDays(x.days.toLong())
                is Weekday -> (if (t == null || today.atTime(t) > now) today else today.plusDays(1)).with(TemporalAdjusters.nextOrSame(x.day))
            }
            is Next -> if (d.weeks == null) today.with(TemporalAdjusters.next(d.day))
                else today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).plusWeeks(d.weeks.toLong()).with(TemporalAdjusters.nextOrSame(d.day))
            is On -> runCatching {
                if (d.month != null) LocalDate.of(today.year, d.month, d.day).let { if (it < today) LocalDate.of(today.year + 1, d.month, d.day) else it }
                else (0..2L).firstNotNullOf { k -> runCatching { today.withDayOfMonth(1).plusMonths(k).withDayOfMonth(d.day) }.getOrNull()?.takeIf { it >= today } }
            }.getOrNull()
        }
    }

    enum class For { ALARM, REMIND, EVENT }

    fun resolve(f: Found, now: LocalDateTime, use: For): At {
        if (f.many) return At.Many
        if (f.after != null) {
            if (f.after.isZero || f.after > Duration.ofDays(400)) return At.Missing
            val at = now.plus(f.after)
            val whole = if (at.second > 0 || at.nano > 0) at.truncatedTo(ChronoUnit.MINUTES).plusMinutes(1) else at
            return At.Ok(whole, f.length?.let { whole.plus(it) })
        }
        fun ok(at: LocalDateTime, guess: Boolean = false): At = if (at <= now) At.Past(at) else At.Ok(at, end(f, at), guess)
        if (f.hour == null) {
            val d = f.day?.let { date(it, null, now) } ?: if (f.half != null) now.toLocalDate() else return At.Missing
            if (use == For.ALARM) return At.Missing
            if (use == For.EVENT) return if (f.half == null) At.AllDay(d) else At.Missing
            if (f.half == null && d == now.toLocalDate()) return At.Missing
            val at = d.atTime(when (f.half) { Half.PM -> 15; Half.NIGHT -> 20; else -> 9 }, 0)
            return if (f.day == null && at <= now) ok(at.plusDays(1), true) else ok(at, true)
        }
        if (f.hour > 23 || f.minute > 59) return At.Missing
        if (f.half == Half.AM && f.hour > 12) return At.Missing
        val fixed: Int? = when {
            f.fixed || f.hour == 0 || f.hour > 12 -> f.hour
            f.half == Half.AM -> f.hour % 12
            f.half == Half.PM -> f.hour % 12 + 12
            f.half == Half.NIGHT -> if (f.hour == 12) 24 else if (f.hour <= 4) f.hour + 24 else f.hour + 12
            else -> null
        }
        fun on(h: Int): LocalDateTime {
            val t = LocalTime.of(h % 24, f.minute)
            val d = f.day?.let { date(it, if (h >= 24) null else t, now) }
            val at = (d ?: now.toLocalDate()).atTime(t).plusDays(if (h >= 24) 1 else 0)
            // Already the small hours: "tonight at 1" is within the hour, not a day later.
            if (h >= 24 && now.hour < 5 && (f.day == null || f.day == Of(Today)) && at.minusDays(1) > now) return at.minusDays(1)
            return if (f.day == null && at <= now) at.plusDays(1) else at
        }
        if (f.day != null && date(f.day, null, now) == null) return At.Missing
        if (fixed != null) return ok(on(fixed))
        val am = on(f.hour % 12); val pm = on(f.hour % 12 + 12)
        if (use == For.ALARM) return if (am <= now) ok(pm) else At.Either(am, pm)
        // Nobody plans the small hours without saying so.
        if (f.hour == 12 || f.hour in 1..5) return ok(pm)
        val today = f.day == null || am.toLocalDate() == now.toLocalDate()
        if (!today) return if (f.hour == 6) At.Either(am, pm) else ok(am)
        val left = listOf(am, pm).filter { it > now && it.toLocalDate() == now.toLocalDate() }
        return when {
            left.size == 1 -> ok(left[0])
            left.size == 2 -> At.Either(am, pm)
            f.day != null -> At.Past(pm)
            else -> ok(if (f.hour == 6) minOf(am, pm) else am)
        }
    }

    private fun end(f: Found, at: LocalDateTime): LocalDateTime? {
        if (f.length != null) return at.plus(f.length)
        val h = f.untilHour ?: return null
        if (h > 24 || f.untilMinute > 59) return null
        val step = if (f.untilFixed || h == 0) 24L else 12L
        var e = at.toLocalDate().atTime(h % 24, f.untilMinute)
        while (e <= at) e = e.plusHours(step)
        return e
    }

    // ---- lengths, for the timer
    private const val N = "(?<![\\d:_])(\\d+)(?:_(\\d))?"
    private val WHOLE = listOf(
        Regex("\\bhalf an hour\\b|\\bhalf hour\\b|\\bmedia hora\\b") to 1800L, Regex("\\b(?:a )?quarter of an hour\\b|\\b(?:un )?cuarto de hora\\b") to 900L,
        Regex("\\bthree quarters of an hour\\b|\\btres cuartos de hora\\b|\\b3 (?:quarters of an|cuartos de) hora?\\b") to 2700L,
        Regex("\\b(?:an|1)? ?hour and a half\\b|\\b(?:una |1 )?hora y media\\b") to 5400L, Regex("\\bhalf a minute\\b|\\bmedio minuto\\b") to 30L, Regex("\\b(?:a|1) minute and a half\\b|\\b(?:un |1 )?minuto y medio\\b") to 90L,
    )
    private val PARTS = Regex("$N ?(?:-)?(hours?|hrs?|horas?|時間|minutes?|mins?|min|minutos?|分|seconds?|secs?|segundos?|秒)(半| and a half| y medi[ao])?(?![a-z])" +
        "|(?<![\\p{L}\\d])(an?|una?) (hours?|horas?|minutes?|minutos?|seconds?|segundos?)\\b|$N and a half (hours?|minutes?)\\b")

    /** Seconds, or null when there is no length, or more than one. Cuts what it read. */
    fun length(m: Marked): Long? {
        for ((re, s) in WHOLE) if (m.take(re) != null) return if (PARTS.containsMatchIn(m.text)) null else s
        var total = 0L; var last = Long.MAX_VALUE; var end = -1
        val found = PARTS.findAll(m.text).toList()
        if (found.isEmpty()) return null
        for (x in found) {
            val g = x.groupValues
            val unit = g[3] + g[6] + g[9]
            val one = when { unit.startsWith("h") || unit == "時間" -> 3600L; unit.startsWith("m") || unit == "分" -> 60L; else -> 1L }
            // "5 minutes ... 10 minutes" is two lengths, not one.
            if (one >= last || (end >= 0 && !Regex("[ |]*(?:and|y|con|と)?[ |]*").matches(m.text.substring(end, x.range.first)))) return null
            val num = (g[1] + g[7]).toLongOrNull()?.coerceAtMost(1_000_000) ?: 1L
            total += num * one + (g[2] + g[8]).ifEmpty { "0" }.toLong() * one / 10 + if (g[4].isNotEmpty() || g[7].isNotEmpty()) one / 2 else 0
            last = one; end = x.range.last + 1
        }
        m.cut(found.first().range.first..found.last().range.last)
        return total.takeIf { it > 0 }
    }
}
