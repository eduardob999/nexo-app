package nexo

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDateTime
import java.time.ZoneId

/**
 * Reminders said to the side button, kept on this phone, and alarms further away than the clock app can be asked for. The time is
 * kept as he said it, so 9:00 stays 9:00 in another time zone. After a restart they are set again once he unlocks the phone.
 */
object Remind {
    const val CHANNEL = "reminders"
    private const val AGAIN = 10 * 60_000L
    data class Row(val id: Int, val at: LocalDateTime, val text: String, val alarm: Boolean, val lang: Lang)

    fun channel(c: Context) = manager(c).createNotificationChannel(NotificationChannel(CHANNEL, c.getString(R.string.reminders), NotificationManager.IMPORTANCE_HIGH).apply { enableVibration(true) })
    private fun manager(c: Context) = c.getSystemService(NotificationManager::class.java)
    private fun clock(c: Context) = c.getSystemService(AlarmManager::class.java)
    private fun prefs(c: Context) = c.getSharedPreferences("reminders", Context.MODE_PRIVATE)

    /** Whether one would be seen: he may have turned the app's notifications or this kind off. */
    fun allowed(c: Context) = manager(c).areNotificationsEnabled() && (manager(c).getNotificationChannel(CHANNEL)?.importance ?: 0) > NotificationManager.IMPORTANCE_NONE
    /** Without it Android may be some minutes late. */
    fun exact(c: Context) = clock(c).canScheduleExactAlarms()

    fun rows(c: Context): List<Row> = runCatching {
        JSONArray(prefs(c).getString("rows", "[]")).let { a -> (0 until a.length()).mapNotNull { i -> a.getJSONObject(i).run { runCatching { Row(getInt("id"), LocalDateTime.parse(getString("at")), getString("text"), optBoolean("alarm"), Lang.of(optString("lang")) ?: Lang.EN) }.getOrNull() } } }
    }.getOrDefault(emptyList()).sortedBy { it.at }
    @Synchronized private fun save(c: Context, by: (List<Row>) -> List<Row>) {
        val a = JSONArray(by(rows(c)).map { JSONObject().put("id", it.id).put("at", it.at.toString()).put("text", it.text).put("alarm", it.alarm).put("lang", it.lang.tag) })
        prefs(c).edit().putString("rows", a.toString()).commit()
    }

    fun add(c: Context, at: LocalDateTime, text: String, alarm: Boolean, lang: Lang): Row {
        val r = Row((System.currentTimeMillis() % 1_000_000_000).toInt(), at, text, alarm, lang)
        save(c) { it + r }; arm(c, r)
        return r
    }
    fun remove(c: Context, id: Int) { save(c) { l -> l.filter { it.id != id } }; clock(c).cancel(tap(c, "fire", id)); manager(c).cancel(CHANNEL, id) }

    private fun tap(c: Context, what: String, id: Int, text: String? = null, lang: Lang? = null): PendingIntent =
        PendingIntent.getBroadcast(c, id, Intent(c, RemindAt::class.java).setAction(what).putExtra("id", id).putExtra("text", text).putExtra("lang", lang?.tag), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    private fun ms(t: LocalDateTime) = t.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()

    private fun arm(c: Context, r: Row) {
        val at = ms(r.at); val go = tap(c, "fire", r.id)
        when {
            !exact(c) -> clock(c).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, go)
            r.alarm -> clock(c).setAlarmClock(AlarmManager.AlarmClockInfo(at, open(c, "")), go)
            else -> clock(c).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, go)
        }
    }
    /** After a restart, an update or a new time zone. One whose time went by meanwhile is shown now, an alarm of long ago without the noise. */
    fun again(c: Context) = rows(c).forEach { r -> if (r.at > LocalDateTime.now()) arm(c, r) else fire(c, r.id) }

    fun fire(c: Context, id: Int) {
        val r = rows(c).firstOrNull { it.id == id } ?: return
        save(c) { l -> l.filter { it.id != id } }
        val late = r.at.plusMinutes(10) < LocalDateTime.now()
        val text = if (late) "${r.lang.t("It was for", "Era para", "予定時刻")} ${r.lang.moment(r.at, LocalDateTime.now())}" else ""
        if (r.alarm && !late) { Alarm.ring(c, r.text.ifEmpty { r.lang.t("Alarm", "Alarma", "アラーム") }, clockOf(r.at), ""); return }
        show(c, r.id, r.text.ifEmpty { r.lang.t("Alarm", "Alarma", "アラーム") }, text, r.lang)
    }
    private fun show(c: Context, id: Int, title: String, text: String, lang: Lang) {
        fun button(t: String, i: PendingIntent) = Notification.Action.Builder(null as Icon?, t, i).build()
        manager(c).notify(CHANNEL, id, Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.badge).setColor(c.getColor(R.color.accent))
            .setContentTitle(title).setContentText(text.ifEmpty { null }).setStyle(Notification.BigTextStyle().bigText(text).setBigContentTitle(title)).setCategory(Notification.CATEGORY_REMINDER).setShowWhen(true).setOngoing(false)
            .setContentIntent(open(c, "")).setAutoCancel(false)
            .addAction(button(lang.t("Done", "Hecho", "完了"), tap(c, "done", id)))
            .addAction(button(lang.t("In 10 minutes", "En 10 minutos", "10分後に"), tap(c, "later", id, title, lang))).build())
    }
    fun later(c: Context, id: Int, text: String, lang: Lang) { manager(c).cancel(CHANNEL, id); add(c, LocalDateTime.now().plusSeconds(AGAIN / 1000), text, false, lang) }
    fun done(c: Context, id: Int) = manager(c).cancel(CHANNEL, id)
}

class RemindAt : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val id = i.getIntExtra("id", 0)
        when (i.action) { "fire" -> Remind.fire(c, id); "done" -> Remind.done(c, id); "later" -> Remind.later(c, id, i.getStringExtra("text").orEmpty(), Lang.of(i.getStringExtra("lang")) ?: Lang.EN) }
    }
}
class RemindAgain : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        Remind.again(c)
        if (i.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        // An update takes the running timer's notice with it. Put it back from what the phone holds, then ask the server.
        Update.replaced(c)
        val done = goAsync()
        scope.launch { try { Show.all(c, false); Sync.now(c) } finally { done.finish() } }
    }
}
