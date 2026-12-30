package nexo

import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

enum class Lang(val tag: String, val locale: Locale) {
    EN("en-US", Locale.ENGLISH), ES("es-ES", Locale.forLanguageTag("es")), JA("ja-JP", Locale.JAPANESE);
    companion object { fun of(tag: String?): Lang? = tag?.let { t -> entries.firstOrNull { t.lowercase().startsWith(it.tag.take(2)) } } }
}

fun Lang.t(en: String, es: String, ja: String) = when (this) { Lang.EN -> en; Lang.ES -> es; Lang.JA -> ja }

private val KANA = Regex("[\\u3041-\\u30ff\\u4e00-\\u9fff]")
private val SPANISH = Regex("[ñ¿¡áéíóú]|\\b(?:el|la|los|las|un|una|en|de|del|que|por|para|con|mi|me|a las|y|qué|como|cuándo|pon|ponme|manda|dile|abre|busca|llama|sube|baja|hoy|mañana|gracias|hora|minutos|son|es|cuanto|donde|sí)\\b", RegexOption.IGNORE_CASE)
private val ENGLISH = Regex("\\b(?:the|a|an|to|in|of|my|me|at|for|is|are|what|when|how|and|set|call|open|please|on|with|remind|it|i|play|turn|do|yes)\\b", RegexOption.IGNORE_CASE)

/** The language of these words. The one chosen on the sheet when they do not tell. */
fun tongue(text: String, chosen: Lang): Lang {
    if (KANA.containsMatchIn(text)) return Lang.JA
    val es = SPANISH.findAll(text).count(); val en = ENGLISH.findAll(text).count()
    return if (es > en) Lang.ES else if (en > es) Lang.EN else if (chosen == Lang.JA && text.isNotBlank()) Lang.EN else chosen
}

// ---- dates and times, as shown. `spoken` turns them into what a voice reads well.
private val CLOCK = DateTimeFormatter.ofPattern("HH:mm", Locale.ENGLISH)
fun clockOf(at: LocalDateTime): String = at.format(CLOCK)
fun Lang.day(d: LocalDate, now: LocalDateTime): String = when (d) {
    now.toLocalDate() -> t("today", "hoy", "今日")
    now.toLocalDate().plusDays(1) -> t("tomorrow", "mañana", "明日")
    else -> when (this) {
        Lang.EN -> d.format(DateTimeFormatter.ofPattern("EEEE d MMMM", locale))
        Lang.ES -> d.format(DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", locale))
        Lang.JA -> d.format(DateTimeFormatter.ofPattern("M月d日EEEE", locale))
    }
}
fun Lang.moment(at: LocalDateTime, now: LocalDateTime): String = t("${day(at.toLocalDate(), now)} at ${clockOf(at)}", "${day(at.toLocalDate(), now)} a las ${clockOf(at)}", "${day(at.toLocalDate(), now)}の${clockOf(at)}")
fun Lang.left(at: LocalDateTime, now: LocalDateTime): String {
    val m = (Duration.between(now, at).seconds + 59) / 60
    val h = m / 60; val r = m % 60
    if (h >= 48) return ""
    return when (this) {
        Lang.JA -> (if (h > 0) "${h}時間" else "") + (if (r > 0 || h == 0L) "${r}分" else "") + "後"
        Lang.ES -> "en " + listOfNotNull("$h h".takeIf { h > 0 }, "$r min".takeIf { r > 0 || h == 0L }).joinToString(" ")
        Lang.EN -> "in " + listOfNotNull("$h h".takeIf { h > 0 }, "$r min".takeIf { r > 0 || h == 0L }).joinToString(" ")
    }
}
fun Lang.length(s: Long): String {
    fun one(n: Long, en: String, es: String, ja: String) = when { n == 0L -> null; this == Lang.JA -> "$n$ja"; else -> "$n ${t(en, es, "")}${if (n == 1L) "" else "s"}" }
    val all = listOfNotNull(one(s / 3600, "hour", "hora", "時間"), one(s % 3600 / 60, "minute", "minuto", "分"), one(s % 60, "second", "segundo", "秒"))
    return all.joinToString(if (this == Lang.JA) "" else " ")
}

/** What the voice is given: times it reads properly, no signs, no links. */
fun Lang.spoken(text: String): String {
    var s = text.replace(Regex("\\[([^\\]]+)]\\([^)]*\\)"), "$1")
        .replace(Regex("https?://\\S+"), t("a link", "un enlace", "リンク")).replace(Regex("[*_#`>|]+"), " ").replace(Regex("[“”\"]"), "")
    s = Regex("(?<![\\d:])(\\d{1,2}):(\\d\\d)(?![\\d:])").replace(s) { m ->
        val h = m.groupValues[1].toInt(); val min = m.groupValues[2].toInt()
        if (h > 24 || min > 59) m.value else when (this) {
            Lang.EN -> "${if (h % 12 == 0) 12 else h % 12}${if (min == 0) "" else ":%02d".format(min)} ${if (h % 24 < 12) "AM" else "PM"}"
            Lang.ES -> "$h" + if (min == 0) "" else ":%02d".format(min)
            Lang.JA -> "${h}時" + if (min == 0) "" else "${min}分"
        }
    }
    if (this != Lang.JA) s = s.replace(Regex("(\\d+) h\\b"), t("$1 hours", "$1 horas", "")).replace(Regex("(\\d+) min\\b"), t("$1 minutes", "$1 minutos", ""))
        .replace(Regex("(?<!\\d)1 (hour|minute)s\\b"), "1 $1").replace(Regex("(?<!\\d)1 (hora|minuto)s\\b"), "1 $1")
    return s.replace(Regex("[ \\t]+"), " ").trim()
}

// ---- questions
fun Lang.whichTime() = t("I am not sure of the time. Which one?", "No estoy seguro de la hora. ¿Cuál es?", "時間がはっきり聞こえませんでした。どちらですか？")
fun Lang.manyTimes() = t("Which time? Say one, like 7:30.", "¿Qué hora? Di una sola, como 7:30.", "何時ですか？一つだけ言ってください。")
fun Lang.whatTime() = t("What time?", "¿A qué hora?", "何時ですか？")
fun Lang.notATime() = t("That is not a time. What time?", "Esa hora no existe. ¿A qué hora?", "その時間はありません。何時ですか？")
fun Lang.morningOrEvening() = t("Morning or evening?", "¿De la mañana o de la noche?", "朝ですか、夜ですか？")
fun Lang.halfOf(time: String) = t("$time in the morning or in the evening?", "¿Las $time de la mañana o de la noche?", "${time}は午前ですか、午後ですか？")
fun Lang.passed(time: String) = t("$time has already passed today. Nothing was set.", "Las $time de hoy ya pasaron. No puse nada.", "今日の${time}はもう過ぎています。何も設定していません。")
fun Lang.howLong() = t("For how long?", "¿De cuánto tiempo?", "何分にしますか？")
fun Lang.whenAsk() = t("When?", "¿Cuándo?", "いつですか？")
fun Lang.remindWhat() = t("What should I remind you of?", "¿Qué te recuerdo?", "何をリマインドしますか？")
fun Lang.eventWhat() = t("What is it called?", "¿Cómo se llama?", "予定の名前は何ですか？")
fun Lang.sayWhat(to: String) = t("What should it say to $to?", "¿Qué le escribo a $to?", "${to}に何と送りますか？")
fun Lang.whichOne() = t("Which one?", "¿Cuál?", "どちらですか？")
fun Lang.tooLong() = t("The clock takes timers up to 24 hours. Ask for a reminder instead.", "El reloj acepta temporizadores de hasta 24 horas. Pídeme un recordatorio.", "タイマーは24時間までです。リマインダーなら設定できます。")
fun Lang.doneNothing() = t("Nothing was set.", "No puse nada.", "何も設定していません。")

/** One short line per action, for the screen and for the PC, so follow-ups know what was done. */
fun Lang.did(a: Act, now: LocalDateTime): String = when (a) {
    is Act.Alarm -> if (a.days.isNotEmpty()) t("Alarm for ${days(a.days)} at ${clockOf(a.at)}.", "Alarma ${days(a.days)} a las ${clockOf(a.at)}.", "${days(a.days)}の${clockOf(a.at)}にアラームを設定しました。")
        else t("Alarm set for ${moment(a.at, now)}${left(a.at, now).ifEmpty { null }?.let { ", $it" } ?: ""}.", "Alarma puesta para ${moment(a.at, now)}${left(a.at, now).ifEmpty { null }?.let { ", $it" } ?: ""}.", "${moment(a.at, now)}にアラームを設定しました。")
    is Act.Timer -> t("Timer set for ${length(a.seconds)}.", "Temporizador de ${length(a.seconds)}.", "${length(a.seconds)}のタイマーを始めました。")
    is Act.Remind -> t("I will remind you ${moment(a.at, now)}: ${a.text}.", "Te lo recuerdo ${moment(a.at, now)}: ${a.text}.", "${moment(a.at, now)}にお知らせします：${a.text}")
    is Act.Event -> t("Here is “${a.title}”, ${if (a.allDay) day(a.start.toLocalDate(), now) else moment(a.start, now)}. Press Save.", "Aquí está “${a.title}”, ${if (a.allDay) day(a.start.toLocalDate(), now) else moment(a.start, now)}. Pulsa Guardar.", "「${a.title}」${if (a.allDay) day(a.start.toLocalDate(), now) else moment(a.start, now)}。保存を押してください。")
    is Act.Open -> t("Opening ${a.app}.", "Abro ${a.app}.", "${a.app}を開きます。")
    is Act.Nav -> t("Directions to ${a.to}.", "Cómo llegar a ${a.to}.", "${a.to}への行き方です。")
    is Act.Search -> t("Searching for ${a.q}.", "Busco ${a.q}.", "${a.q}を検索します。")
    is Act.Call -> t("Press the green button to call ${a.to}.", "Pulsa el botón verde para llamar a ${a.to}.", "${a.to}に電話するには緑のボタンを押してください。")
    is Act.Message -> t("The message to ${a.to} is ready. You press send.", "El mensaje para ${a.to} está listo. Tú lo envías.", "${a.to}へのメッセージを用意しました。送信は自分で押してください。")
    is Act.Mail -> t("The mail is ready. You press send.", "El correo está listo. Tú lo envías.", "メールを用意しました。送信は自分で押してください。")
    is Act.Torch -> if (a.on) t("Torch on.", "Linterna encendida.", "ライトをつけました。") else t("Torch off.", "Linterna apagada.", "ライトを消しました。")
    is Act.Volume -> t("Volume changed.", "Volumen cambiado.", "音量を変えました。")
    is Act.Media -> when (a.op) { "pause" -> t("Paused.", "En pausa.", "止めました。"); "play" -> t("Playing.", "Reproduciendo.", "再生します。"); "next" -> t("Next one.", "Siguiente.", "次の曲です。"); else -> t("Previous one.", "Anterior.", "前の曲です。") }
    is Act.Play -> t("Playing ${a.q}.", "Pongo ${a.q}.", "${a.q}を再生します。")
    is Act.Page -> t("Opening it in Nexo.", "Lo abro en Nexo.", "Nexoで開きます。")
    Act.Alarms -> t("I cannot remove an alarm myself. These are your alarms.", "No puedo quitar una alarma yo mismo. Estas son tus alarmas.", "アラームは私からは消せません。アラームの一覧です。")
    Act.Timers -> t("These are your timers.", "Estos son tus temporizadores.", "タイマーの一覧です。")
}

fun Lang.days(d: List<Int>): String = when (d.toSet()) {
    (1..7).toSet() -> t("every day", "todos los días", "毎日")
    (1..5).toSet() -> t("weekdays", "de lunes a viernes", "平日")
    setOf(6, 7) -> t("weekends", "los fines de semana", "週末")
    else -> d.sorted().joinToString(t(", ", ", ", "・")) { java.time.DayOfWeek.of(it).getDisplayName(if (this == Lang.JA) java.time.format.TextStyle.SHORT else java.time.format.TextStyle.FULL, locale) }
        .let { t("every $it", "cada $it", "毎週$it") }
}
/** The label on a button that offers this action. */
fun Lang.label(a: Act, now: LocalDateTime): String = when (a) {
    is Act.Alarm -> moment(a.at, now); is Act.Remind -> moment(a.at, now); is Act.Event -> moment(a.start, now)
    is Act.Timer -> length(a.seconds); is Act.Volume -> "${a.set ?: ""}%"
    is Act.Open -> t("Open ${a.app}", "Abrir ${a.app}", "${a.app}を開く"); is Act.Nav -> t("Directions to ${a.to}", "Ir a ${a.to}", "${a.to}への行き方")
    is Act.Search -> t("Search: ${a.q}", "Buscar: ${a.q}", "検索：${a.q}"); is Act.Call -> t("Call ${a.to}", "Llamar a ${a.to}", "${a.to}に電話")
    is Act.Message -> when (a.via) { "sms" -> "SMS"; "whatsapp" -> "WhatsApp"; "line" -> "LINE"; else -> t("Message to ${a.to}", "Mensaje a ${a.to}", "${a.to}にメッセージ") }
    is Act.Mail -> t("Mail to ${a.to}", "Correo a ${a.to}", "${a.to}にメール"); is Act.Page -> t("Open in Nexo", "Abrir en Nexo", "Nexoで開く")
    else -> did(a, now).trimEnd('.', '。')
}
