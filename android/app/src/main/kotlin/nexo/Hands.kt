package nexo

import android.Manifest
import android.app.Activity
import android.app.AlarmManager
import android.app.SearchManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.os.BatteryManager
import android.provider.AlarmClock
import android.provider.CalendarContract
import android.provider.ContactsContract
import android.provider.MediaStore
import android.telephony.PhoneNumberUtils
import android.telephony.TelephonyManager
import android.view.KeyEvent
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

private const val WHATSAPP = "com.whatsapp"
private const val LINE = "jp.naver.line.android"

/** Does an Act with Android's public ways. Calls, messages and mail are only filled in: he presses the button that sends. */
class Hands(private val a: Activity) {
    sealed interface Done {
        /** Finished here. `check`: worth a look in the clock app, with the reason in the text. */
        data class Said(val text: String, val ok: Boolean = true, val clock: Boolean = false) : Done
        /** Opens another screen, the first of these that some app takes. */
        data class Go(val any: List<Intent>, val text: String, val none: String) : Done
        data class Which(val say: String, val of: List<Choice>) : Done
        data class Allow(val permission: String) : Done
        /** Nobody by that name: he shows the phone who it is, once. */
        data class Pick(val name: String, val then: (String) -> Act) : Done
    }

    private fun may(p: String) = a.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
    private fun ms(t: LocalDateTime) = t.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
    private fun view(u: String) = Intent(Intent.ACTION_VIEW, Uri.parse(u))
    private fun has(p: String) = runCatching { a.packageManager.getApplicationInfo(p, 0).enabled }.getOrDefault(false)
    private val people = a.getSharedPreferences("people", Context.MODE_PRIVATE)

    fun run(x: Act, l: Lang): Done {
        val now = LocalDateTime.now()
        val said = l.did(x, now)
        return when (x) {
            is Act.Alarm -> alarm(x, l, now, said)
            is Act.Timer -> {
                val i = Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_LENGTH, x.seconds.toInt()).putExtra(AlarmClock.EXTRA_SKIP_UI, true).putExtra(AlarmClock.EXTRA_MESSAGE, x.label.ifEmpty { "Nexo" })
                if (runCatching { a.startActivity(i) }.isSuccess) Done.Said(said) else Done.Said(l.t("No clock app took the timer. It is NOT set.", "Ninguna app de reloj aceptó el temporizador. NO está puesto.", "タイマーを受け取る時計アプリがありません。設定されていません。"), false)
            }
            is Act.Remind -> {
                if (x.at <= now) return Done.Said(l.passed(clockOf(x.at)), false)
                if (!Remind.allowed(a)) return if (android.os.Build.VERSION.SDK_INT >= 33 && !may(Manifest.permission.POST_NOTIFICATIONS)) Done.Allow(Manifest.permission.POST_NOTIFICATIONS)
                    else Done.Said(l.t("Nexo's notifications are off, so a reminder would not show. Nothing was set.", "Las notificaciones de Nexo están apagadas y el aviso no se vería. No puse nada.", "Nexoの通知がオフなので、お知らせできません。設定していません。"), false)
                Remind.add(a, x.at, x.text, false, l)
                Done.Said(said + late(l))
            }
            is Act.Event -> Done.Go(listOf(Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI).putExtra(CalendarContract.Events.TITLE, x.title).putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, ms(x.start))
                .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, ms(x.end ?: if (x.allDay) x.start.plusDays(1) else x.start.plusHours(1))).putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, x.allDay)
                .apply { if (x.place.isNotEmpty()) putExtra(CalendarContract.Events.EVENT_LOCATION, x.place) }), said, l.t("This phone has no calendar app that takes new entries.", "Este teléfono no tiene una app de calendario para crear eventos.", "予定を追加できるカレンダーアプリがありません。"))
            is Act.Open -> {
                val pm = a.packageManager
                val all = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
                val none = l.t("I found no app called ${x.app} on this phone.", "No encuentro una app llamada ${x.app} en este teléfono.", "${x.app}というアプリは見つかりませんでした。")
                val i = AssistCore.bestApp(x.app, all.map { it.loadLabel(pm).toString() })?.let { pm.getLaunchIntentForPackage(all[it].activityInfo.packageName) } ?: return Done.Said(none, false)
                Done.Go(listOf(i), said, none)
            }
            is Act.Nav -> Done.Go(listOf(view("https://www.google.com/maps/dir/?api=1&destination=" + Uri.encode(x.to)).setPackage("com.google.android.apps.maps"), view("geo:0,0?q=" + Uri.encode(x.to)), view("https://www.google.com/maps/dir/?api=1&destination=" + Uri.encode(x.to))), said, nothing(l))
            is Act.Search -> Done.Go(if (x.video) listOf(view("https://www.youtube.com/results?search_query=" + Uri.encode(x.q))) else listOf(view("https://www.google.com/search?q=" + Uri.encode(x.q)), Intent(Intent.ACTION_WEB_SEARCH).putExtra(SearchManager.QUERY, x.q)), said, nothing(l))
            is Act.Call -> {
                val n = x.number ?: x.to.takeIf { Regex("\\+?[\\d ()-]{3,20}").matches(it) }
                if (n == null) find(x.to, l) { name, number -> Act.Call(name, number) } else Done.Go(listOf(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", n, null))), said, l.t("This phone cannot make calls.", "Este teléfono no puede llamar.", "この端末では電話をかけられません。"))
            }
            is Act.Message -> message(x, l, said)
            is Act.Mail -> {
                val to = when { "@" in x.to -> x.to.replace(" ", ""); x.to.isEmpty() -> ""; may(Manifest.permission.READ_CONTACTS) -> address(x.to).orEmpty(); else -> "" }
                val u = "mailto:" + Uri.encode(to, "@") + "?subject=" + Uri.encode(x.subject) + "&body=" + Uri.encode(x.body)
                Done.Go(listOf(Intent(Intent.ACTION_SENDTO, Uri.parse(u)).putExtra(Intent.EXTRA_SUBJECT, x.subject).putExtra(Intent.EXTRA_TEXT, x.body)), said, l.t("This phone has no mail app.", "Este teléfono no tiene una app de correo.", "メールアプリがありません。"))
            }
            is Act.Torch -> runCatching {
                val m = a.getSystemService(CameraManager::class.java)
                m.setTorchMode(m.cameraIdList.first { m.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true }, x.on)
            }.let { if (it.isSuccess) Done.Said(said) else Done.Said(l.t("The torch did not answer. The camera may be using it.", "La linterna no respondió. Puede que la cámara la esté usando.", "ライトを使えませんでした。カメラが使用中かもしれません。"), false) }
            is Act.Volume -> {
                val m = a.getSystemService(AudioManager::class.java); val s = AudioManager.STREAM_MUSIC
                val most = m.getStreamMaxVolume(s)
                val to = x.set?.let { Math.round(it / 100f * most) } ?: (m.getStreamVolume(s) + x.step * maxOf(1, most / 8))
                runCatching { m.setStreamVolume(s, to.coerceIn(m.getStreamMinVolume(s), most), AudioManager.FLAG_SHOW_UI) }
                val p = m.getStreamVolume(s) * 100 / most
                Done.Said(l.t("Volume at $p percent.", "Volumen al $p por ciento.", "音量は${p}パーセントです。"))
            }
            is Act.Media -> {
                val k = when (x.op) { "pause" -> KeyEvent.KEYCODE_MEDIA_PAUSE; "play" -> KeyEvent.KEYCODE_MEDIA_PLAY; "next" -> KeyEvent.KEYCODE_MEDIA_NEXT; else -> KeyEvent.KEYCODE_MEDIA_PREVIOUS }
                a.getSystemService(AudioManager::class.java).run { dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, k)); dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, k)) }
                Done.Said(said)
            }
            is Act.Play -> {
                val find = Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH).putExtra(MediaStore.EXTRA_MEDIA_FOCUS, "vnd.android.cursor.item/*").putExtra(SearchManager.QUERY, x.q)
                val tube = view("https://www.youtube.com/results?search_query=" + Uri.encode(x.q))
                val p = when (x.app) { "spotify" -> "com.spotify.music"; "youtube music" -> "com.google.android.apps.youtube.music"; "amazon music" -> "com.amazon.mp3"; "apple music" -> "com.apple.android.music"; else -> null }
                Done.Go(when { x.app == "youtube" -> listOf(tube); p != null -> listOf(Intent(find).setPackage(p), find, tube); else -> listOf(find, tube) }, said, nothing(l))
            }
            is Act.Page -> Done.Go(listOf(page(a, x.path)), said, nothing(l))
            Act.Alarms -> Done.Go(listOf(Intent(AlarmClock.ACTION_SHOW_ALARMS)), said, nothing(l))
            Act.Timers -> Done.Go(listOf(Intent(AlarmClock.ACTION_SHOW_TIMERS), Intent(AlarmClock.ACTION_SHOW_ALARMS)), said, nothing(l))
        }
    }
    private fun nothing(l: Lang) = l.t("No app on this phone opens that.", "Ninguna app de este teléfono abre eso.", "それを開けるアプリがありません。")
    private fun late(l: Lang) = if (Remind.exact(a)) "" else l.t(" Android may be a few minutes late.", " Android puede tardar unos minutos.", "数分遅れることがあります。")

    private fun alarm(x: Act.Alarm, l: Lang, now: LocalDateTime, said: String): Done {
        if (x.at <= now) return Done.Said(l.passed(clockOf(x.at)), false)
        if (x.days.isEmpty() && x.at > now.plusHours(24)) {
            // The clock app can only be given an hour, so it would ring tomorrow. Nexo rings by itself instead.
            if (!Alarm.allowed(a)) return if (android.os.Build.VERSION.SDK_INT >= 33 && !may(Manifest.permission.POST_NOTIFICATIONS)) Done.Allow(Manifest.permission.POST_NOTIFICATIONS)
                else Done.Said(l.t("Nexo's alarm notifications are off, so it would not ring. Nothing was set.", "Las alarmas de Nexo están apagadas en las notificaciones y no sonaría. No puse nada.", "Nexoのアラーム通知がオフなので鳴りません。設定していません。"), false)
            Remind.add(a, x.at, "", true, l)
            return Done.Said(said + l.t(" The clock app only takes the next 24 hours, so Nexo itself will ring, for five minutes.", " El reloj solo acepta las próximas 24 horas, así que sonará Nexo, durante cinco minutos.", "時計アプリは24時間以内しか設定できないので、Nexoが5分間鳴らします。") + late(l))
        }
        val i = Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, x.at.hour).putExtra(AlarmClock.EXTRA_MINUTES, x.at.minute).putExtra(AlarmClock.EXTRA_MESSAGE, "Nexo").putExtra(AlarmClock.EXTRA_SKIP_UI, true)
        // Sunday is 1 there and 7 here.
        if (x.days.isNotEmpty()) i.putIntegerArrayListExtra(AlarmClock.EXTRA_DAYS, ArrayList(x.days.map { it % 7 + 1 }))
        if (runCatching { a.startActivity(i) }.isFailure) return Done.Said(l.t("No clock app took the alarm. It is NOT set.", "Ninguna app de reloj aceptó la alarma. NO está puesta.", "アラームを受け取る時計アプリがありません。設定されていません。"), false)
        return Done.Said(said, clock = true)
    }
    /** What the phone says will ring next. Null when nothing is set. */
    fun nextAlarm(): LocalDateTime? = a.getSystemService(AlarmManager::class.java).nextAlarmClock?.let { Instant.ofEpochMilli(it.triggerTime).atZone(ZoneId.systemDefault()).toLocalDateTime() }
    fun battery(): Int = a.getSystemService(BatteryManager::class.java).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)

    private fun message(x: Act.Message, l: Lang, said: String): Done {
        val sms = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:"))
        if (x.via == null) {
            val ways = listOfNotNull("line".takeIf { has(LINE) }, "whatsapp".takeIf { has(WHATSAPP) }, "sms".takeIf { sms.resolveActivity(a.packageManager) != null })
            if (ways.isEmpty()) return Done.Said(nothing(l), false)
            return if (ways.size == 1) message(x.copy(via = ways[0]), l, said) else Done.Which(l.t("With which app?", "¿Con qué app?", "どのアプリで送りますか？"), ways.map { Choice(l.label(x.copy(via = it), LocalDateTime.now()), x.copy(via = it)) })
        }
        val text = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, x.text)
        // LINE has no public way to name the person: its own list opens with the text ready.
        if (x.via == "line") return Done.Go(listOf(Intent(text).setPackage(LINE)), said, l.t("LINE is not on this phone.", "LINE no está en este teléfono.", "LINEが入っていません。"))
        if (x.via == "whatsapp" && !has(WHATSAPP)) return Done.Said(l.t("WhatsApp is not on this phone.", "WhatsApp no está en este teléfono.", "WhatsAppが入っていません。"), false)
        val n = x.number ?: x.to.takeIf { Regex("\\+?[\\d ()-]{3,20}").matches(it) } ?: return find(x.to, l) { name, number -> x.copy(to = name, number = number) }
        if (x.via == "sms") return Done.Go(listOf(Intent(Intent.ACTION_SENDTO, Uri.fromParts("smsto", n, null)).putExtra("sms_body", x.text)), said, nothing(l))
        val country = a.getSystemService(TelephonyManager::class.java).run { networkCountryIso.ifEmpty { simCountryIso } }.ifEmpty { "jp" }.uppercase()
        val full = PhoneNumberUtils.formatNumberToE164(n, country)
        return Done.Go(listOfNotNull(full?.let { view("https://wa.me/${it.trimStart('+')}?text=" + Uri.encode(x.text)).setPackage(WHATSAPP) }, Intent(text).setPackage(WHATSAPP)), said, nothing(l))
    }

    // ---- who
    private fun key(name: String) = Marked(name).text
    /** He pointed this person out once, so the name is known from then on. */
    fun remember(name: String, number: String) = people.edit().putString(key(name), number).apply()
    var askedPeople: Boolean get() = people.getBoolean(" asked", false); set(v) { people.edit().putBoolean(" asked", v).apply() }

    private fun find(name: String, l: Lang, make: (String, String) -> Act): Done {
        people.getString(key(name), null)?.let { return run(make(name, it), l) }
        if (!may(Manifest.permission.READ_CONTACTS)) return if (askedPeople) Done.Pick(name) { make(name, it) } else Done.Allow(Manifest.permission.READ_CONTACTS)
        val found = ArrayList<Pair<String, String>>()
        runCatching {
            val p = ContactsContract.CommonDataKinds.Phone.CONTENT_FILTER_URI
            a.contentResolver.query(Uri.withAppendedPath(p, Uri.encode(name)), arrayOf(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER), null, null, null)?.use { q ->
                while (q.moveToNext()) found += (q.getString(0) ?: name) to (q.getString(1) ?: continue)
            }
        }
        val all = found.distinctBy { it.second.replace(Regex("[^\\d+]"), "") }
        val same = all.filter { key(it.first) == key(name) }.ifEmpty { all }
        return when {
            same.isEmpty() -> Done.Pick(name) { make(name, it) }
            same.size == 1 -> run(make(same[0].first, same[0].second), l)
            else -> Done.Which(l.t("Which $name?", "¿Cuál $name?", "どの${name}ですか？"), same.take(4).map { (n, k) -> Choice("$n, $k", make(n, k)) })
        }
    }
    private fun address(name: String): String? = runCatching {
        a.contentResolver.query(Uri.withAppendedPath(ContactsContract.CommonDataKinds.Email.CONTENT_FILTER_URI, Uri.encode(name)), arrayOf(ContactsContract.CommonDataKinds.Email.ADDRESS), null, null, null)?.use { if (it.count == 1 && it.moveToFirst()) it.getString(0) else null }
    }.getOrNull()
}
