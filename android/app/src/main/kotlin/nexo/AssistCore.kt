package nexo

import java.time.LocalDateTime

/** Something the phone does. The PC may ask for the same ones (Turns.acts). */
sealed interface Act {
    /** `days`: ISO weekdays for one that repeats. */
    data class Alarm(val at: LocalDateTime, val days: List<Int> = emptyList()) : Act
    data class Timer(val seconds: Long, val label: String = "") : Act
    data class Remind(val at: LocalDateTime, val text: String) : Act
    data class Event(val title: String, val start: LocalDateTime, val end: LocalDateTime? = null, val place: String = "", val allDay: Boolean = false) : Act
    data class Open(val app: String) : Act
    data class Nav(val to: String) : Act
    data class Search(val q: String, val video: Boolean = false) : Act
    /** `number` once the phone knows which one. */
    data class Call(val to: String, val number: String? = null) : Act
    data class Message(val to: String, val text: String, val via: String? = null, val number: String? = null) : Act
    data class Mail(val to: String, val subject: String, val body: String) : Act
    data class Torch(val on: Boolean) : Act
    data class Volume(val set: Int? = null, val step: Int = 0) : Act
    data class Media(val op: String) : Act
    data class Play(val q: String, val app: String? = null) : Act
    data class Page(val path: String) : Act
    data object Alarms : Act
    data object Timers : Act
}

/** Answers that only this phone has. */
enum class Own { NEXT, TIME, DATE, BATTERY, ALARM, REMINDERS, UNDO, KAJI_START, KAJI_PAUSE, KAJI_RESUME, KAJI_DONE }

data class Choice(val label: String, val act: Act)

/** A question the phone asked, with what was already said. */
sealed interface Pending {
    data class Alarm(val p: AlarmCore.Pending) : Pending
    data class Timer(val label: String) : Pending
    data class Remind(val text: String, val found: When.Found) : Pending
    data class Event(val title: String, val place: String, val found: When.Found) : Pending
    data class Message(val to: String, val via: String?) : Pending
    data class Pick(val of: List<Choice>) : Pending
    /** On screen and about to be set: he can still say another time, yes or no. */
    data class Trial(val act: Act) : Pending
    /** The PC did not answer: keep his words as a card? */
    data class Keep(val words: String) : Pending
}

sealed interface Out {
    /** `fix`: it replaces the last one, which he said was wrong. */
    data class Do(val act: Act, val guess: Boolean = false, val fix: Boolean = false) : Out
    data class Ask(val say: String, val pending: Pending, val choices: List<Choice> = emptyList()) : Out
    data class Tell(val say: String) : Out
    data class Local(val what: Own, val text: String = "") : Out
    data class Keep(val words: String) : Out
    data object Stop : Out
    /** About the one on screen: set it now, drop it, or it is wrong and the right one was not understood. */
    data object Yes : Out
    data object No : Out
    data object Wrong : Out
    /** For Nexo on the PC. */
    data object Other : Out
}

/** What the sentence alone does not say. */
data class Ctx(val now: LocalDateTime, val lang: Lang = Lang.EN, val kaji: Boolean = false, val music: Boolean = false, val last: Act? = null)

/**
 * What the side button heard, read on the phone. When unsure the answer is Other: the PC understands more, and can send an action back.
 * The order matters: what carries its own words (a reminder, a message) comes before what is found by one word.
 */
object AssistCore {
    /** All the readings the speech service gave of the same words. When two of them give another time or number, he picks. */
    fun hear(readings: List<String>, c: Ctx, pending: Pending? = null): Out {
        val said = readings.map { it.trim() }.filter { it.isNotEmpty() }.ifEmpty { return Out.Other }
        val first = one(said.first(), c, pending)
        val act = (first as? Out.Do)?.act ?: return first
        val mine = measure(act) ?: return first
        for (s in said.drop(1)) {
            val other = when (val o = one(s, c, pending)) {
                is Out.Do -> o.act
                // "9:10" read another way as a time that needs a question is a disagreement too, unless one half of it is the same time.
                is Out.Ask -> o.choices.takeIf { x -> x.isNotEmpty() && x.none { measure(it.act) == mine } }?.first()?.act
                else -> null
            } ?: continue
            val m = measure(other) ?: continue
            if (other::class != act::class || m == mine) continue
            return choose(if (act is Act.Timer || act is Act.Volume) c.lang.whichOne() else c.lang.whichTime(), listOf(act, other), c)
        }
        return first
    }

    /** The number in an action that a misheard word would change. */
    private fun measure(a: Act): Any? = when (a) {
        is Act.Alarm -> a.at to a.days; is Act.Timer -> a.seconds; is Act.Remind -> a.at; is Act.Event -> Triple(a.start, a.end, a.allDay)
        is Act.Volume -> a.set; else -> null
    }
    private fun choose(say: String, acts: List<Act>, c: Ctx): Out = acts.map { Choice(c.lang.label(it, c.now), it) }.let { Out.Ask(say, Pending.Pick(it), it) }

    private const val EN = AlarmCore.EN_LEAD
    private const val ES = AlarmCore.ES_LEAD
    private fun has(m: Marked, re: Regex) = re.containsMatchIn(m.text)

    fun one(said: String, c: Ctx, pending: Pending? = null): Out {
        val m = Marked(said)
        if (m.text.isEmpty()) return Out.Other
        if (pending != null) answer(said, c, pending)?.let { return it }
        if (STOP.matches(bare(m.text))) return Out.Stop
        fix(said, c)?.let { return it }
        // Two orders in one sentence are for the PC, which can send both back.
        if (TWO.containsMatchIn(m.text)) return Out.Other
        for (read in listOf(::own, ::timer, ::remind, ::event, ::alarm, ::message, ::mail)) read(said, c)?.let { return it }
        // Below, nothing he says ends up in a text, so a polite ending is dropped.
        val plain = said.replace(POLITE, "").ifEmpty { said }
        for (read in listOf(::call, ::torch, ::volume, ::play, ::nav, ::search, ::page, ::open, ::own)) read(plain, c)?.let { return it }
        return Out.Other
    }
    private val POLITE = Regex(",?\\s+(?:please|por favor|porfa|thanks|gracias)[\\s.!?]*$", RegexOption.IGNORE_CASE)
    private fun bare(s: String) = s.replace(Regex("^(?:(?:ok|okay|no|nexo|please|por favor|bueno|ya|y|and|じゃあ|はい|もう) )+"), "").replace(Regex(" (?:nexo|please|por favor|now|ya)$"), "").trim()

    private val STOP = Regex("stop(?: it| listening| talking)?|cancel|never ?mind|that's all|that is all|that's it|good ?bye|bye(?: bye)?|no thanks|no thank you|thanks|thank you(?: very much| so much)?|close|quiet|be quiet|shut up|forget it|nothing|all good|" +
        "para|parar|basta|cancela|cancelar|nada(?: mas)?|eso es todo|es todo|muchas gracias|gracias|adios|chau|chao|cierra|cierrate|listo|olvidalo|dejalo|callate|silencio|detente|no gracias|" +
        "ストップ|止めて|止まって|やめて|終わり|終了|もういい|もういいよ|ありがとう(?:ございます)?|どうも|大丈夫(?:です)?|キャンセル|閉じて|いいです|何でもない|なんでもない|さようなら|バイバイ|静かにして")
    private val YES = Regex("(?:yes|yeah|yep|yup|sure|ok|okay|of course|please do|do it|go ahead|keep it|si|claro|dale|bueno|por supuesto|hazlo|guardalo|vale|de acuerdo|はい|うん|ええ|お願い(?:します)?|いいよ|そうして|そう|オーケー)(?: (?:please|por favor|nexo|do|claro))?")
    private val NO = Regex("(?:no|nope|nah|not now|don't|no quiero|ahora no|dejalo|いいえ|いや|いらない|ううん|やめて|結構です)(?: (?:thanks|thank you|gracias|please|por favor))?")
    private const val VERBS = "(?:set|remind|call|text|message|send|open|play|turn|add|create|tell|email|put|start|wake|schedule|pon|ponme|recuerdame|recordame|llama|manda|envia|abre|reproduce|agrega|anade|crea|despiertame|dile|busca)"
    private val TWO = Regex("\\S.* (?:and(?: then| also)?|then|also|y(?: luego| despues| tambien)?|luego) $VERBS\\b|(?:して|かけて|送って|開いて|つけて|セットして)(?:から|、| )?(?:それから|そして|あと|で) ?\\S")

    // ---- the answer to a question
    private fun answer(said: String, c: Ctx, p: Pending): Out? {
        val m = Marked(said); AlarmCore.numbers(m)
        val short = bare(Marked(said).text)
        if (p is Pending.Keep) return if (YES.matches(short) || YES.matches(Marked(said).text)) Out.Keep(p.words) else if (NO.matches(short) || NO.matches(Marked(said).text)) Out.Stop else null
        if (p is Pending.Trial) return trial(said, short, c, p.act)
        if (STOP.matches(short) || NO.matches(short)) return Out.Stop
        // A whole new order is not an answer.
        val fresh = one(said, c)
        if (p !is Pending.Message && fresh !is Out.Other && !(fresh is Out.Ask && p is Pending.Alarm)) return fresh
        return when (p) {
            is Pending.Keep, is Pending.Trial -> null
            is Pending.Pick -> pick(said, c, p)
            is Pending.Alarm -> when (val h = AlarmCore.hear(said, c.now, p.p, c.lang)) {
                is AlarmCore.Heard.Ring -> Out.Do(Act.Alarm(h.at))
                is AlarmCore.Heard.Ask -> {
                    val f = When.read(m, true)
                    if (h.pending == p.p && f.empty) null else ask(h, c)
                }
                is AlarmCore.Heard.No -> far(said, c, p.p.wake) ?: Out.Tell(h.why)
                AlarmCore.Heard.Other -> null
            }
            is Pending.Timer -> {
                val s = When.length(m) ?: Regex("^\\W*(\\d{1,3})\\W*$").find(m.text)?.let { it.groupValues[1].toLong() * 60 }
                if (s == null) null else if (s > 86_400) Out.Tell(c.lang.tooLong()) else Out.Do(Act.Timer(s, p.label))
            }
            is Pending.Remind -> if (p.text.isEmpty()) remindAt(clean(said), p.found, c) else {
                val f = When.read(m, true)
                if (f.empty) null else remindAt(p.text, p.found.plus(f), c)
            }
            is Pending.Event -> if (p.title.isEmpty()) eventAt(clean(said), p.place, p.found, c) else {
                val f = When.read(m, true, true)
                if (f.empty) null else eventAt(p.title, p.place, p.found.plus(f), c)
            }
            is Pending.Message -> Out.Do(Act.Message(p.to, m.original.trim(), p.via))
        }
    }
    private val NTH = listOf(Regex("\\b(?:first|1st|1|primer[ao]?)\\b|最初|一番目|一つ目|1番|前者"), Regex("\\b(?:second|2nd|2|segund[ao]|last|ultim[ao])\\b|二番|二つ目|2番|後者|最後"), Regex("\\b(?:third|3rd|3|tercer[ao]?)\\b|三番|三つ目|3番"), Regex("\\b(?:fourth|4|cuart[ao])\\b|四番|4番"))
    private fun pick(said: String, c: Ctx, p: Pending.Pick): Out? {
        val m = Marked(said); AlarmCore.numbers(m)
        fun go(x: Choice) = Out.Do(x.act)
        if (p.of.size == 1 && YES.matches(bare(Marked(said).text))) return go(p.of[0])
        Marked(said).text.let { s -> NTH.forEachIndexed { i, re -> if (Regex("(?:the |la |el )?(?:${re.pattern})(?: one)?(?:の)?(?:ほう|方)?(?:で|です)?").matches(s) && !Regex("\\d").containsMatchIn(s)) return p.of.getOrNull(i)?.let(::go) } }
        // A time next: "at 2" is not "the second one".
        val timed = p.of.filter { it.act is Act.Alarm || it.act is Act.Remind || it.act is Act.Event }
        if (timed.isNotEmpty()) {
            val f = When.read(m, true)
            fun at(a: Act) = when (a) { is Act.Alarm -> a.at; is Act.Remind -> a.at; is Act.Event -> a.start; else -> null }!!
            if (f.hour != null || f.half != null) {
                val fit = timed.filter { x -> val t = at(x.act)
                    (f.hour == null || (f.hour % 12 == t.hour % 12 && f.minute == t.minute && (f.hour <= 12 || f.hour == t.hour))) &&
                        (f.half == null || (f.half == AlarmCore.Half.AM) == (t.hour in 0..11)) }
                if (fit.size == 1) return go(fit[0])
                // Neither of the two: the time he says now is the one.
                if (fit.isEmpty() && f.hour != null) (When.resolve(f.copy(half = f.half ?: if (at(timed[0].act).hour < 12) AlarmCore.Half.AM else AlarmCore.Half.PM), c.now, When.For.ALARM) as? When.At.Ok)?.let { r ->
                    return when (val a = timed[0].act) { is Act.Alarm -> Out.Do(a.copy(at = r.at)); is Act.Remind -> Out.Do(a.copy(at = r.at)); is Act.Event -> Out.Do(a.copy(start = r.at, end = null)); else -> null }
                }
                return null
            }
        }
        When.length(Marked(said).also { AlarmCore.numbers(it) })?.let { s -> p.of.firstOrNull { (it.act as? Act.Timer)?.seconds == s }?.let { return go(it) } }
        val t = Marked(said).text
        p.of.filter { x -> Marked(x.label).text.let { l -> l.length > 1 && (l in t || (t.length > 2 && t in l)) } }.singleOrNull()?.let { return go(it) }
        if (Regex("ライン").containsMatchIn(t)) p.of.firstOrNull { it.label == "LINE" }?.let { return go(it) }
        NTH.forEachIndexed { i, re -> if (re.containsMatchIn(m.text)) p.of.getOrNull(i)?.let { return go(it) } }
        return null
    }

    // ---- "no, 9:10"
    private val WRONG = Regex("^(?:no+|nope|wrong|not that|that's wrong|that is wrong|i said|i meant|make it|change it to|sorry|esta mal|asi no|dije|te dije|quise decir|digo|cambialo a|mejor|いや|いいえ|違う|違います|ちがう|そうじゃなくて|じゃなくて|やっぱり)(?: (?:no|i said|i meant|make it|it's|dije|te dije|quise decir|mejor))*(?:よ|、| |$)+")
    private val RIGHT = Regex("(?:set it|set|yes set it|correct|that's right|that is right|right|perfect|exactly|good|great|ponla|ponlo|correcto|asi es|exacto|perfecto|esta bien|それで|それでいい(?:です)?|合ってる|セットして|オッケー)")
    private val SHIFT = Regex("^\\W*(?:(\\d+) (?:minutes?|minutos?) (later|earlier|more|less|mas(?: tarde)?|menos|antes|despues)|(\\d+)分(遅く|早く|後に|前に))\\W*(?:して)?$")
    private fun trial(said: String, short: String, c: Ctx, a: Act): Out {
        if (YES.matches(short) || YES.matches(Marked(said).text) || RIGHT.matches(short)) return Out.Yes
        if (NO.matches(short) && !Regex("no no").matches(short) || STOP.matches(short)) return Out.No
        val m = Marked(said); AlarmCore.numbers(m)
        SHIFT.find(m.text)?.let { r ->
            val g = r.groupValues; val by = (g[1] + g[3]).toLong().coerceAtMost(1440) * if ((g[2] + g[4]) in setOf("earlier", "less", "menos", "antes", "早く", "前に")) -1 else 1
            return Out.Do(shift(a, by, c.now), fix = true)
        }
        fix(said, c.copy(last = a), true)?.let { return it }
        if (WRONG.containsMatchIn(Marked(said).text)) return Out.Wrong
        val o = one(said, c)
        // A number in words not understood was most likely another time: ask, and set nothing.
        return if (o == Out.Other && m.text.any(Char::isDigit)) Out.Wrong else o
    }
    /** The same one some minutes earlier or later. It never ends up in the past. */
    fun shift(a: Act, minutes: Long, now: LocalDateTime): Act {
        fun ahead(t: LocalDateTime): LocalDateTime { var x = t; while (x <= now) x = x.plusDays(1); while (minutes < 0 && a is Act.Alarm && a.days.isEmpty() && x > a.at.plusHours(12)) x = x.minusDays(1).takeIf { it > now } ?: break; return x }
        return when (a) { is Act.Alarm -> a.copy(at = ahead(a.at.plusMinutes(minutes))); is Act.Remind -> a.copy(at = ahead(a.at.plusMinutes(minutes))); is Act.Timer -> a.copy(seconds = (a.seconds + minutes * 60).coerceIn(minOf(60, a.seconds), 86_400)); else -> a }
    }
    private fun fix(said: String, c: Ctx, sure: Boolean = false): Out? {
        val last = c.last ?: return null
        val m = Marked(said)
        if (m.take(WRONG) == null && !sure) return null
        AlarmCore.numbers(m)
        if (last is Act.Timer) return When.length(m)?.takeIf { it <= 86_400 }?.let { Out.Do(last.copy(seconds = it), fix = true) }
        val f = When.read(m, true)
        if (f.empty || f.many || m.rest().length > 14) return null
        val (at, use) = when (last) { is Act.Alarm -> last.at to When.For.ALARM; is Act.Remind -> last.at to When.For.REMIND; is Act.Event -> last.start to When.For.EVENT; else -> return null }
        // What he does not repeat stays: the day, and the half of the day.
        val day = f.day ?: if (f.after == null && at.toLocalDate() != c.now.toLocalDate()) When.On(at.monthValue, at.dayOfMonth) else null
        val full = f.copy(day = day, hour = f.hour ?: if (f.after == null && f.day != null) at.hour else null, minute = if (f.hour == null) at.minute else f.minute, fixed = f.fixed || f.hour == null,
            half = f.half ?: if (f.hour != null && f.hour <= 12 && !f.fixed) (if (at.hour < 12) AlarmCore.Half.AM else AlarmCore.Half.PM) else null)
        val new = (When.resolve(full, c.now, use) as? When.At.Ok)?.at ?: return null
        return Out.Do(when (last) { is Act.Alarm -> last.copy(at = new); is Act.Remind -> last.copy(at = new); is Act.Event -> last.copy(start = new, end = null); else -> return null }, fix = true)
    }

    // ---- what only the phone knows
    private val OWN = listOf(
        Own.NEXT to Regex("$EN(?:what's next|what is next|whats next|next up|what do i have next|what's coming up|what comes next)(?: (?:today|for me|on my list|up))*$|$ES(?:que sigue|que viene(?: ahora| despues)?|que tengo (?:ahora|despues|luego)|lo siguiente|cual es lo siguiente|que me toca(?: ahora)?)$|^(?:次は?(?:何|なに)?(?:ですか|だっけ)?|次の予定(?:は|を教えて)?(?:何ですか|なに|何)?)$"),
        Own.TIME to Regex("$EN(?:what time is it|what's the time|tell me the time)(?: now)?$|$ES(?:que horas? (?:es|son)|dime la hora|me dices la hora)$|^(?:今)?(?:何時|なんじ)(?:ですか|かな|か教えて)?$|^時間を教えて$"),
        Own.DATE to Regex("$EN(?:what day is (?:it|today)|what's (?:the date|today's date)(?: today)?|what is (?:the date|today's date)(?: today)?|what date is it)(?: today)?$|$ES(?:que (?:dia|fecha) es(?: hoy)?|a que (?:dia )?estamos(?: hoy)?|cual es la fecha(?: de hoy)?)$|^今日は?(?:何日|何曜日|なんにち|何月何日)(?:ですか|だっけ)?$"),
        Own.BATTERY to Regex("$EN(?:how much battery (?:do i have|is left|have i got)(?: left)?|battery(?: level)?|what's my battery(?: level)?)$|$ES(?:cuanta bateria (?:tengo|queda|me queda)|(?:nivel de )?bateria)$|^(?:バッテリー|電池)(?:は)?(?:残量|あと)?(?:は)?(?:どのくらい|何パーセント|いくつ|残り)?(?:ですか|残ってる)?$"),
        Own.ALARM to Regex("$EN(?:when(?:'s| is) my (?:next )?alarm|what time is my alarm(?: set for)?|do i have an alarm(?: set)?|next alarm)$|$ES(?:a que hora (?:es|esta|suena) (?:mi|la) (?:proxima )?alarma|cuando (?:es|suena) (?:mi|la) (?:proxima )?alarma|tengo (?:una |alguna )?alarma(?: puesta)?|proxima alarma)$|^(?:次の)?アラームは?(?:何時|いつ)(?:ですか)?$"),
        Own.REMINDERS to Regex("$EN(?:(?:show|list|read)(?: me)? my reminders|what are my reminders|what reminders do i have|my reminders|do i have (?:any )?reminders)$|$ES(?:(?:muestrame|mostrame|lee|dime|ver) (?:mis|los) recordatorios|que recordatorios tengo|mis recordatorios|tengo recordatorios)$|^リマインダー(?:を)?(?:見せて|一覧|教えて)$"),
        Own.UNDO to Regex("$EN(?:undo(?: that| it)?|(?:cancel|delete|remove) (?:that|it|the (?:last )?reminder|that reminder|my reminder))$|$ES(?:deshaz(?:lo)?|deshacer|(?:cancela|borra|quita|elimina)(?:lo| eso| (?:el|ese|mi) (?:ultimo )?recordatorio))$|^(?:今のなし|取り消して|(?:その|今の|さっきの)?リマインダー(?:を)?(?:消して|取り消して|削除して|キャンセルして))$"),
    )
    private const val KAJI = "(?:the |my )?(?:(?:chore|kaji|cleaning|housework)s?(?: timer)?)"
    private const val TAREA = "(?:(?:el |la |mi )?(?:(?:temporizador|cronometro) (?:de|del) )?(?:la |las )?(?:tareas?(?: de (?:la )?casa)?|kaji|limpieza|quehaceres?))"
    private val KAJIS = listOf(
        Own.KAJI_START to Regex("$EN(?:start|begin) $KAJI$|$ES(?:inicia|empieza|comienza|empeza|arranca|iniciar|empezar) $TAREA$|^(?:家事|カジ)(?:の)?(?:タイマー)?(?:を)?(?:開始(?:して)?|始めて|始める|スタート(?:して)?)$"),
        Own.KAJI_PAUSE to Regex("$EN pause $KAJI$|$EN(?:pause|hold) $KAJI$|$ES(?:pausa|pausar|pon en pausa|detiene) $TAREA$|^(?:家事|カジ)(?:の)?(?:タイマー)?(?:を)?(?:一時停止(?:して)?|止めて|中断(?:して)?|休憩)$"),
        Own.KAJI_RESUME to Regex("$EN(?:resume|continue|unpause|restart) $KAJI$|$ES(?:reanuda|continua|sigue con|segui con) $TAREA$|^(?:家事|カジ)(?:の)?(?:タイマー)?(?:を)?(?:再開(?:して)?|続けて)$"),
        Own.KAJI_DONE to Regex("$EN(?:(?:finish|end|complete|stop) $KAJI|$KAJI (?:is )?(?:done|finished|complete)|(?:i'm |i am |i )?(?:done|finished)(?: with)? $KAJI)$|$ES(?:(?:termina|finaliza|completa|acaba) $TAREA|(?:ya )?(?:termine|acabe) (?:con )?$TAREA|$TAREA (?:lista|terminada|hecha))$|^(?:家事|カジ)(?:の)?(?:タイマー)?(?:が|を)?(?:終わった(?:よ)?|完了(?:して)?|終了(?:して)?|終わり(?:ました)?)$"),
    )
    private fun own(said: String, c: Ctx): Out? {
        val s = Marked(said).text
        (OWN + KAJIS).firstOrNull { it.second.containsMatchIn(s) }?.let { return Out.Local(it.first) }
        // With a chore running, "the timer" is that one.
        val timer = Regex("$EN(pause|stop|resume|continue|finish) (?:the |my )?timer$|$ES(pausa|para|deten|reanuda|continua|termina) (?:el |mi )?(?:temporizador|cronometro)$|^タイマー(?:を)?(一時停止|止めて|停止|再開|終わり|消して)(?:して)?$").find(s) ?: return null
        val v = timer.groupValues.drop(1).first { it.isNotEmpty() }
        if (!c.kaji) return Out.Do(Act.Timers)
        return Out.Local(when (v) { "resume", "continue", "reanuda", "continua", "再開" -> Own.KAJI_RESUME; "finish", "termina", "終わり" -> Own.KAJI_DONE; else -> Own.KAJI_PAUSE })
    }

    // ---- timer
    private val TIMER = Regex("$EN(?:(?:set|start|create|make|put|begin|give me|i need|add)(?: me)?(?: up)? )?(?:(?:an?|the|another|1) )?(?:[\\d_a-z :-]{0,30} )?timer\\b|$EN(?:count down|countdown)\\b|" +
        "$ES(?:(?:pon|pone|ponme|poneme|poner|inicia|empieza|crea|activa|configura|programa|quiero|necesito)(?: me)? )?(?:(?:un|el|otro) )?(?:temporizador|timer|cronometro|cuenta regresiva|cuenta atras)\\b|" +
        "タイマー|(?:\\d|分|秒|時間)(?:を)?(?:計って|測って|はかって|カウント)|(?:分|秒|時間)(?:後に|たったら|経ったら)(?:教えて|知らせて|呼んで|鳴らして)$")
    private val TIMER_WORD = Regex("\\btimer\\b|\\btemporizador\\b|タイマー")
    private val TIMER_OTHER = Regex("\\b(?:cancel|delete|remove|how much|how long|left|cuanto|falta|cancela|borra|quita|apaga|turn off)\\b|残り|消して|キャンセル|あと何")
    private fun timer(said: String, c: Ctx): Out? {
        val m = Marked(said); AlarmCore.numbers(m)
        if (has(m, TIMER_WORD) && has(m, TIMER_OTHER)) return Out.Do(Act.Timers)
        if (!has(m, TIMER)) return null
        val s = When.length(m)
        if (s == null) {
            if (m.text.any { it.isDigit() } || has(m, Regex("\\b(?:hours?|minutes?|minutos?|horas?)\\b"))) return Out.Ask(c.lang.howLong(), Pending.Timer(""))
            val label = label(m) ?: return null
            return Out.Ask(c.lang.howLong(), Pending.Timer(label))
        }
        val label = label(m) ?: return null
        return if (s > 86_400) Out.Tell(c.lang.tooLong()) else Out.Do(Act.Timer(s, label))
    }
    /** What the timer is for. Null when the sentence says more than a timer does. */
    private fun label(m: Marked): String? {
        m.take(Regex("\\b(?:called|named|llamado) (?=\\S)"))
        m.take(Regex("\\b(?:please|por favor|now|ahora)\\b"))
        m.take(Regex("$EN(?:(?:set|start|create|make|put|begin|give me|i need|add)(?: me)?(?: up)?\\b|(?:count down|countdown)\\b)|$ES(?:pon|pone|ponme|poneme|poner|inicia|empieza|crea|activa|configura|programa|quiero|necesito)(?: me)?\\b"))
        m.take(Regex("\\btimer\\b|\\b(?:temporizador|cronometro|cuenta regresiva|cuenta atras)\\b|タイマー"))
        m.take(Regex("(?:後に|たったら|経ったら)?(?:を)?(?:教えて|知らせて|呼んで|鳴らして|計って|測って|はかって|カウント(?:して)?)(?:ください)?$"))
        while (m.take(Regex("(?:^|\\| ?)[ |]*(?:for|of|de|por|para|to|in|en|a|an|the|un|el|la|los|las)(?= |$)")) != null) Unit
        m.take(Regex("(?:を|に|で|の|と)?(?:セット|かけ|掛け|設定|開始|スタート|始め|お願い|作っ)(?:して|て|します|ください|下さい)*$|(?:して|ください)$"))
        val l = clean(m.rest()).trim('の', 'を', 'に', 'で', 'は', ' ')
        return if (l.length > 40 || Regex("\\b(?:and|y|when|cuando|if|si)\\b").containsMatchIn(Marked(l).text)) null else l
    }

    // ---- reminder
    private val REMIND = Regex("$EN(?:remind me|(?:set|create|add|make|put)(?: me)? (?:an? |the |another )?reminder|reminder|don't let me forget|do not let me forget)\\b(?: (?:to|that|about|of|for)\\b)?|" +
        "$ES(?:recuerdame|recordame|recuerdeme|acuerdame|acordame|hazme acordar|haceme acordar|no me dejes olvidar|me recuerdas|me recuerdes|(?:pon|pone|ponme|poneme|crea|anade|agrega|programa|haz|hazme)(?: me)? (?:un |otro )?recordatorio|recordatorio)\\b(?: (?:de que|que|de|para que|para|sobre)\\b(?! (?:manana|hoy|pasado|las?|el) ))?")
    private val REMIND_JA = Regex("(?:こと|の)?(?:を|って|と|ように|よう|で)?(?:リマインド|リマインダー|思い出させ|忘れないように(?:教え|言っ|知らせ))(?:を)?(?:して|て|設定(?:して)?|セット(?:して)?|作って|追加(?:して)?|お願い(?:します)?|かけて|入れて)?(?:ください|下さい|ね|よ|くれる|もらえる)*$")
    private val REMIND_JA_FIRST = Regex("^(?:リマインダー|リマインド)(?:を|で|に|は)?(?:(?:セット|設定|追加|作成)して)?[ 、:]*")
    private fun remind(said: String, c: Ctx): Out? {
        val m = Marked(said)
        if (has(m, Regex("リマインダー?.*(?:消|削除|見せ|一覧|キャンセル)"))) return null
        val t = REMIND.find(m.text) ?: REMIND_JA.find(m.text) ?: REMIND_JA_FIRST.find(m.text) ?: return null
        if (t.value.isEmpty()) return null
        m.cut(t.range)
        AlarmCore.numbers(m)
        // A repeating one is more than this phone keeps, and Nexo has cards for it.
        if (has(m, AlarmCore.REPEAT) || has(m, Regex("\\bwhen i (?:get|arrive|leave)|\\bcuando (?:llegue|salga)|着いたら|帰ったら"))) return Out.Other
        val f = When.read(m)
        return remindAt(clean(m.rest()), f, c)
    }
    private fun remindAt(text: String, f: When.Found, c: Ctx): Out {
        if (text.isEmpty()) return Out.Ask(c.lang.remindWhat(), Pending.Remind("", f))
        return when (val at = When.resolve(f, c.now, When.For.REMIND)) {
            is When.At.Ok -> Out.Do(Act.Remind(at.at, text), at.guess)
            is When.At.Either -> either(at, Pending.Remind(text, f), c) { Act.Remind(it, text) }
            is When.At.Past -> Out.Ask(c.lang.passed(clockOf(at.at)) + " " + c.lang.whenAsk(), Pending.Remind(text, When.Found()))
            When.At.Many -> Out.Ask(c.lang.manyTimes(), Pending.Remind(text, When.Found()))
            else -> Out.Ask(c.lang.whenAsk(), Pending.Remind(text, f.copy(hour = null)))
        }
    }
    private fun either(e: When.At.Either, p: Pending, c: Ctx, make: (LocalDateTime) -> Act): Out {
        val of = listOf(e.a, e.b).map { Choice(c.lang.label(make(it), c.now), make(it)) }
        return Out.Ask(c.lang.halfOf("%d:%02d".format(if (e.a.hour % 12 == 0) 12 else e.a.hour % 12, e.a.minute)), Pending.Pick(of), of)
    }

    // ---- calendar
    private val EVENT = listOf(
        Regex("$EN(?:add|put|create|make|schedule|set up|book|insert)(?: me)? (?:an? |the )?(?:new )?(?:calendar )?(?:event|entry)\\b(?: (?:called|named|for|to|about|on|in my calendar|on my calendar))?"),
        Regex("$EN(?:add|put|write|schedule|save) (?=.+(?:to|on|in|into) (?:my |the )?(?:calendar|schedule)\\b)"),
        Regex("$EN(?:schedule|book|set up|create|add|arrange) (?:an? |my |the )?(?=(?:\\S+ )?(?:meeting|appointment|call|lunch|dinner|class|lesson|interview|visit)\\b)"),
        Regex("$ES(?:crea|creame|agrega|agregame|anade|anademe|pon|ponme|pone|haz|programa|agenda|agendame|agendar)(?: me)? (?:un |una |el |la )?(?:nuevo |nueva )?evento\\b(?: (?:llamado|que se llame|para|de|en (?:mi|el) calendario))?"),
        Regex("$ES(?:agenda|agendame|agendar|programa|programame)(?: me)? (?:un |una |el |la )?(?=\\S)"),
        Regex("$ES(?:crea|agrega|agregame|anade|anademe|pon|ponme|pone|poneme|mete|apunta|anota)(?: me)? (?=.+(?:al|en el|en mi|a mi|en la|en mi) (?:calendario|agenda)\\b)"),
        Regex("$ES(?:crea|agrega|agregame|anade|pon|ponme|pone|poneme)(?: me)? (?:un |una )?(?=(?:cita|reunion)\\b)"),
        Regex("(?:の|という)?(?:予定|イベント)(?:を)?(?:カレンダーに)?(?:入れて|追加(?:して)?|作って|登録(?:して)?|作成(?:して)?)(?:ください|下さい|ね|おいて)*$|(?:を|の予定を)?(?:カレンダー|予定)に(?:.+を)?(?:入れて|追加(?:して)?|登録(?:して)?|書いて)(?:ください|下さい|ね|おいて)*$"),
    )
    private val CALENDAR = Regex("\\b(?:to|on|in|into) (?:my |the )?(?:calendar|schedule)\\b|\\b(?:al|en el|en mi|a mi|en la) (?:calendario|agenda)\\b|^カレンダーに")
    private fun event(said: String, c: Ctx): Out? {
        val m = Marked(said)
        val r = EVENT.firstNotNullOfOrNull { it.find(m.text) } ?: return null
        if (m.text.startsWith("カレンダーに")) m.take(Regex("(?:の予定)?を?(?:入れて|追加(?:して)?|登録(?:して)?|書いて)(?:ください|下さい|ね|おいて)*$")) else m.cut(r.range)
        m.take(CALENDAR)
        AlarmCore.numbers(m)
        if (has(m, AlarmCore.REPEAT)) return Out.Other
        val f = When.read(m, lengths = true)
        // Without a time, "schedule a call" may be a wish rather than an entry.
        if (f.empty && !CALENDAR.containsMatchIn(Marked(said).text) && !Regex("\\bevento?\\b|予定|イベント|カレンダー").containsMatchIn(Marked(said).text)) return Out.Other
        m.take(Regex("(?:^|\\| ?)(?:called|named|llamad[oa]|que se llame)\\b"))
        var place = ""
        m.take(Regex("(?:\\b(?:at|in) (?!\\|)(?:the )?|\\ben (?!\\|)(?:el |la )?|場所は)([^|]{2,40})(?=\\||$)"))?.let { p -> place = m.original.let { _ -> placeOf(said, p.groupValues[1].trim()) } }
        return eventAt(clean(m.rest()), place, f, c)
    }
    /** The place as he said it: the plain form is lower case. */
    private fun placeOf(said: String, plain: String): String { val o = Marked(said); AlarmCore.numbers(o); val i = o.text.lastIndexOf(plain); return if (i < 0) plain else o.his(i until i + plain.length) }
    private fun eventAt(title: String, place: String, f: When.Found, c: Ctx): Out {
        if (title.isEmpty()) return Out.Ask(c.lang.eventWhat(), Pending.Event("", place, f))
        return when (val at = When.resolve(f, c.now, When.For.EVENT)) {
            is When.At.Ok -> Out.Do(Act.Event(title, at.at, at.end, place), at.guess)
            is When.At.AllDay -> Out.Do(Act.Event(title, at.day.atStartOfDay(), null, place, true))
            is When.At.Either -> either(at, Pending.Event(title, place, f), c) { Act.Event(title, it, f.length?.let { l -> it.plus(l) }, place) }
            is When.At.Past -> Out.Ask(c.lang.passed(clockOf(at.at)) + " " + c.lang.whenAsk(), Pending.Event(title, place, When.Found()))
            When.At.Many -> Out.Ask(c.lang.manyTimes(), Pending.Event(title, place, When.Found()))
            When.At.Missing -> Out.Ask(c.lang.whenAsk(), Pending.Event(title, place, f.copy(hour = null)))
        }
    }

    /** A title: his words, without what is left of the prepositions around the times that were cut. */
    fun clean(s: String): String {
        var t = s.trim(' ', ',', '.', ':', ';', '、', '。', '!', '?', '-', '¡', '¿', '"', '“', '”', '「', '」')
        val head = Regex("^(?:to|that|about|of|for|on|at|by|and|de que|que|de|para|sobre|a|y|el|please|por favor|に|の|は|を|が|で)(?=\\s|\\p{IsHan}|\\p{IsHiragana}|\\p{IsKatakana})\\s*", RegexOption.IGNORE_CASE)
        val tail = Regex("(?:\\s(?:on|at|by|for|to|in|the|and|el|la|las|a|de|en|para|por|y|please|por favor|が|は)|(?<=[\\p{IsHan}\\p{IsHiragana}\\p{IsKatakana}])\\s*(?:を|に|の|って|と|こと|は|が|で))$", RegexOption.IGNORE_CASE)
        repeat(3) { t = t.replace(head, "").replace(tail, "").trim(' ', ',', '.', '、', '。', '!', '?', ':') }
        t = t.replace(Regex("(?<=[\\p{IsHan}\\p{IsHiragana}\\p{IsKatakana}]) (?=[\\p{IsHan}\\p{IsHiragana}\\p{IsKatakana}])"), "")
        return t.replaceFirstChar { it.uppercase() }
    }

    // ---- alarm
    private fun alarm(said: String, c: Ctx): Out? = when (val h = AlarmCore.hear(said, c.now, null, c.lang)) {
        is AlarmCore.Heard.Ring -> Out.Do(Act.Alarm(h.at))
        is AlarmCore.Heard.Ask -> ask(h, c)
        is AlarmCore.Heard.No -> when (h.kind) {
            AlarmCore.Refused.REMOVE -> Out.Do(Act.Alarms)
            AlarmCore.Refused.REPEAT -> weekly(said, c)
            AlarmCore.Refused.FAR -> far(said, c, AlarmCore.WAKE.any { it.containsMatchIn(Marked(said).text) }) ?: Out.Tell(h.why)
            AlarmCore.Refused.PAST -> Out.Tell(h.why)
        }
        AlarmCore.Heard.Other -> null
    }
    private fun ask(h: AlarmCore.Heard.Ask, c: Ctx): Out {
        val of = h.choices.map { Choice(c.lang.moment(it, c.now), Act.Alarm(it)) }
        return Out.Ask(h.why, if (of.size == 2) Pending.Pick(of) else Pending.Alarm(h.pending), of)
    }
    /** More than a day away: the clock app cannot be asked for it, but Nexo can ring by itself. */
    private fun far(said: String, c: Ctx, wake: Boolean): Out? {
        val m = Marked(said); AlarmCore.numbers(m)
        AlarmCore.WAKE.forEach { m.take(it) }
        m.take(Regex("\\balarma?\\b|アラーム|目覚まし"))
        var f = When.read(m, true)
        if (f.hour == null && f.after == null) return if (f.day == null) null else Out.Ask(c.lang.whatTime(), Pending.Alarm(AlarmCore.Pending(wake)))
        if (wake && f.half == null && !f.fixed && f.hour in 4..11) f = f.copy(half = AlarmCore.Half.AM)
        return when (val at = When.resolve(f, c.now, When.For.ALARM)) {
            is When.At.Ok -> Out.Do(Act.Alarm(at.at))
            is When.At.Either -> either(at, Pending.Alarm(AlarmCore.Pending(wake)), c) { Act.Alarm(it) }
            else -> null
        }
    }
    private val EVERY = listOf(
        Regex("\\b(?:weekdays|every weekday|entre semana|de lunes a viernes)\\b|平日") to (1..5).toList(), Regex("\\b(?:weekends|every weekend|fines? de semana)\\b|週末") to listOf(6, 7),
        Regex("\\b(?:every ?day|daily|each day|every (?:morning|night|evening)|todos los dias|cada dia|diari[ao]|todas las (?:mananas|noches))\\b|毎日|毎朝|毎晩") to (1..7).toList(),
    )
    private fun weekly(said: String, c: Ctx): Out {
        val m = Marked(said); AlarmCore.numbers(m)
        val wake = AlarmCore.WAKE.any { it.containsMatchIn(m.text) } || has(m, Regex("morning|mananas|毎朝"))
        val night = has(m, Regex("every (?:night|evening)|todas las noches|毎晩"))
        var days = EVERY.firstOrNull { has(m, it.first) }?.also { m.take(it.first) }?.second
        if (days == null) days = AlarmCore.DAYS.mapNotNull { (re, d) -> (d as? AlarmCore.Weekday)?.takeIf { re.containsMatchIn(m.text) }?.day?.value }.ifEmpty { return Out.Other }
        m.take(Regex("\\b(?:every|each|cada|todos los|todas las)\\b|毎週?"))
        var f = When.read(m, true).copy(day = null)
        if (f.hour == null || f.many) return Out.Other
        if (f.half == null && f.hour in 1..11 && !f.fixed) f = f.copy(half = if (night) AlarmCore.Half.NIGHT else if (wake) AlarmCore.Half.AM else null)
        val t = When.resolve(f, c.now, When.For.ALARM)
        return when (t) {
            is When.At.Ok -> Out.Do(Act.Alarm(t.at, days))
            is When.At.Either -> either(t, Pending.Alarm(AlarmCore.Pending(wake)), c) { Act.Alarm(it, days) }.let { o -> if (o is Out.Ask) o.copy(choices = o.choices.map { x -> x.copy(label = clockOf((x.act as Act.Alarm).at)) }) else o }
            else -> Out.Other
        }
    }

    // ---- messages, mail, calls: filled in, never sent
    private fun via(s: String?): String? = when (s?.trim()) { "whatsapp", "wasap", "whats app", "wpp", "ワッツアップ" -> "whatsapp"; "line", "ライン" -> "line"; "sms", "text", "ショートメッセージ" -> "sms"; else -> null }
    private const val APP = "whatsapp|whats app|wasap|wpp|line|sms"
    private const val WHO = "((?:my |mi |the |a mi )?(?:(?!(?:saying|telling|that|say|diciendo(?:le)?|que|on|via|por|en|about|sobre)\\b)[\\p{L}'.+\\d]+ ?){1,4}?)"
    private val MESSAGE = listOf<Pair<Regex, (MatchResult) -> List<MatchGroup?>>>(
        Regex("${EN}send (?:an? )?(?:(text|$APP) )?(?:message )?to $WHO(?: (?:on|via|by|in) ($APP))?(?: (?:saying|that says|that|telling (?:him|her|them)(?: that)?)(?: that)? (.+))?$") to { g -> listOf(g.groups[2], g.groups[4], g.groups[1] ?: g.groups[3]) },
        Regex("${EN}send (?:an? )?($APP|text)(?: message)? to $WHO(?: (?:saying|that) (.+))?$") to { g -> listOf(g.groups[2], g.groups[3], g.groups[1]) },
        Regex("$EN(?:text|message|(whatsapp)) $WHO(?: (?:on|via|by) ($APP))? (?:saying|that|to say)(?: that)? (.+)$") to { g -> listOf(g.groups[2], g.groups[4], g.groups[1] ?: g.groups[3]) },
        Regex("$EN(?:text|message|(whatsapp)) (my \\p{L}+|\\p{L}+)(?: (?:on|via|by) ($APP))?(?: (.+))?$") to { g -> listOf(g.groups[2], g.groups[4], g.groups[1] ?: g.groups[3]) },
        Regex("${EN}tell $WHO (?:on|via|by) ($APP)(?: that)? (.+)$") to { g -> listOf(g.groups[1], g.groups[3], g.groups[2]) },
        Regex("$ES(?:manda|mandale|enviale|envia|escribe|escribile|escribele|mandame|manda le)(?: un| una)?(?: (mensaje de texto|mensaje|texto|$APP))?(?: por ($APP))? a $WHO(?: por ($APP))?(?: (?:diciendo(?:le)?|que diga|y dile|que)(?: que)? (.+))?$") to { g -> listOf(g.groups[3], g.groups[5], g.groups[2] ?: g.groups[4] ?: g.groups[1]) },
        Regex("${ES}dile a $WHO por ($APP)(?: que)? (.+)$") to { g -> listOf(g.groups[1], g.groups[3], g.groups[2]) },
        Regex("^(.{1,20}?)に(?:(LINE|ライン|WhatsApp|ワッツアップ|SMS|ショートメッセージ|メッセージ)(?:で|を)?)(.+?)(?:と|って)(?:送って|伝えて|言って|送信して|書いて)(?:ください|下さい|ね|おいて)*$".lowercase()) to { g -> listOf(g.groups[1], g.groups[3], g.groups[2]) },
        Regex("^(.{1,20}?)に(?:(line|ライン|whatsapp|ワッツアップ|sms|ショートメッセージ|メッセージ)(?:を)?)(?:送って|送信して|して|書いて)(?:ください|下さい|ね)*$") to { g -> listOf(g.groups[1], null, g.groups[2]) },
        Regex("^(.{1,20}?)に(.+?)(?:と|って)(line|ライン|whatsapp|ワッツアップ|sms|ショートメッセージ|メッセージ)(?:を|で)?(?:送って|して|送信して)(?:ください|下さい|ね)*$") to { g -> listOf(g.groups[1], g.groups[2], g.groups[3]) },
    )
    private fun message(said: String, c: Ctx): Out? {
        val m = Marked(said)
        for ((re, parts) in MESSAGE) {
            val r = re.find(m.text) ?: continue
            val (to, text, via) = parts(r)
            val who = person(m.his(to)); if (who.isEmpty() || PRONOUN.matches(Marked(who).text)) return Out.Other
            val what = m.his(text)
            return if (what.isEmpty()) Out.Ask(c.lang.sayWhat(who), Pending.Message(who, via(via?.value))) else Out.Do(Act.Message(who, what.replaceFirstChar { it.uppercase() }, via(via?.value)))
        }
        return null
    }
    private val PRONOUN = Regex("(?:him|her|them|it|me|us|everyone|everybody|el|ella|ellos|todos|彼|彼女|みんな|nexo|claude)")
    private fun person(s: String) = s.trim().trim(',', '.', ':').replace(Regex("^(?:a |my |mi |to |the )", RegexOption.IGNORE_CASE), "")

    private val MAIL = listOf(
        Regex("$EN(?:send (?:an? )?(?:e ?mail|mail)|e ?mail|write (?:an? )?(?:e ?mail|mail)) (?:to )?([\\p{L}\\p{N}@_.' ]{2,40}?)(?: (?:about|with (?:the )?subject) (.+?))? (?:saying|that says)(?: that)? (.+)$"),
        Regex("$ES(?:manda|mandale|envia|enviale|escribe|escribele)(?: un)? (?:correo|email|e ?mail|mail) a ([\\p{L}\\p{N}@_.' ]{2,40}?)(?: (?:sobre|con (?:el )?asunto) (.+?))? (?:diciendo|que diga)(?: que)? (.+)$"),
        Regex("^(.{1,20}?)に(?:(.{1,20}?)について)?メールで(.+?)(?:と|って)(?:送って|伝えて|書いて)(?:ください|下さい|ね)*$"),
    )
    private fun mail(said: String, c: Ctx): Out? {
        val m = Marked(said)
        val r = MAIL.firstNotNullOfOrNull { it.find(m.text) } ?: return null
        val to = person(m.his(r.groups[1])); if (PRONOUN.matches(Marked(to).text)) return Out.Other
        // Addresses are said whole ("ana@example.com"); the plain form has lost their dots.
        return Out.Do(Act.Mail(to, m.his(r.groups[2]).replaceFirstChar { it.uppercase() }, m.his(r.groups[3]).replaceFirstChar { it.uppercase() }))
    }

    private val CALL = listOf(
        Regex("$EN(?:call|phone|ring|dial|give a call to|make a (?:phone )?call to)(?: up)? (.+)$"),
        Regex("$ES(?:llama|llamale|llamar|marca|marcale|telefonea|haz una llamada)(?: al numero| al| a)? (.+)$"),
        Regex("^(.{1,30}?)(?:に|へ)(?:電話|でんわ)(?:を)?(?:して|かけて|掛けて|つないで)?(?:ください|下さい|ね|くれる|お願い(?:します)?)*$"),
    )
    private val NOT_WHO = Regex("^(?:me|it|us|this|that|a |an |him|her|them|the police|police|off|back|in |out)\\b|\\b(?:about|and|to|if|when|after|before|para|cuando|sobre|si|despues|antes)\\b|について")
    private fun call(said: String, c: Ctx): Out? {
        val m = Marked(said)
        val r = CALL.firstNotNullOfOrNull { it.find(m.text) } ?: return null
        val g = r.groups[1]!!
        if (NOT_WHO.containsMatchIn(g.value)) return Out.Other
        val digits = g.value.replace(Regex("[ \\-()]"), "")
        if (Regex("\\+?\\d{3,15}").matches(digits)) return Out.Do(Act.Call(digits))
        // "Call the office at 7" is something to do, not a call now.
        val when0 = Marked(m.his(g)); AlarmCore.numbers(when0)
        if (!When.read(when0).empty || g.value.split(' ').size > 5) return Out.Other
        val who = person(m.his(g).replace(Regex(" (?:please|por favor|now|ahora)$", RegexOption.IGNORE_CASE), "").replace(Regex("^(?:al|a la|a el) ", RegexOption.IGNORE_CASE), ""))
        return if (who.isEmpty()) Out.Other else Out.Do(Act.Call(who))
    }

    // ---- the phone itself
    private val TORCH = "(?:(?:the |my )?(?:flash ?light|torch))"
    private val ON = Regex("$EN(?:(?:turn|switch|put) on $TORCH|(?:turn|switch) $TORCH on|$TORCH on|$TORCH)$|$ES(?:(?:prende|enciende|prendeme|activa|prender|encender|pon) (?:la )?linterna|linterna)$|^(?:懐中電灯|ライト|フラッシュライト)(?:を)?(?:つけて|付けて|点けて|オン(?:にして)?)(?:ください|下さい|ね)*$")
    private val OFF = Regex("$EN(?:(?:turn|switch) off $TORCH|(?:turn|switch) $TORCH off|$TORCH off)$|$ES(?:apaga|desactiva|quita|apagar) (?:la )?linterna$|^(?:懐中電灯|ライト|フラッシュライト)(?:を)?(?:消して|けして|オフ(?:にして)?)(?:ください|下さい|ね)*$")
    private fun torch(said: String, c: Ctx): Out? { val s = Marked(said).text; return if (OFF.containsMatchIn(s)) Out.Do(Act.Torch(false)) else if (ON.containsMatchIn(s)) Out.Do(Act.Torch(true)) else null }

    private const val VOL = "(?:the |my )?(?:media |music )?volume"
    private const val VOLES = "(?:el |al )?volumen"
    private val VOLUME_SET = Regex("$EN(?:(?:set|turn|put|change|make) )?(?:up |down )?$VOL(?: up| down)?(?: to| at)? (\\d{1,3})(?: percent)?$|$ES(?:(?:pon|sube|baja|ajusta|cambia) )?$VOLES(?: (?:a|al|en))? (\\d{1,3})(?: percent| por ciento)?$|^(?:音量|ボリューム)(?:を)?(\\d{1,3}) ?(?:percent|パーセント)?(?:に(?:して|上げて|下げて)?)?(?:ください)?$")
    private val UP = Regex("$EN(?:(?:turn|crank) (?:it|$VOL) up|(?:turn|put) up $VOL|(?:raise|increase) $VOL|$VOL up|louder|make it louder|speak louder)$|$ES(?:(?:sube|subile|aumenta|subir|subi) $VOLES|(?:sube|subile)(?:lo)?|mas (?:fuerte|alto|volumen))$|^(?:音量|ボリューム|音)(?:を)?(?:もっと|少し)?(?:上げて|大きく(?:して)?|アップ)(?:ください|下さい)*$")
    private val DOWN = Regex("$EN(?:turn (?:it|$VOL) down|turn down $VOL|(?:lower|decrease|reduce) $VOL|$VOL down|quieter|make it quieter|softer)$|$ES(?:(?:baja|bajale|disminuye|bajar) $VOLES|(?:baja|bajale)(?:lo)?|mas (?:bajo|bajito|despacio|suave))$|^(?:音量|ボリューム|音)(?:を)?(?:もっと|少し)?(?:下げて|小さく(?:して)?|ダウン)(?:ください|下さい)*$")
    private val MAX = Regex("$EN(?:(?:turn|set|put) )?$VOL (?:to )?(?:the )?(?:max|maximum|full)$|$EN(?:max|full|maximum) volume$|$ES(?:(?:pon|sube) )?$VOLES (?:al|a) (?:maximo|tope)$|^(?:音量|ボリューム)(?:を)?最大(?:に(?:して)?)?$")
    private val MUTE = Regex("$EN(?:mute(?: (?:it|the (?:music|sound|volume|phone)|$VOL))?|volume off)$|$ES(?:silencia(?:lo| el (?:volumen|telefono|sonido))?|quita el (?:sonido|volumen))$|^(?:ミュート(?:して|にして)?|音(?:を)?消して|消音(?:して)?)$")
    private fun volume(said: String, c: Ctx): Out? {
        val m = Marked(said); AlarmCore.numbers(m); val s = m.text
        VOLUME_SET.find(s)?.let { r ->
            val v = r.groupValues.drop(1).first { it.isNotEmpty() }.toInt()
            // Up to 10 it is the scale people say out loud: "volume 5" is the middle.
            return if (v > 100) null else Out.Do(Act.Volume(if (v in 1..10 && !Regex("percent|パーセント|por ciento").containsMatchIn(s)) v * 10 else v))
        }
        return when { MAX.containsMatchIn(s) -> Out.Do(Act.Volume(100)); MUTE.containsMatchIn(s) -> Out.Do(Act.Volume(0)); UP.containsMatchIn(s) -> Out.Do(Act.Volume(step = 1)); DOWN.containsMatchIn(s) -> Out.Do(Act.Volume(step = -1)); else -> null }
    }

    private const val SONG = "(?:song|track|music|tune|audio|podcast|video)"
    private const val MUSICA = "(?:musica|cancion|tema|audio|podcast|video)"
    private val MEDIA = listOf(
        "pause" to Regex("$EN(?:pause|stop|hold)(?: (?:the|this|my))? $SONG$|$ES(?:pausa|para|deten|corta|apaga|quita|pon en pausa|pausar)(?: (?:la|el|esta|este))? $MUSICA$|^(?:音楽|曲|再生)(?:を)?(?:止めて|停止(?:して)?|一時停止(?:して)?|ストップ|消して)(?:ください|下さい)*$|^一時停止(?:して)?$"),
        "next" to Regex("$EN(?:next|skip(?: (?:this|the|to the next))?)(?: $SONG)$|$EN(?:play the next|go to the next|skip to the next)(?: $SONG| one)$|$EN(?:skip|skip it|next song)$|$ES(?:(?:pon |pasa a )?(?:la |el )?(?:siguiente|proxima|proximo) $MUSICA|(?:pasa|cambia|salta)(?: de| la| esta)? $MUSICA|siguiente)$|^(?:次の曲(?:に(?:して)?|を(?:かけて|再生(?:して)?))?|(?:曲を)?スキップ(?:して)?|曲を飛ばして)$"),
        "previous" to Regex("$EN(?:(?:play |go (?:back )?to )?(?:the )?(?:previous|last)|go back a) $SONG$|$ES(?:(?:pon |vuelve a )?(?:la |el )?(?:cancion|tema) anterior|(?:pon |vuelve a )?la anterior)$|^(?:前の曲(?:に(?:して|戻して)?|を(?:かけて|再生(?:して)?))?)$"),
        "play" to Regex("$EN(?:(?:play|resume|continue|unpause|start)(?: (?:the|my|some))? (?:music|song|audio|podcast)|keep playing|press play|play)$|$ES(?:(?:pon|ponme|pone|poneme|reproduce|reanuda|continua|sigue con|toca)(?: (?:la|algo de|mi|un poco de))? (?:musica|cancion|podcast|audio)|reproduce|reanuda)$|^(?:音楽|曲)(?:を)?(?:かけて|流して|再生(?:して)?|再開(?:して)?|つけて)(?:ください|下さい)*$|^再生(?:して)?$"),
    )
    private val PLAY = listOf(
        Regex("$EN(?:play|put on)(?: me)?(?: the (?:song|album|playlist|artist)| some| music by| songs by)? (.+?)(?: (?:on|in|from) (spotify|youtube music|youtube|amazon music|apple music))?$"),
        Regex("$ES(?:reproduce|toca|pon|ponme|pone|poneme)(?: la cancion| el (?:tema|album|disco)| la (?:playlist|lista)| musica de| canciones de| algo de)? (.+?) (?:en|de) (spotify|youtube music|youtube|amazon music|apple music)$"),
        Regex("$ES(?:reproduce|toca|(?:pon|ponme|pone|poneme)(?: (?:la cancion|el tema|el album|el disco|la playlist|musica de|canciones de|algo de)))(?: (?:la cancion|el tema|musica de|canciones de))? (.+)$()"),
        Regex("^(?:(spotify|スポティファイ|youtube|ユーチューブ)で)?(.+?)(?:の曲|の音楽)?を(?:再生(?:して)?|流して|聴かせて|聞かせて)(?:ください|下さい)*$"),
    )
    private fun play(said: String, c: Ctx): Out? {
        val m = Marked(said); val s = m.text
        MEDIA.firstOrNull { it.second.containsMatchIn(s) }?.let { return Out.Do(Act.Media(it.first)) }
        if (Regex("^(?:pause|pausa|pausar|一時停止)$").matches(bare(s))) return if (c.kaji && !c.music) Out.Local(Own.KAJI_PAUSE) else Out.Do(Act.Media("pause"))
        for ((i, re) in PLAY.withIndex()) {
            val r = re.find(s) ?: continue
            val (q, app) = if (i == 3) r.groups[2] to r.groups[1] else r.groups[1] to r.groups[2]
            val what = m.his(q); if (what.isEmpty() || Regex("^(?:a |an )?(?:game|games|with|chess|juego|voice|the voice|my last)\\b|ゲーム").containsMatchIn(q!!.value)) return Out.Other
            return Out.Do(Act.Play(what, app?.value?.ifEmpty { null }?.let { when (it) { "スポティファイ" -> "spotify"; "ユーチューブ" -> "youtube"; else -> it } }))
        }
        return null
    }

    // ---- places, the web, apps, Nexo's pages
    private val NAV = listOf(
        Regex("$EN(?:navigate|directions|get directions|give me directions|show me directions|take me|drive me|guide me|route|show me the way|show me the route|the way) (?:back )?to (?:the )?(.+)$"), Regex("$EN(?:navigate|take me|directions) (home)$"),
        Regex("$EN(?:how do i get|how can i get|how to get|how do i go) to (?:the )?(.+)$"),
        Regex("$ES(?:llevame|guiame|navega|navegar|indicaciones(?: para (?:llegar|ir))?|dame indicaciones(?: para (?:llegar|ir))?|como (?:llego|llegar|voy|ir|puedo llegar|se llega)|ruta|la ruta|muestrame (?:el camino|como llegar)|direcciones) (?:hasta|hacia|para|al|a)(?: la| el| los| las)? (.+)$"),
        Regex("^(.+?)(?:まで|へ|に)?(?:の)?(?:道案内|ナビ|道順|行き方|ルート|経路)(?:を)?(?:して|お願い(?:します)?|教えて|開始(?:して)?|検索して|出して)?(?:ください|下さい)*$"), Regex("^(.+?)(?:まで|へ)(?:案内|連れて(?:い)?って|連れて行って)(?:して)?(?:ください|下さい)*$"),
    )
    private fun nav(said: String, c: Ctx): Out? {
        val m = Marked(said)
        val r = NAV.firstNotNullOfOrNull { it.find(m.text) } ?: return null
        val to = m.his(r.groups[1]).trim('の', 'へ', 'ま', 'で', ' ').replace(Regex(" (?:please|por favor)$", RegexOption.IGNORE_CASE), "")
        if (to.isEmpty() || Regex("^(?:sleep|know|work on|do|make|be|level|dormir|hacer|saber)\\b|\\b(?:by|before|when|if|antes|cuando)\\b").containsMatchIn(Marked(to).text)) return Out.Other
        return Out.Do(Act.Nav(to))
    }

    private val SEARCH = listOf(
        Regex("$EN(?:google|search google for|search on google for|search (?:the )?(?:web|internet|online|net) for|search online for|search for|do a search for|web search(?: for)?) (.+?)(?: (?:on|in) (?:google|the (?:web|internet))| online)?$"),
        Regex("${EN}search (.+?) (?:on (?:google|the (?:web|internet))|online)$"), Regex("$EN(?:look up|find) (.+?) on (?:google|the (?:web|internet))$"),
        Regex("$ES(?:busca|buscame|buscar)(?: en (?:google|internet|la web|la red))? (.+?)(?: en (?:google|internet|la web|la red))?$"), Regex("$ES(?:googlea|googleame) (.+)$"),
        Regex("^(?:google|グーグル|ネット|ウェブ|インターネット)で(.+?)を?(?:調べて|探して|検索(?:して)?)(?:ください|下さい)*$"), Regex("^(.+?)を?(?:と|って)?(?:ググって|検索(?:して)?|グーグルで調べて|ネットで調べて|(?:google|グーグル)で検索して)(?:ください|下さい)*$"),
    )
    private val VIDEO = Regex("(?:\\b(?:on|in|en) youtube\\b|\\byoutube (?:for )?|(?:youtube|ユーチューブ)で)")
    private val MINE = Regex("\\b(?:my|mi|mis) (?:cards?|notes?|mail|emails?|inbox|calendar|drafts?|board|list|shelf|tarjetas?|notas?|correos?|calendario|borradores?|lista|tablero)\\b|\\bnexo\\b|カード|ノート|メールを?検索|予定を")
    private fun search(said: String, c: Ctx): Out? {
        val m = Marked(said)
        val video = VIDEO.containsMatchIn(m.text) && Regex("\\b(?:search|find|look|busca|buscame|buscar)\\b|検索|探して").containsMatchIn(m.text)
        if (MINE.containsMatchIn(m.text)) return null
        if (video) {
            m.take(Regex("$EN(?:search|find|look up|look)(?: for)?|$ES(?:busca|buscame|buscar)|(?:を)?(?:検索|探)して(?:ください)?$")); m.take(VIDEO)
            m.take(Regex("^[ |]*(?:for|para)\\b"))
            return clean(m.rest()).ifEmpty { null }?.let { Out.Do(Act.Search(it, true)) }
        }
        val r = SEARCH.firstNotNullOfOrNull { it.find(m.text) } ?: return null
        return m.his(r.groups[1]).ifEmpty { null }?.let { Out.Do(Act.Search(it)) }
    }

    /** Nexo's own pages by the names he uses. */
    private val PAGES = listOf(
        "" to "nexo|today|today's page|hoy|今日|ネクソ", "#/upcoming" to "upcoming|proximos?|今後の予定", "#/chat" to "(?:live |nexo )?chat|チャット", "?add=voice" to "(?:a )?voice note|nota de voz|音声メモ|ボイスメモ",
        "#/drafts" to "drafts?|borradores|下書き", "#/shelf" to "shelf|estante|棚|シェルフ", "#/kaji/lists" to "(?:shopping|grocery|kaji) lists?|lista (?:de (?:la )?compras?|del super)|買い物リスト", "#/kaji/food" to "food|kaji food|comida",
        "#/kaji" to "kaji|chores?|tareas de (?:la )?casa|家事|カジ", "#/homework" to "fude|homework|assignments?|deberes|tareas de la universidad|フデ|宿題|レポート", "#/practice" to "kanjiba|kanji practice|practice|漢字(?:練習)?",
        "#/plans" to "plans?|planes|プラン", "#/web" to "web tab|pestana web|ウェブタブ", "#/search" to "nexo search", "#/news" to "news|noticias de nexo",
    ).map { (p, w) -> p to Regex("(?:my |the |mi |mis |el |la |los |las )?(?:$w)(?: page| tab| in nexo| en nexo|ページ)?") }
    private val OPEN = listOf(
        Regex("$EN(?:open|launch|go to|show me|show|bring up|pull up)(?: up)? (.+)$"), Regex("${EN}start (?:the )?(.+? app)$"),
        Regex("$ES(?:abre|abri|abrir|abreme|abrime|lanza|ve a|muestrame|mostrame) (.+)$"),
        Regex("^(.+?)(?:の)?(?:アプリ)?(?:を)?(?:開いて|ひらいて|開く|起動(?:して)?|立ち上げて|見せて)(?:ください|下さい|ね|くれる)*$"),
    )
    private fun target(said: String): Pair<Marked, MatchGroup>? { val m = Marked(said); return OPEN.firstNotNullOfOrNull { it.find(m.text) }?.let { m to it.groups[1]!! } }
    private fun page(said: String, c: Ctx): Out? {
        val (_, g) = target(said) ?: return if (Regex("$EN(?:new|add a|create a|make a) card$|$ES(?:nueva|crea una|agrega una) tarjeta$|^(?:新しい)?カードを?(?:追加|作って)(?:して)?$").containsMatchIn(Marked(said).text)) Out.Do(Act.Page("?add=1")) else null
        return PAGES.firstOrNull { it.second.matches(g.value) }?.let { Out.Do(Act.Page(it.first)) }
    }
    private fun open(said: String, c: Ctx): Out? {
        val (m, g) = target(said) ?: return null
        val sure = Regex("$EN(?:open|launch|start)\\b|$ES(?:abre|abri|abrir|abreme|abrime|lanza)\\b|開いて|ひらいて|起動|立ち上げ").containsMatchIn(m.text)
        if (!sure || g.value.split(' ').size > 4 || Regex("\\b(?:and|y|para|for|to|with|con|about|sobre|link|enlace|card|tarjeta|door|window|puerta|ventana)\\b|カード").containsMatchIn(g.value)) return Out.Other
        val app = m.his(g).replace(Regex("^(?:the|my|la|el|mi|app|aplicaci[oó]n(?: de)?|la app de) ", RegexOption.IGNORE_CASE), "").replace(Regex(" (?:app|please|por favor|aplicaci[oó]n)$", RegexOption.IGNORE_CASE), "").replace(Regex("^(?:app|aplicaci[oó]n)(?: de)? ", RegexOption.IGNORE_CASE), "")
        return if (app.isBlank()) Out.Other else Out.Do(Act.Open(app))
    }

    // ---- which installed app he means
    private val ALIKE = listOf(
        setOf("camera", "camara", "カメラ"), setOf("settings", "ajustes", "configuracion", "設定"), setOf("calendar", "google calendar", "calendario", "カレンダー"), setOf("clock", "reloj", "時計"),
        setOf("calculator", "calculadora", "電卓", "計算機"), setOf("photos", "google photos", "fotos", "フォト", "写真"), setOf("gallery", "galeria", "ギャラリー", "アルバム"), setOf("maps", "google maps", "mapas", "マップ", "地図", "グーグルマップ"),
        setOf("line", "ライン"), setOf("youtube", "ユーチューブ"), setOf("whatsapp", "wasap", "whats app", "ワッツアップ"), setOf("chrome", "クローム"), setOf("gmail", "ジーメール"), setOf("phone", "telefono", "電話"),
        setOf("contacts", "contactos", "連絡先"), setOf("messages", "mensajes", "メッセージ"), setOf("files", "my files", "archivos", "mis archivos", "ファイル", "マイファイル"), setOf("spotify", "スポティファイ"), setOf("instagram", "インスタ", "インスタグラム", "insta"),
        setOf("play store", "google play store", "playストア", "プレイストア"), setOf("paypay", "ペイペイ"), setOf("translate", "google translate", "traductor", "翻訳", "google翻訳"), setOf("netflix", "ネットフリックス"), setOf("suica", "モバイルsuica", "スイカ"),
    )
    private fun key(s: String) = Marked(s).text.replace(Regex("[^\\p{L}\\p{N} ]"), "").trim()
    /** The place in the list, or null. Only a clear match counts. */
    fun bestApp(name: String, labels: List<String>): Int? {
        val want = key(name); if (want.isEmpty()) return null
        val all = labels.map(::key)
        val same = ALIKE.firstOrNull { want in it }.orEmpty()
        all.indexOf(want).takeIf { it >= 0 }?.let { return it }
        same.firstNotNullOfOrNull { s -> all.indexOf(s).takeIf { it >= 0 } }?.let { return it }
        val near = all.withIndex().filter { (_, l) -> l.replace(" ", "") == want.replace(" ", "") || (want.length >= 3 && (l.startsWith("$want ") || l.endsWith(" $want") || (l.length >= 4 && want.startsWith("$l ")))) }
        return near.minByOrNull { it.value.length }?.index
    }
}
