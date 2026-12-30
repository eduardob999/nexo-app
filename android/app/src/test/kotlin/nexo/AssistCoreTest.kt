package nexo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime

/** Invented sentences, as people say them. Thursday 31 December 2026, 14:00. */
class AssistCoreTest {
    private val now = LocalDateTime.of(2026, 12, 31, 14, 0)
    private val night = LocalDateTime.of(2026, 12, 31, 22, 30)

    private fun d(t: LocalDateTime) = t.toString().removePrefix("2026-").removePrefix("2027-")
    private fun line(o: Out): String = when (o) {
        is Out.Do -> (if (o.fix) "fix " else "") + act(o.act)
        is Out.Ask -> "ask" + if (o.choices.isEmpty()) "" else o.choices.joinToString("/", " ") { act(it.act) }
        is Out.Tell -> "tell"; is Out.Local -> "own ${o.what}"; is Out.Keep -> "keep ${o.words}"; Out.Yes -> "yes"; Out.No -> "no"; Out.Wrong -> "wrong"; Out.Stop -> "stop"; Out.Other -> "other"
    }
    private fun act(a: Act): String = when (a) {
        is Act.Alarm -> "alarm ${d(a.at)}" + if (a.days.isEmpty()) "" else " ${a.days.joinToString("")}"
        is Act.Timer -> "timer ${a.seconds}" + if (a.label.isEmpty()) "" else " ${a.label}"
        is Act.Remind -> "remind ${d(a.at)} ${a.text}"
        is Act.Event -> "event ${if (a.allDay) a.start.toLocalDate().toString().drop(5) else d(a.start)}${a.end?.let { ">" + clockOf(it) } ?: ""} ${a.title}${if (a.place.isEmpty()) "" else " @${a.place}"}"
        is Act.Open -> "open ${a.app}"; is Act.Nav -> "nav ${a.to}"; is Act.Search -> (if (a.video) "video " else "search ") + a.q; is Act.Call -> "call ${a.to}"
        is Act.Message -> "msg ${a.to}|${a.text}|${a.via ?: ""}"; is Act.Mail -> "mail ${a.to}|${a.subject}|${a.body}"
        is Act.Torch -> "torch ${if (a.on) "on" else "off"}"; is Act.Volume -> "volume ${a.set ?: if (a.step > 0) "+" else "-"}"
        is Act.Media -> "media ${a.op}"; is Act.Play -> "play ${a.q}" + (a.app?.let { " on $it" } ?: ""); is Act.Page -> "page ${a.path}"; Act.Alarms -> "alarms"; Act.Timers -> "timers"
    }
    private val wrong = ArrayList<String>()
    private fun check(want: String, vararg said: String, c: Ctx = Ctx(now), pending: Pending? = null) {
        for (s in said) { val got = line(AssistCore.hear(listOf(s), c, pending)); if (got != want) wrong += "“$s”\n   want $want\n   got  $got" }
    }
    private fun done() = assertTrue("${wrong.size} wrong\n" + wrong.joinToString("\n"), wrong.isEmpty())

    @Test fun alarms() {
        val c = Ctx(night)
        check("alarm 01-01T07:00", "wake me up at 7", "Set an alarm for 7 a.m.", "despiértame a las 7", "ponme una alarma para mañana a las 7 de la mañana", "7時に起こして", "明日の朝7時にアラームをセットして", "please set an alarm for tomorrow at 7", "¿Me puedes poner una alarma mañana a las 7?", c = c)
        check("alarm 01-01T09:10", "wake me up at 9:10 am", "despiértame a las nueve y diez", "9時10分に起こして", c = c)
        check("alarm 01-04T07:00", "wake me up on Monday at 7", "despiértame el lunes a las 7 de la mañana", "月曜日の朝7時に起こして", "set an alarm for Monday at 7 am", c = c)
        check("alarm 01-05T06:30", "set an alarm for January 5th at 6:30 am", "pon una alarma para el 5 de enero a las 6 y media de la mañana", "1月5日の午前6時半にアラームをセットして", c = c)
        check("alarm 01-01T06:30 12345", "wake me up at 6:30 every weekday", "despiértame a las 6 y media de lunes a viernes", "平日の朝6時半に起こして", c = c)
        check("alarm 01-01T07:00 1234567", "set an alarm every day at 7 am", "毎朝7時に起こして", "pon una alarma todos los días a las 7 de la mañana", c = c)
        check("ask alarm 01-01T07:00/alarm 01-01T19:00", "set an alarm for 7", "pon una alarma a las 7", "7時にアラーム", c = c)
        check("alarms", "cancel my alarm", "delete the 7 o'clock alarm", "quita la alarma", "アラームを消して", c = c)
        check("own ALARM", "when is my next alarm", "¿A qué hora suena mi alarma?", "次のアラームは何時？", c = c)
        done()
    }

    @Test fun timers() {
        check("timer 600", "set a timer for 10 minutes", "10 minute timer", "timer ten minutes", "Set a ten-minute timer", "pon un temporizador de 10 minutos", "ponme un temporizador de diez minutos por favor", "temporizador 10 minutos", "10分タイマー", "タイマーを10分セットして", "10分のタイマーをかけてください", "10分測って", "十分のタイマーをお願いします", "start a timer for 10 minutes please")
        check("timer 90", "timer for 90 seconds", "set a timer for a minute and a half", "set a timer for 1 minute 30 seconds", "pon un cronómetro de un minuto y medio", "1分30秒のタイマー", "1分半タイマー")
        check("timer 5400", "set a timer for an hour and a half", "timer for one hour and thirty minutes", "set a timer for 1.5 hours", "temporizador de una hora y media", "1時間半のタイマーをセット", "set a timer for 1 hour 30 minutes")
        check("timer 1800", "half an hour timer", "set a timer for half an hour", "pon un temporizador de media hora", "30分後に教えて")
        check("timer 180", "3分たったら教えて", "3分タイマー")
        check("timer 480 Pasta", "set a timer for 8 minutes for pasta", "set a pasta timer for 8 minutes", "pon un temporizador de 8 minutos para pasta")
        check("ask", "set a timer", "pon un temporizador", "タイマーをセットして", "set a timer for minutes")
        check("tell", "set a timer for 30 hours")
        check("timers", "how much time is left on my timer", "cancel the timer", "cuánto falta para el temporizador", "タイマーをキャンセル", "pause the timer")
        check("own KAJI_PAUSE", "pause the timer", "stop the timer", "pausa el temporizador", c = Ctx(now, kaji = true))
        done()
    }

    @Test fun reminders() {
        check("remind 12-31T17:00 Call the bank", "remind me to call the bank at 5", "remind me at 5 pm to call the bank", "Remind me at 5 to call the bank.", "set a reminder to call the bank at 5pm", "remind me to call the bank today at five")
        check("remind 12-31T17:00 Llamar al banco", "recuérdame llamar al banco a las 5", "recordame a las 5 de la tarde llamar al banco", "Hazme acordar de llamar al banco a las cinco", "ponme un recordatorio para llamar al banco hoy a las 5", "acuérdame a las 17:00 llamar al banco")
        check("remind 12-31T17:00 銀行に電話する", "5時に銀行に電話するってリマインドして", "17時に銀行に電話するようにリマインドしてください", "今日の午後5時に銀行に電話することを思い出させて", "リマインダー、5時に銀行に電話する")
        check("remind 12-31T14:20 Check the oven", "remind me in 20 minutes to check the oven", "remind me to check the oven in twenty minutes")
        check("remind 12-31T14:20 Revisar el horno", "recuérdame en 20 minutos revisar el horno", "recuérdame revisar el horno dentro de veinte minutos")
        check("remind 12-31T14:20 オーブンを見る", "20分後にオーブンを見るのをリマインドして", "20分後にオーブンを見るって思い出させて")
        check("remind 01-01T09:00 Pay the rent", "remind me tomorrow to pay the rent", "remind me to pay the rent tomorrow morning", "remind me to pay the rent tomorrow at 9")
        check("remind 01-01T09:00 Pagar el alquiler", "recuérdame pagar el alquiler mañana", "recuérdame mañana pagar el alquiler", "recuérdame mañana a las 9 pagar el alquiler", "recuérdame pagar el alquiler mañana por la mañana")
        check("remind 01-01T09:00 家賃を払う", "明日家賃を払うのをリマインドして", "明日の朝9時に家賃を払うってリマインドして")
        check("remind 12-31T20:00 Buy two eggs", "remind me to buy two eggs tonight", "remind me to buy two eggs at 8 pm", "remind me to buy two eggs at 8")
        check("remind 01-04T15:00 Send the form", "remind me on Monday at 3 to send the form", "remind me to send the form next Monday at 3 pm")
        check("remind 01-05T10:30 Renew the pass", "remind me on January 5th at 10:30 to renew the pass", "remind me on the 5th at 10:30 am to renew the pass")
        check("remind 01-05T10:30 Renovar el pase", "recuérdame el 5 de enero a las 10 y media renovar el pase", "recuérdame el 5 a las 10:30 renovar el pase")
        check("ask", "remind me to stretch", "remind me", "recuérdame estirar", "リマインドして", "remind me at 5", "remind me to call Ana at 5 or at 6")
        check("remind 12-31T17:30 Water the plants", "remind me to water the plants at half past five")
        check("other", "remind me every day to take my pill at 9", "remind me to buy milk when I get home")
        done()
    }

    @Test fun answersToQuestions() {
        fun p(s: String, c: Ctx = Ctx(now)) = (AssistCore.hear(listOf(s), c) as Out.Ask).pending
        val r = p("remind me to stretch")
        check("remind 12-31T17:00 Stretch", "at 5", "5", "5 pm", "a las 5", "5時", "17:00", "at five in the afternoon", pending = r)
        check("remind 01-01T10:00 Stretch", "tomorrow at 10", "mañana a las 10", "明日の10時", pending = r)
        check("remind 12-31T14:10 Stretch", "in 10 minutes", "en 10 minutos", "10分後", pending = r)
        check("stop", "cancel", "never mind", "no", "nada", "やめて", pending = r)
        check("timer 300", "set a timer for 5 minutes", pending = r)
        check("remind 12-31T17:00 Buy bread", "buy bread", pending = p("remind me at 5"))
        val t = p("set a timer")
        check("timer 300", "5 minutes", "five", "cinco minutos", "5分", "5", pending = t)
        val a = p("set an alarm for 7", Ctx(night))
        check("alarm 01-01T07:00", "in the morning", "por la mañana", "朝", "7 am", "the first one", "la primera", "7 de la mañana", c = Ctx(night), pending = a)
        check("alarm 01-01T19:00", "in the evening", "pm", "午後", "the second one", c = Ctx(night), pending = a)
        check("alarm 01-01T06:15", "6:15", c = Ctx(night), pending = p("wake me up tomorrow", Ctx(night)))
        check("msg Ana|I am on my way|whatsapp", "I am on my way", pending = p("send a whatsapp to Ana"))
        check("keep buy glue", "yes", "sí", "はい", "yes please", pending = Pending.Keep("buy glue"))
        check("stop", "no", "no thanks", "いいえ", pending = Pending.Keep("buy glue"))
        check("other", "what is the tallest mountain", pending = r)
        done()
    }

    @Test fun events() {
        check("event 01-01T15:00 Dentist", "add dentist tomorrow at 3 to my calendar", "add an event called dentist tomorrow at 3 pm", "put dentist on my calendar for tomorrow at 3", "create a calendar event dentist tomorrow at 3")
        check("event 01-01T15:00 Dentista", "agrega dentista mañana a las 3 al calendario", "agenda dentista mañana a las 3 de la tarde", "crea un evento llamado dentista mañana a las 15:00", "agéndame dentista para mañana a las 3")
        check("event 01-01T15:00 歯医者", "明日の3時に歯医者の予定を入れて", "明日15時に歯医者をカレンダーに追加して", "カレンダーに明日の午後3時に歯医者を入れて")
        check("event 01-04T10:00>11:30 Meeting with Ana", "schedule a meeting with Ana on Monday from 10 to 11:30", "add meeting with Ana on Monday from 10 to 11:30 to my calendar")
        check("event 01-04T13:00>15:00 会議", "月曜日の13時から15時まで会議の予定を入れて")
        check("event 01-01T19:00>21:00 Dinner with Ana @station", "schedule a dinner with Ana tomorrow at 7 pm for 2 hours at the station", "add dinner with Ana tomorrow at 7 pm for 2 hours at the station to my calendar")
        check("event 01-05 Holiday", "add holiday to my calendar on January 5th", "add holiday on the 5th to my calendar")
        check("ask", "create an event", "crea un evento", "予定を入れて", "add dentist to my calendar")
        done()
    }

    @Test fun peopleAndMessages() {
        check("call Mom", "call Mom", "call my Mom", "please call Mom now", "Llama a Mom", "Momに電話して", "ring Mom")
        check("call Ana María", "llama a Ana María", "llámale a Ana María", "call Ana María", "marca a Ana María")
        check("call 0751234567", "call 075 123 4567", "call 075-123-4567", "llama al 075 123 4567", "0751234567に電話をかけて")
        check("other", "call the office at 7", "call me a taxi", "llámame Eduardo", "call him", "call me later", "llama al médico mañana", "明日の7時に歯医者に電話して", "call the dentist and ask about the bill")
        check("msg Ana|I'm running late|", "text Ana I'm running late", "send a message to Ana saying I'm running late", "message Ana saying I'm running late", "send a message to Ana that I'm running late")
        check("msg Ana|I'm running late|whatsapp", "send a whatsapp to Ana saying I'm running late", "whatsapp Ana I'm running late", "tell Ana on whatsapp that I'm running late", "send a message to Ana on whatsapp saying I'm running late")
        check("msg Ana|Llego tarde|whatsapp", "manda un whatsapp a Ana diciendo que llego tarde", "mándale un whatsapp a Ana que llego tarde", "envía un mensaje por whatsapp a Ana diciendo llego tarde", "dile a Ana por whatsapp que llego tarde")
        check("msg Ana|Llego tarde|", "manda un mensaje a Ana diciendo que llego tarde", "escríbele a Ana que llego tarde", "envíale un mensaje a Ana diciéndole que llego tarde")
        check("msg 田中さん|少し遅れます|line", "田中さんにLINEで少し遅れますと送って", "田中さんにラインで少し遅れますって送って")
        check("ask", "send a message to Ana", "manda un mensaje a Ana", "田中さんにメッセージを送って", "text Ana")
        check("other", "text him that I am late", "send it", "email Ana", "write an email to the office thanking them")
        check("mail Ana|The trip|I will be there", "email Ana about the trip saying I will be there", "send an email to Ana about the trip saying that I will be there")
        check("mail Ana|El viaje|Voy a estar", "manda un correo a Ana sobre el viaje diciendo que voy a estar")
        done()
    }

    @Test fun phone() {
        check("torch on", "turn on the flashlight", "flashlight", "torch on", "turn the torch on", "prende la linterna", "enciende la linterna por favor", "懐中電灯をつけて", "ライトをつけてください")
        check("torch off", "turn off the flashlight", "switch the torch off", "apaga la linterna", "ライトを消して")
        check("volume 50", "set the volume to 50 percent", "volume 5", "volume 50%", "pon el volumen al 50 por ciento", "sube el volumen a 50", "音量を50にして", "音量を50パーセントにして")
        check("volume +", "turn it up", "volume up", "louder", "turn up the volume", "sube el volumen", "más fuerte", "音量を上げて", "音量上げて")
        check("volume -", "turn it down", "lower the volume", "baja el volumen", "bájale", "音量を下げてください")
        check("volume 0", "mute", "silencia el teléfono", "ミュートして")
        check("volume 100", "volume to the max", "sube el volumen al máximo", "音量を最大にして")
        check("media pause", "pause the music", "stop the music", "pause", "pausa la música", "para la música", "音楽を止めて")
        check("media next", "next song", "skip this song", "skip", "siguiente canción", "pasa la canción", "次の曲", "次の曲にして")
        check("media previous", "previous song", "play the previous track", "la canción anterior", "前の曲に戻して")
        check("media play", "play music", "resume the music", "pon música", "ponme música", "音楽をかけて", "再生して")
        check("play lo-fi beats on spotify", "play lo-fi beats on Spotify", "pon lo-fi beats en Spotify", "Spotifyでlo-fi beatsを再生して")
        check("play Bohemian Rhapsody", "play Bohemian Rhapsody", "play the song Bohemian Rhapsody", "reproduce Bohemian Rhapsody", "pon la canción Bohemian Rhapsody")
        check("open Spotify", "open Spotify", "launch the Spotify app", "abre Spotify", "abrí Spotify", "abre la aplicación Spotify", "Spotifyを開いて", "Spotifyアプリを起動して", "can you open Spotify")
        check("open camera", "open the camera"); check("open cámara", "abre la cámara"); check("open カメラ", "カメラを開いて")
        check("other", "turn on the lights", "open the window", "open the card about the dentist", "play a game with me", "apaga la luz")
        done()
    }

    @Test fun placesAndWeb() {
        check("nav Kyoto station", "navigate to Kyoto station", "take me to Kyoto station", "how do I get to Kyoto station", "directions to Kyoto station please", "llévame a Kyoto station", "¿Cómo llego a Kyoto station?")
        check("nav estación de Kioto", "llévame a la estación de Kioto", "cómo llegar a la estación de Kioto", "indicaciones para llegar a la estación de Kioto")
        check("nav 京都駅", "京都駅までの行き方を教えて", "京都駅まで案内して", "京都駅への行き方", "京都駅までナビして", "京都駅までのルートを検索して")
        check("search ramen near me", "search for ramen near me", "google ramen near me", "search the web for ramen near me", "search ramen near me on google", "busca ramen near me", "busca en internet ramen near me")
        check("search 近くのラーメン屋", "近くのラーメン屋を検索して", "近くのラーメン屋をググって", "近くのラーメン屋をネットで調べて", "ネットで近くのラーメン屋を調べて")
        check("video Knots", "search YouTube for knots", "search for knots on YouTube", "busca knots en YouTube")
        check("other", "how long does it take to get to the airport", "search my notes for the wifi", "busca en mis notas la clave", "what is the capital of Peru", "take me to do the thing before noon")
        done()
    }

    @Test fun nexo() {
        check("own NEXT", "what's next", "What's next?", "next up", "¿Qué sigue?", "qué tengo ahora", "次は？", "次の予定は何ですか")
        check("own KAJI_START", "start the chore timer", "start Kaji", "empieza la tarea", "inicia el temporizador de la tarea", "家事タイマーを開始して", "家事を始めて")
        check("own KAJI_PAUSE", "pause the chore timer", "pausa la tarea", "家事タイマーを止めて", "pause Kaji")
        check("own KAJI_RESUME", "resume the chore", "reanuda la tarea", "家事を再開して")
        check("own KAJI_DONE", "I'm done with the chore", "finish the chore timer", "chore done", "terminé la tarea", "ya terminé la tarea", "家事終わった", "家事が終わったよ")
        check("page #/drafts", "open my drafts", "abre los borradores", "下書きを開いて"); check("page #/chat", "open the chat", "abre el chat", "チャットを開いて")
        check("page #/kaji/lists", "open the shopping list", "abre la lista de compras", "買い物リストを見せて"); check("page ", "open Nexo", "show me today", "今日を見せて"); check("page ?add=1", "new card", "nueva tarjeta")
        check("own TIME", "what time is it", "¿Qué hora es?", "今何時？", "何時ですか"); check("own DATE", "what's the date today", "¿qué día es hoy?", "今日は何曜日？")
        check("own BATTERY", "how much battery do I have", "cuánta batería me queda", "バッテリーは？"); check("own REMINDERS", "show my reminders", "qué recordatorios tengo", "リマインダーを見せて")
        check("own UNDO", "undo", "cancel that", "borra ese recordatorio", "取り消して", "リマインダーを消して")
        check("stop", "stop", "that's all", "thank you", "ok thanks", "never mind", "para", "eso es todo", "gracias", "ストップ", "ありがとう", "もういいよ", "no thanks")
        done()
    }

    @Test fun theRestIsForNexo() {
        check("other", "what do I have to do today", "add milk to the shopping list", "¿qué tengo que hacer hoy?", "agrega leche a la lista", "牛乳を買い物リストに追加して", "明日の天気は？", "how is the weather tomorrow", "tell me a joke",
            "explain the difference between RNA and DNA", "tell Ana I love her", "set an alarm for 7 and remind me to call the bank", "pon una alarma a las 7 y recuérdame llamar", "what time does the bank close", "I need to buy a new alarm clock",
            "the meeting is at 5", "convert 20 dollars to yen", "how do you say thank you in Japanese", "answer the card about the dentist that yes", "translate stop", "yes", "明日は7時に出る", "3時の電車を教えて", "add a card to buy glue tomorrow")
        done()
    }

    @Test fun asksWhenReadingsDiffer() {
        fun h(c: Ctx, vararg s: String) = line(AssistCore.hear(s.toList(), c))
        // His case: he said 9:10 and it was heard as 10.
        assertEquals("ask alarm 01-01T10:00/alarm 01-01T09:10", h(Ctx(night), "wake me up at 10 am", "wake me up at 9:10 am"))
        assertEquals("ask alarm 01-01T10:00/alarm 01-01T09:10", h(Ctx(night), "despiértame a las 10 de la mañana", "despiértame a las 9:10 de la mañana"))
        assertEquals("ask alarm 01-01T10:00/alarm 01-01T09:10", h(Ctx(night), "10時に起こして", "9時10分に起こして"))
        assertEquals("ask timer 900/timer 3000", h(Ctx(now), "set a timer for 15 minutes", "set a timer for 50 minutes"))
        assertEquals("ask remind 01-01T10:00 Leave/remind 01-01T09:10 Leave", h(Ctx(now), "remind me tomorrow at 10 to leave", "remind me tomorrow at 9:10 to leave"))
        assertEquals("ask event 01-01T10:00 Dentist/event 01-01T09:10 Dentist", h(Ctx(now), "add dentist tomorrow at 10 to my calendar", "add dentist tomorrow at 9:10 to my calendar"))
        assertEquals("ask volume 15/volume 50", h(Ctx(now), "volume 15 percent", "volume 50 percent"))
        // The same time in other words is no disagreement.
        assertEquals("alarm 01-01T09:10", h(Ctx(night), "wake me up at 9:10 am", "wake me up at 9 10 a.m.", "wake me up"))
        assertEquals("timer 600", h(Ctx(now), "set a timer for 10 minutes", "set the timer for ten minutes", "set a time for 10 minutes"))
        assertEquals("remind 12-31T17:00 Call Ana", h(Ctx(now), "remind me to call Ana at 5", "remind me to call Anna at 5"))
        val ask = AssistCore.hear(listOf("wake me up at 10 am", "wake me up at 9:10 am"), Ctx(night)) as Out.Ask
        for ((s, w) in listOf("9:10" to "09:10", "the second one" to "09:10", "nine ten" to "09:10", "ten" to "10:00", "10" to "10:00", "la primera" to "10:00", "9時10分" to "09:10", "8:30" to "08:30", "at nine ten in the morning" to "09:10"))
            assertEquals(s, "alarm 01-01T$w", line(AssistCore.hear(listOf(s), Ctx(night), ask.pending)))
    }

    @Test fun correctsTheLastOne() {
        val a = Ctx(night, last = Act.Alarm(LocalDateTime.of(2027, 1, 1, 10, 0)))
        check("fix alarm 01-01T09:10", "no, 9:10", "no, I said 9:10", "no, a las 9 y 10", "no, dije 9:10", "違う、9時10分", "make it 9:10", c = a)
        check("fix remind 01-04T10:00 Leave", "no, on Monday", "no, el lunes", c = Ctx(now, last = Act.Remind(LocalDateTime.of(2027, 1, 1, 10, 0), "Leave")))
        check("fix timer 900", "no, 15 minutes", "no, 15 minutos", "いや、15分", c = Ctx(now, last = Act.Timer(3000)))
        check("other", "no, I do not like that", c = a)
        done()
    }

    @Test fun correctsTheOneOnScreen() {
        val a = Pending.Trial(Act.Alarm(LocalDateTime.of(2027, 1, 1, 10, 0))); val c = Ctx(night)
        check("fix alarm 01-01T09:10", "no, 9:10", "9:10", "nine ten", "no no, nine ten", "a las 9 y 10", "no, a las nueve y diez", "9時10分", "いや、9時10分", "I said 9:10", c = c, pending = a)
        check("fix alarm 01-01T21:10", "9:10 pm", "no, 9:10 de la noche".replace("9:10", "a las 9:10"), c = c, pending = a)
        check("fix alarm 01-01T10:05", "5 minutes later", "5 minutos más", "5分遅くして", c = c, pending = a)
        check("fix alarm 01-02T10:00", "on Saturday", "no, el sábado", c = c, pending = a)
        check("yes", "yes", "ok", "set it", "sí", "perfecto", "はい", "それでいいです", c = c, pending = a)
        check("no", "no", "cancel", "never mind", "cancela", "いいえ", "やめて", c = c, pending = a)
        check("wrong", "no, that is not what I meant at all", "nine den in the mourning", c = c, pending = a)
        check("torch on", "turn on the flashlight", c = c, pending = a)
        check("other", "what is the weather like in Kyoto", c = c, pending = a)
        check("fix timer 900", "15 minutes", "no, 15 minutos", "15分", c = c, pending = Pending.Trial(Act.Timer(3000)))
        check("fix remind 12-31T23:30 Leave", "no, 11:30", "a las 11 y media", c = c, pending = Pending.Trial(Act.Remind(LocalDateTime.of(2026, 12, 31, 22, 40), "Leave")))
        // The clock goes round, never into the past.
        assertEquals("alarm 01-01T22:25", act(AssistCore.shift(Act.Alarm(LocalDateTime.of(2026, 12, 31, 22, 35)), -10, night)))
        assertEquals("alarm 12-31T22:35", act(AssistCore.shift(Act.Alarm(LocalDateTime.of(2026, 12, 31, 22, 40)), -5, night)))
        assertEquals("timer 60", act(AssistCore.shift(Act.Timer(120), -5, night)))
        done()
    }

    @Test fun apps() {
        val l = listOf("Calculator", "Camera", "Google Maps", "LINE", "YouTube Music", "YouTube", "カレンダー", "Samsung Notes")
        for ((n, w) in listOf("camera" to "Camera", "cámara" to "Camera", "カメラ" to "Camera", "maps" to "Google Maps", "地図" to "Google Maps", "ライン" to "LINE", "you tube" to "YouTube", "youtube" to "YouTube", "calendar" to "カレンダー", "notes" to "Samsung Notes"))
            assertEquals(n, w, AssistCore.bestApp(n, l)?.let { l[it] })
        for (n in listOf("bank", "li", "e", "")) assertNull(n, AssistCore.bestApp(n, l))
    }

    @Test fun languages() {
        for ((s, w) in listOf("7時に起こして" to Lang.JA, "wake me up at 7" to Lang.EN, "despiértame a las 7" to Lang.ES, "pon una alarma" to Lang.ES, "Spotify" to Lang.ES, "what is the weather" to Lang.EN)) assertEquals(s, w, tongue(s, Lang.ES))
    }

    @Test fun readsAloud() {
        assertEquals("Alarm set for tomorrow at 9:10 AM, in 10 hours 40 minutes.", Lang.EN.spoken(Lang.EN.did(Act.Alarm(LocalDateTime.of(2027, 1, 1, 9, 10)), night)))
        assertEquals("Alarma puesta para mañana a las 9:10, en 10 horas 40 minutos.", Lang.ES.spoken(Lang.ES.did(Act.Alarm(LocalDateTime.of(2027, 1, 1, 9, 10)), night)))
        assertEquals("明日の9時10分にアラームを設定しました。", Lang.JA.spoken(Lang.JA.did(Act.Alarm(LocalDateTime.of(2027, 1, 1, 9, 10)), night)))
        assertEquals("See a link and this.", Lang.EN.spoken("See https://example.com/a?b=1 and [this](https://example.com)."))
    }
}
