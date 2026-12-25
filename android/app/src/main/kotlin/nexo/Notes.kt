package nexo

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context

/** Nexo's notifications, sent by the PC. Three kinds, each with its own rhythm, and each can be changed in the phone's settings. */
object Notes {
    private class Kind(val id: String, val name: Int, val rhythm: LongArray)
    private val KINDS = listOf(
        Kind("gentle", R.string.notes_gentle, longArrayOf(0, 300, 200, 300, 200, 300)),
        Kind("strong", R.string.notes_strong, longArrayOf(0, 600, 200, 600, 200, 600, 200, 600, 200, 600)),
        Kind("urgent", R.string.notes_urgent, longArrayOf(0, 1000, 300, 1000, 300, 1000, 300, 1000, 300, 1000, 300, 1000)),
    )
    private fun manager(c: Context) = c.getSystemService(NotificationManager::class.java)

    fun channels(c: Context) = KINDS.forEach { k ->
        manager(c).createNotificationChannel(NotificationChannel("notes-${k.id}", c.getString(k.name), NotificationManager.IMPORTANCE_HIGH).apply { enableVibration(true); vibrationPattern = k.rhythm })
    }
    fun allowed(c: Context) = manager(c).areNotificationsEnabled()

    /** The page a notification opens: a place in Nexo, never another address. */
    fun path(url: String?): String = url?.takeIf { it.startsWith("#/") } ?: ""

    fun show(c: Context, d: Map<String, String>) {
        val kind = d["pattern"]?.takeIf { p -> KINDS.any { it.id == p } } ?: "gentle"
        val body = d["body"].orEmpty()
        val tag = d["tag"]?.ifBlank { null } ?: "note-${d["title"]}-$body".hashCode().toString()
        manager(c).notify(tag, 11, Notification.Builder(c, "notes-$kind").setSmallIcon(R.drawable.badge).setColor(c.getColor(R.color.accent))
            .setContentTitle(d["title"]).setContentText(body).setStyle(Notification.BigTextStyle().bigText(body))
            .setContentIntent(open(c, path(d["url"]))).setAutoCancel(true).setShowWhen(true).build())
    }
}
