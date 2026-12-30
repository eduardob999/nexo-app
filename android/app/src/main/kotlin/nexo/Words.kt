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

// ---- the sheet itself
fun Lang.greeting() = t("What do you need?", "¿Qué necesitas?", "ご用件は？")
fun Lang.examples() = t("“Wake me up at 7”, “remind me at 5 to call the bank”, “what’s next?”, or anything you want to ask.", "“Despiértame a las 7”, “recuérdame a las 5 llamar al banco”, “¿qué sigue?”, o lo que quieras preguntar.", "「7時に起こして」「5時に銀行に電話するってリマインドして」「次は？」など、何でもどうぞ。")
fun Lang.listening() = t("Listening", "Escuchando", "聞いています")
fun Lang.thinking() = t("Asking Nexo", "Preguntando a Nexo", "Nexoに聞いています")
fun Lang.speaking() = t("Tap to interrupt", "Toca para interrumpir", "タップで中断")
fun Lang.tapToSpeak() = t("Tap to speak", "Toca para hablar", "タップして話す")
fun Lang.heardNothing() = t("I heard nothing. Tap to speak.", "No oí nada. Toca para hablar.", "何も聞こえませんでした。タップして話してください。")
fun Lang.stopHere() = t("Tap to stop", "Toca para detener", "タップで停止")
fun Lang.typeHere() = t("Type to Nexo", "Escribe a Nexo", "Nexoに入力")
fun Lang.keyboard() = t("Type instead", "Escribir", "入力する")
fun Lang.send() = t("Send", "Enviar", "送信")
fun Lang.close() = t("Close", "Cerrar", "閉じる")
fun Lang.name() = t("English", "Español", "日本語")
fun Lang.code() = t("EN", "ES", "日本語")
fun Lang.changeLanguage() = t("Language: English. Tap to change.", "Idioma: español. Toca para cambiar.", "言語：日本語。タップで変更。")
fun Lang.voiceOn() = t("Answers are spoken. Tap to turn the voice off.", "Las respuestas se leen en voz alta. Toca para quitar la voz.", "回答を読み上げます。タップで音声オフ。")
fun Lang.voiceOff() = t("Answers are only shown. Tap to hear them.", "Las respuestas solo se muestran. Toca para oírlas.", "回答は表示だけです。タップで読み上げ。")
fun Lang.silentPhone() = t("The phone is on silent, so answers are only shown. Tap the speaker to hear them.", "El teléfono está en silencio, así que las respuestas solo se muestran. Toca el altavoz para oírlas.", "マナーモードなので表示だけです。スピーカーをタップすると読み上げます。")
fun Lang.noVoice() = t("This phone has no English voice yet. Android’s text-to-speech settings can add it.", "Este teléfono aún no tiene voz en español. Se añade en los ajustes de texto a voz de Android.", "この端末には日本語の音声がまだありません。Androidの音声読み上げ設定で追加できます。")
fun Lang.needMic() = t("Allow the microphone to speak to Nexo, or type.", "Permite el micrófono para hablar con Nexo, o escribe.", "話すにはマイクを許可してください。入力もできます。")
fun Lang.allow() = t("Allow", "Permitir", "許可する")
fun Lang.noSpeech() = t("This phone has no speech recognition. You can type.", "Este teléfono no reconoce la voz. Puedes escribir.", "この端末は音声認識に対応していません。入力してください。")
fun Lang.noLanguage() = t("English is not on this phone’s speech service yet. You can type.", "El español aún no está en el reconocimiento de voz del teléfono. Puedes escribir.", "この端末の音声認識に日本語がまだありません。入力してください。")
fun Lang.noNet() = t("Speech needs a connection right now. You can type.", "La voz necesita conexión en este momento. Puedes escribir.", "音声認識には今、接続が必要です。入力してください。")
fun Lang.noHearing() = t("Listening did not work. Tap to try again, or type.", "No pude escuchar. Toca para probar otra vez, o escribe.", "うまく聞き取れませんでした。もう一度タップするか、入力してください。")
fun Lang.unlock() = t("Unlock the phone for that.", "Desbloquea el teléfono para eso.", "それにはロックを解除してください。")
fun Lang.still() = t("Alarms, timers, reminders, the torch, volume and music still work.", "Las alarmas, temporizadores, recordatorios, la linterna, el volumen y la música siguen funcionando.", "アラーム、タイマー、リマインダー、ライト、音量、音楽は使えます。")
fun Lang.nobody(why: Line.Why): String = when (why) {
    Line.Why.SIGNED_OUT -> t("Sign in under Phone settings so that Nexo can answer.", "Inicia sesión en Phone settings para que Nexo pueda responder.", "Nexoが答えるには、Phone settingsでサインインしてください。")
    Line.Why.OFFLINE -> t("No connection, so I cannot ask Nexo.", "Sin conexión, no puedo preguntar a Nexo.", "接続がないため、Nexoに聞けません。")
    Line.Why.SILENT -> t("Nexo on the PC does not answer.", "Nexo no responde en la PC.", "PCのNexoが応答しません。")
    Line.Why.STUCK -> t("Nexo stopped answering.", "Nexo dejó de responder.", "Nexoの応答が止まりました。")
}
fun Lang.keepIt() = t("Keep it as a card?", "¿Lo guardo como tarjeta?", "カードとして残しますか？")
fun Lang.keep() = t("Keep as a card", "Guardar como tarjeta", "カードにする")
fun Lang.again() = t("Try again", "Probar otra vez", "もう一度")
fun Lang.settings() = t("Phone settings", "Phone settings", "Phone settings")
fun Lang.openCard() = t("Open the card", "Abrir la tarjeta", "カードを開く")
fun Lang.alarms() = t("See alarms", "Ver alarmas", "アラームを見る")
fun Lang.unsure() = t("The clock app has not confirmed it. Have a look.", "El reloj no lo ha confirmado. Échale un vistazo.", "時計アプリの確認が取れません。確かめてください。")
fun Lang.oldOne(time: String) = t("The one for $time is still in the clock app.", "La de las $time sigue en el reloj.", "${time}の分は時計アプリに残っています。")
fun Lang.refused(p: Boolean) = if (p) t("Without contacts, show me who it is once and I will remember.", "Sin los contactos, muéstrame quién es una vez y lo recordaré.", "連絡先が使えないので、一度だけ相手を選んでください。覚えておきます。") else t("Without notifications a reminder cannot show. Nothing was set.", "Sin notificaciones no puedo avisarte. No puse nada.", "通知がオフなのでお知らせできません。設定していません。")
fun Lang.pickWho(name: String) = t("I found no $name. Pick who it is, and I will remember.", "No encontré a $name. Elige quién es y lo recordaré.", "${name}が見つかりません。選んでください。覚えておきます。")
fun Lang.nothingNext() = t("Nothing with a time today or tomorrow.", "Nada con hora para hoy ni mañana.", "今日と明日、時間の決まった予定はありません。")
fun Lang.nextIs(rows: List<NextRow>) = rows.take(3).joinToString(if (this == Lang.JA) "。" else ". ", postfix = if (this == Lang.JA) "。" else ".") { r -> listOf(r.time, r.title).filter { it.isNotEmpty() }.joinToString(" ") + if (r.sub.isEmpty()) "" else ", ${r.sub.trimEnd('.')}" }
fun Lang.fromPhone() = t("This is what the phone has.", "Esto es lo que tiene el teléfono.", "端末にある情報です。")
fun Lang.time(now: LocalDateTime) = t("It is ${clockOf(now)}.", "Son las ${clockOf(now)}.", "${clockOf(now)}です。")
fun Lang.date(now: LocalDateTime) = t("It is ", "Es ", "") + when (this) { Lang.EN -> now.format(DateTimeFormatter.ofPattern("EEEE d MMMM", locale)); Lang.ES -> now.format(DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", locale)); Lang.JA -> now.format(DateTimeFormatter.ofPattern("M月d日EEEE", locale)) } + t(".", ".", "です。")
fun Lang.battery(p: Int) = t("The battery is at $p percent.", "La batería está al $p por ciento.", "バッテリーは${p}パーセントです。")
fun Lang.nextAlarm(at: LocalDateTime?, now: LocalDateTime) = if (at == null) t("No alarm is set.", "No hay ninguna alarma puesta.", "アラームは設定されていません。") else t("The next alarm is ${moment(at, now)}.", "La próxima alarma es ${moment(at, now)}.", "次のアラームは${moment(at, now)}です。")
fun Lang.noReminders() = t("No reminders from here. The ones on your cards are in Nexo.", "No hay recordatorios puestos aquí. Los de tus tarjetas están en Nexo.", "ここで設定したリマインダーはありません。カードの予定はNexoにあります。")
fun Lang.removeIt(text: String) = t("Remove: $text", "Quitar: $text", "削除：$text")
fun Lang.removed(text: String) = t("Removed: $text.", "Quitado: $text.", "削除しました：$text")
fun Lang.nothingToUndo() = t("There is nothing here to undo.", "No hay nada que deshacer.", "取り消すものはありません。")
fun Lang.kaji(o: Own, name: String) = when (o) {
    Own.KAJI_START -> t("Timer started: $name.", "Temporizador en marcha: $name.", "タイマーを始めました：$name"); Own.KAJI_PAUSE -> t("Timer paused: $name.", "Temporizador en pausa: $name.", "タイマーを止めました：$name")
    Own.KAJI_RESUME -> t("Timer going again: $name.", "Temporizador en marcha otra vez: $name.", "タイマーを再開しました：$name"); else -> t("Done: $name.", "Hecho: $name.", "完了：$name")
}
fun Lang.kajiNone(o: Own) = if (o == Own.KAJI_START) t("No chores are planned for the rest of today.", "No quedan tareas planeadas para hoy.", "今日の家事はもうありません。") else t("No chore timer is running.", "No hay ningún temporizador de tareas en marcha.", "家事タイマーは動いていません。")
fun Lang.kajiOpen() = t("Kaji has to ask you something first.", "Kaji tiene que preguntarte algo primero.", "先にKajiで確認が必要です。")

// ---- the time on trial
fun Lang.kind(a: Act) = when (a) { is Act.Alarm -> t("Alarm", "Alarma", "アラーム"); is Act.Timer -> t("Timer", "Temporizador", "タイマー") + if (a.label.isEmpty()) "" else ": ${a.label}"; is Act.Remind -> t("Reminder: ${a.text}", "Recordatorio: ${a.text}", "リマインダー：${a.text}"); else -> "" }
fun big(a: Act): String = when (a) { is Act.Alarm -> clockOf(a.at); is Act.Remind -> clockOf(a.at); is Act.Timer -> clock(a.seconds * 1000); else -> "" }
fun Lang.under(a: Act, now: LocalDateTime): String {
    fun day(at: LocalDateTime) = listOf(day(at.toLocalDate(), now).replaceFirstChar(Char::uppercase), left(at, now)).filter { it.isNotEmpty() }.joinToString(", ")
    return when (a) { is Act.Alarm -> if (a.days.isEmpty()) day(a.at) else days(a.days).replaceFirstChar(Char::uppercase); is Act.Remind -> day(a.at); is Act.Timer -> length(a.seconds); else -> "" }
}
fun Lang.trial(a: Act, now: LocalDateTime): String = when (a) {
    is Act.Alarm -> if (a.days.isEmpty()) t("${clockOf(a.at)}, ${day(a.at.toLocalDate(), now)}?", "¿${clockOf(a.at)}, ${day(a.at.toLocalDate(), now)}?", "${day(a.at.toLocalDate(), now)}の${clockOf(a.at)}ですね？") else t("${clockOf(a.at)}, ${days(a.days)}?", "¿${clockOf(a.at)}, ${days(a.days)}?", "${days(a.days)}の${clockOf(a.at)}ですね？")
    is Act.Remind -> t("${clockOf(a.at)}, ${day(a.at.toLocalDate(), now)}?", "¿${clockOf(a.at)}, ${day(a.at.toLocalDate(), now)}?", "${day(a.at.toLocalDate(), now)}の${clockOf(a.at)}ですね？")
    is Act.Timer -> t("${length(a.seconds)}?", "¿${length(a.seconds)}?", "${length(a.seconds)}ですね？"); else -> ""
}
fun Lang.setIt(left: Int?) = t("Set it", "Poner", "設定する") + if (left == null) "" else " · $left"
fun Lang.sayAgain() = t("Say it again", "Decirlo otra vez", "言い直す")
fun Lang.cancel() = t("Cancel", "Cancelar", "キャンセル")
fun Lang.set() = t("Set.", "Listo.", "設定しました。")
fun Lang.notSet() = t("Not set.", "No puse nada.", "設定していません。")
fun Lang.notSetYet() = t("Not set yet. What time?", "Aún no está puesto. ¿Qué hora?", "まだ設定していません。何時ですか？")
fun Lang.sayNo() = t("Say another time, or tap", "Di otra hora, o toca", "違う場合は言うかタップ")
fun Lang.step(minutes: Int): String { val n = kotlin.math.abs(minutes); val u = if (n == 60) t("1 hour", "1 hora", "1時間") else t("$n minutes", "$n minutos", "${n}分"); return if (minutes < 0) t("$u earlier", "$u antes", "${u}早く") else t("$u later", "$u después", "${u}遅く") }
