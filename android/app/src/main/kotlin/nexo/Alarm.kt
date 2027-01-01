package nexo

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.RingtoneManager

/**
 * Rings like the clock's alarm, so it is heard with the phone on silent. Nexo asks for it before a step that runs out in
 * minutes. It goes on until he opens it, presses Stop, or five minutes have passed.
 */
object Alarm {
    const val CHANNEL = "alarm"
    private const val NOTE = 8
    private const val LONGEST = 5 * 60_000L
    private val BUZZ = longArrayOf(0, 700, 400, 700, 400, 700, 1200)

    fun channel(c: Context) {
        val sound = RingtoneManager.getActualDefaultRingtoneUri(c, RingtoneManager.TYPE_ALARM) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
        c.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, c.getString(R.string.alarm), NotificationManager.IMPORTANCE_HIGH).apply {
                setSound(sound, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                enableVibration(true); vibrationPattern = BUZZ; setShowBadge(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            })
    }

    /** Whether an alarm would be heard: he may have turned off the app's notifications or this kind alone. */
    fun allowed(c: Context): Boolean = c.getSystemService(NotificationManager::class.java).run {
        areNotificationsEnabled() && (getNotificationChannel(CHANNEL)?.importance ?: 0) >= NotificationManager.IMPORTANCE_DEFAULT
    }

    fun ring(c: Context, title: String, text: String, path: String, longest: Long = LONGEST) {
        val stop = PendingIntent.getBroadcast(c, NOTE, Intent(c, AlarmStop::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n = Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.badge).setColor(c.getColor(R.color.accent))
            .setContentTitle(title).setContentText(text).setStyle(Notification.BigTextStyle().bigText(text))
            .setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC).setAutoCancel(true).setTimeoutAfter(longest)
            .setContentIntent(open(c, path)).setDeleteIntent(stop)
            .addAction(Notification.Action.Builder(null as Icon?, c.getString(R.string.stop), stop).build())
            .build()
        n.flags = n.flags or Notification.FLAG_INSISTENT          // the sound starts again until the notice is gone
        c.getSystemService(NotificationManager::class.java).notify(NOTE, n)
    }

    fun ringing(c: Context) = c.getSystemService(NotificationManager::class.java).activeNotifications.any { it.id == NOTE }

    fun stop(c: Context) = c.getSystemService(NotificationManager::class.java).cancel(NOTE)
}

class AlarmStop : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) = Alarm.stop(c)
}
