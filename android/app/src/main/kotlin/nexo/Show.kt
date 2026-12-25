package nexo

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.drawable.Icon
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import java.util.concurrent.TimeUnit

const val START = "start"
const val PAUSE = "pause"
const val RESUME = "resume"
const val DONE = "done"
private const val NOTE = 7
private const val PI = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE

fun open(c: Context, path: String): PendingIntent = PendingIntent.getActivity(c, path.hashCode(), page(c, path), PI)
private fun openApp(c: Context) = PendingIntent.getActivity(c, 0, Intent(c, SetupActivity::class.java), PI)
private fun tap(c: Context, what: String, run: String?): PendingIntent =
    PendingIntent.getBroadcast(c, what.hashCode(), Intent(c, TimerActions::class.java).setAction(what).putExtra("run", run), PI)

/** Start, Pause, Resume and Done, from the widget and the notification. */
class TimerActions : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val done = goAsync()
        scope.launch {
            try { Store.act(c, i.action ?: return@launch, i.getStringExtra("run")); Show.all(c, false); Sync.now(c) } finally { done.finish() }
        }
    }
}

object Show {
    suspend fun all(c: Context, server: Boolean) {
        val s = Store.screen(c, server)
        note(c, s)
        val m = AppWidgetManager.getInstance(c)
        fun put(w: Class<*>, v: () -> RemoteViews) { val n = ComponentName(c, w); if (m.getAppWidgetIds(n).isNotEmpty()) m.updateAppWidget(n, v()) }
        put(TimerWidget::class.java) { timer(c, s) }
        val rows = Store.next(server)
        put(NextWidget::class.java) { next(c, s is Screen.SignedOut, rows) }
        put(ButtonsWidget::class.java) { buttons(c) }
    }

    fun name(c: Context, s: Screen.Running) = s.name.ifBlank { c.getString(R.string.chore) }
    private fun line(c: Context, s: Screen.Running, now: Long): String = when {
        s.long -> c.getString(R.string.long_run, span(s.run.elapsed(now) / MIN))
        s.run.pausedAt != null -> c.getString(R.string.paused)
        s.usual != null -> c.getString(R.string.usual, span(s.usual.toLong()))
        else -> ""
    }

    private fun note(c: Context, s: Screen) {
        val nm = c.getSystemService(NotificationManager::class.java)
        if (s !is Screen.Running) { nm.cancel(NOTE); return }
        if (c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED && android.os.Build.VERSION.SDK_INT >= 33) return
        val now = System.currentTimeMillis()
        val paused = s.run.pausedAt != null
        fun button(text: Int, i: PendingIntent) = Notification.Action.Builder(null as Icon?, c.getString(text), i).build()
        val b = Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.badge).setColor(c.getColor(R.color.accent))
            .setContentTitle(name(c, s)).setContentText(line(c, s, now).ifBlank { null })
            .setOngoing(true).setOnlyAlertOnce(true).setCategory(Notification.CATEGORY_STOPWATCH).setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(open(c, "#/kaji"))
            .addAction(if (paused) button(R.string.resume, tap(c, RESUME, s.run.id)) else button(R.string.pause, tap(c, PAUSE, s.run.id)))
            .addAction(button(R.string.done, if (s.here) tap(c, DONE, s.run.id) else open(c, "#/kaji")))
        if (paused) b.setSubText(clock(s.run.elapsed(now))).setShowWhen(false) else b.setWhen(s.run.startedAt).setShowWhen(true).setUsesChronometer(true)
        b.addExtras(Bundle().apply { putBoolean("android.requestPromotedOngoing", true) })          // Android 16: the time in the status bar and on the lock screen
        nm.notify(NOTE, b.build())
    }

    fun timer(c: Context, s: Screen): RemoteViews = RemoteViews(c.packageName, R.layout.widget_timer).apply {
        val run = (s as? Screen.Running)?.run
        val now = System.currentTimeMillis()
        val paused = run?.pausedAt != null
        setViewVisibility(R.id.clock, if (run != null) View.VISIBLE else View.GONE)
        setViewVisibility(R.id.second, if (run != null) View.VISIBLE else View.GONE)
        setOnClickPendingIntent(R.id.root, if (s is Screen.SignedOut) openApp(c) else open(c, "#/kaji"))
        when (s) {
            is Screen.SignedOut -> { text(c, R.string.signed_out_title, R.string.signed_out); main(c, R.string.sign_in, openApp(c)) }
            is Screen.Idle -> {
                setTextViewText(R.id.title, if (s.next != null) s.name else c.getString(R.string.none_left))
                setTextViewText(R.id.line, if (s.next != null) c.getString(R.string.planned, s.at) else c.getString(R.string.none_left_line))
                if (s.next != null) main(c, R.string.start, tap(c, START, null)) else main(c, R.string.open_kaji, open(c, "#/kaji"))
            }
            is Screen.Running -> {
                setTextViewText(R.id.title, name(c, s)); setTextViewText(R.id.line, line(c, s, now))
                val base = SystemClock.elapsedRealtime() - s.run.elapsed(now)
                setChronometer(R.id.clock, base, null, !paused)
                if (paused) setTextViewText(R.id.clock, clock(s.run.elapsed(now)))
                setTextViewText(R.id.second, c.getString(if (paused) R.string.resume else R.string.pause))
                setOnClickPendingIntent(R.id.second, tap(c, if (paused) RESUME else PAUSE, s.run.id))
                main(c, R.string.done, if (s.here) tap(c, DONE, s.run.id) else open(c, "#/kaji"))
            }
        }
    }
    private fun RemoteViews.text(c: Context, title: Int, line: Int) { setTextViewText(R.id.title, c.getString(title)); setTextViewText(R.id.line, c.getString(line)) }
    private fun RemoteViews.main(c: Context, t: Int, i: PendingIntent) { setTextViewText(R.id.main, c.getString(t)); setOnClickPendingIntent(R.id.main, i) }

    private val ROWS = listOf(listOf(R.id.row1, R.id.time1, R.id.title1, R.id.sub1), listOf(R.id.row2, R.id.time2, R.id.title2, R.id.sub2), listOf(R.id.row3, R.id.time3, R.id.title3, R.id.sub3))
    private fun next(c: Context, out: Boolean, rows: List<NextRow>): RemoteViews = RemoteViews(c.packageName, R.layout.widget_next).apply {
        setOnClickPendingIntent(R.id.root, if (out) openApp(c) else open(c, ""))
        setViewVisibility(R.id.empty, if (rows.isEmpty()) View.VISIBLE else View.GONE)
        setTextViewText(R.id.empty, c.getString(if (out) R.string.signed_out else R.string.nothing_next))
        ROWS.forEachIndexed { n, (row, time, title, sub) ->
            val r = rows.getOrNull(n)
            setViewVisibility(row, if (r == null) View.GONE else View.VISIBLE)
            if (r == null) return@forEachIndexed
            setTextViewText(time, r.time); setTextViewText(title, r.title); setTextViewText(sub, r.sub)
            setViewVisibility(sub, if (r.sub.isBlank()) View.GONE else View.VISIBLE)
            setOnClickPendingIntent(row, open(c, "#/card/${r.id}"))
        }
    }
    private fun buttons(c: Context): RemoteViews = RemoteViews(c.packageName, R.layout.widget_buttons).apply {
        setOnClickPendingIntent(R.id.card, open(c, "?add=1")); setOnClickPendingIntent(R.id.voice, open(c, "?add=voice")); setOnClickPendingIntent(R.id.today, open(c, ""))
    }
}

open class Widget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
        val done = goAsync()
        scope.launch { try { Show.all(c, false); Sync.now(c) } finally { done.finish() } }
    }
}
class TimerWidget : Widget()
class NextWidget : Widget()
class ButtonsWidget : Widget()

/** Sends what is waiting, asks the server what holds, and shows it. */
class Sync(c: Context, p: WorkerParameters) : CoroutineWorker(c, p) {
    override suspend fun doWork(): Result { Store.sent(); Store.register(applicationContext); Show.all(applicationContext, true); return Result.success() }
    companion object {
        private val net = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        fun now(c: Context) { WorkManager.getInstance(c).enqueueUniqueWork("now", ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<Sync>().setConstraints(net).build()) }
        /** For when the PC, which says at once that something changed, is off. */
        fun every(c: Context) { WorkManager.getInstance(c).enqueueUniquePeriodicWork("every", ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequestBuilder<Sync>(30, TimeUnit.MINUTES).setConstraints(net).build()) }
    }
}

/** "Something changed", with nothing in it: the phone then reads it from Firestore itself. Or a notification, or an alarm to ring or to end. */
class Push : FirebaseMessagingService() {
    override fun onMessageReceived(m: RemoteMessage) {
        val d = m.data
        when (d["alarm"]) {
            "ring" -> Alarm.ring(applicationContext, d["title"] ?: "Nexo", d["body"] ?: "", d["url"]?.takeIf { it.startsWith("#/") } ?: "")
            "stop" -> Alarm.stop(applicationContext)
            null -> if (d["title"] != null) Notes.show(applicationContext, d) else runBlocking { Show.all(applicationContext, true) }
            else -> runBlocking { Show.all(applicationContext, true) }
        }
    }
    override fun onNewToken(token: String) { runBlocking { Store.register(applicationContext) } }
}
