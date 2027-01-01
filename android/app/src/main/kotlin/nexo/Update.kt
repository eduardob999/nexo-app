package nexo

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.media.AudioManager
import android.net.Uri
import android.os.PowerManager
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/**
 * Nexo updates itself from the latest GitHub release: it reads nexo-update.json (version and SHA-256), downloads the APK over
 * https, checks the app, version and signing key, and hands it to Android's installer. By itself it installs only while the
 * screen is off; "Update now" installs at once. Android asks him only when it must (the first time, usually).
 */
object Update {
    private const val RELEASE = "https://github.com/eduardob999/nexo-app/releases/latest/download/"
    const val PAGE = "https://eduardob999.github.io/nexo-app/install.html"
    private const val CHANNEL = "updates"
    private const val NOTE = 9
    private const val BIGGEST = 100L * 1024 * 1024
    private val one = Mutex()
    /** The settings screen, while it is up, to show where things stand. */
    @Volatile var changed: (() -> Unit)? = null
    /** Activities of this app that are showing. Nexo's own pages are Chrome's, which the screen check covers. */
    @Volatile var screens = 0

    private fun prefs(c: Context) = c.getSharedPreferences("update", Context.MODE_PRIVATE)
    fun auto(c: Context) = prefs(c).getBoolean("auto", true)
    fun setAuto(c: Context, on: Boolean) {
        prefs(c).edit().putBoolean("auto", on).apply()
        if (on) check(c) else WorkManager.getInstance(c).cancelUniqueWork("update-install")
    }
    /** One line on how the last try went, or null. `failed` says it did not work, so the install page is offered. */
    fun line(c: Context): String? = prefs(c).getString("line", null)
    fun failed(c: Context) = prefs(c).getBoolean("failed", false)
    private fun say(c: Context, line: String?, failed: Boolean = false) {
        prefs(c).edit().putString("line", line).putBoolean("failed", failed).apply()
        changed?.invoke()
    }

    private val base get() = if (BuildConfig.EMU && BuildConfig.UPDATE_URL.isNotEmpty()) BuildConfig.UPDATE_URL else RELEASE
    private val net = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    /** Once a day, and at each opening. */
    fun every(c: Context) { WorkManager.getInstance(c).enqueueUniquePeriodicWork("update-daily", ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequestBuilder<UpdateCheck>(24, TimeUnit.HOURS).setConstraints(net).build()) }
    fun check(c: Context) { WorkManager.getInstance(c).enqueueUniqueWork("update-check", ExistingWorkPolicy.KEEP, OneTimeWorkRequestBuilder<UpdateCheck>().setConstraints(net).build()) }
    private fun later(c: Context) {
        val idle = Constraints.Builder().setRequiresDeviceIdle(true).build()
        WorkManager.getInstance(c).enqueueUniqueWork("update-install", ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<UpdateIdle>().setConstraints(idle).build())
    }

    /**
     * Looks, downloads and installs. `asked` is "Update now": he is looking at the screen and wants it at once. `idle` is the
     * wait for an idle phone itself, which must not queue another one: on an idle phone that would run again at once, for ever.
     */
    suspend fun run(c: Context, asked: Boolean, idle: Boolean = false) = one.withLock {
        withContext(Dispatchers.IO) {
            if (!asked && !auto(c)) return@withContext
            if (asked) say(c, "Looking for a newer version…")
            try {
                val latest = UpdateCore.latest(String(read("${base}nexo-update.json", 10_000))) ?: throw Refused("The published version file cannot be read.")
                if (latest.code <= BuildConfig.VERSION_CODE) {
                    File(c.filesDir, "update.apk").delete()
                    if (asked || failed(c)) say(c, if (asked) "This is the newest version." else null)
                    return@withContext
                }
                // A version Android already turned down is not tried again by itself.
                if (!asked && latest.code == prefs(c).getInt("refused", 0)) return@withContext
                if (asked) say(c, "Downloading 1.${latest.code}…")
                val apk = fetch(c, latest)
                if (!c.packageManager.canRequestPackageInstalls()) {
                    say(c, "1.${latest.code} is ready. Allow Nexo to install apps once, then press Update now.")
                    if (!asked && prefs(c).getInt("told", 0) != latest.code) { prefs(c).edit().putInt("told", latest.code).apply(); note(c, "Nexo 1.${latest.code} is ready", "Tap to allow it once.", settings(c)) }
                    return@withContext
                }
                if (!asked && !UpdateCore.mayInstallByItself(now(c))) {
                    say(c, "1.${latest.code} is downloaded. It installs when the screen has been off a while.")
                    if (!idle) later(c)
                    return@withContext
                }
                install(c, apk, latest.code, asked)
            } catch (e: Refused) { say(c, e.message, true) } catch (e: Exception) {
                // No signal is not worth a word in the background; the next look is soon enough.
                if (asked) say(c, "Could not get the update: ${e.message ?: e.javaClass.simpleName}", true)
            }
        }
    }

    private class Refused(m: String) : Exception(m)

    private fun open(url: String): HttpURLConnection {
        if (!UpdateCore.https(url) && !BuildConfig.EMU) throw Refused("The update address is not https.")
        val h = URL(url).openConnection() as HttpURLConnection
        h.connectTimeout = 20_000; h.readTimeout = 30_000; h.useCaches = false
        if (h.responseCode != 200) { h.disconnect(); throw java.io.IOException("the release answered ${h.responseCode}") }
        if (!UpdateCore.https(h.url.toString()) && !BuildConfig.EMU) { h.disconnect(); throw Refused("The update address is not https.") }
        return h
    }
    private fun read(url: String, most: Int): ByteArray {
        val h = open(url)
        try { return h.inputStream.use { it.readNBytes(most) } } finally { h.disconnect() }
    }

    private fun sha(f: File): String {
        val d = MessageDigest.getInstance("SHA-256")
        f.inputStream().use { i -> val b = ByteArray(65536); while (true) { val n = i.read(b); if (n < 0) break; d.update(b, 0, n) } }
        return d.digest().joinToString("") { "%02x".format(it) }
    }

    private fun signers(p: PackageInfo?): Set<String> = p?.signingInfo?.apkContentsSigners?.map { it.toCharsString() }?.toSet() ?: emptySet()

    /** The checked APK, from the last time when it is the same one. */
    private fun fetch(c: Context, latest: UpdateCore.Latest): File {
        val apk = File(c.filesDir, "update.apk")
        if (!apk.exists() || sha(apk) != latest.sha256) {
            val part = File(c.filesDir, "update.part")
            val h = open("${base}nexo-controls.apk")
            try {
                h.inputStream.use { i -> part.outputStream().use { o ->
                    val b = ByteArray(65536); var all = 0L
                    while (true) { val n = i.read(b); if (n < 0) break; all += n; if (all > BIGGEST) throw Refused("The download is far too large."); o.write(b, 0, n) }
                } }
            } finally { h.disconnect() }
            if (!part.renameTo(apk)) throw Refused("The download could not be saved.")
        }
        val pm = c.packageManager
        val new = pm.getPackageArchiveInfo(apk.path, PackageManager.GET_SIGNING_CERTIFICATES)
        @Suppress("DEPRECATION") val own = pm.getPackageInfo(c.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        UpdateCore.refuse(latest, own.longVersionCode, c.packageName, signers(own), sha(apk), new?.packageName, new?.longVersionCode ?: 0, signers(new))
            ?.let { apk.delete(); throw Refused(it) }
        return apk
    }

    private fun now(c: Context): UpdateCore.Now {
        val audio = c.getSystemService(AudioManager::class.java)
        val timer = runCatching { kotlinx.coroutines.runBlocking { Store.screen(c, false) }.let { it is Screen.Running && !it.long && it.run.pausedAt == null } }.getOrDefault(false)
        return UpdateCore.Now(
            screenOn = c.getSystemService(PowerManager::class.java).isInteractive, ownScreen = screens > 0,
            sound = audio.isMusicActive || audio.mode != AudioManager.MODE_NORMAL, ringing = Alarm.ringing(c), timer = timer)
    }

    private fun install(c: Context, apk: File, code: Int, asked: Boolean) {
        val installer = c.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(c.packageName)
            setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = installer.createSession(params)
        // The one whose answer counts. An earlier one, still waiting for a yes, is dropped without a word.
        prefs(c).edit().putInt("session", id).commit()
        installer.mySessions.filter { it.sessionId != id }.forEach { runCatching { installer.abandonSession(it.sessionId) } }
        installer.openSession(id).use { s ->
            s.openWrite("nexo.apk", 0, apk.length()).use { o -> apk.inputStream().use { it.copyTo(o) }; s.fsync(o) }
            say(c, "Installing 1.$code…")
            prefs(c).edit().putInt("installing", code).putBoolean("asked", asked).commit()
            val back = Intent(c, UpdateResult::class.java).putExtra("code", code).putExtra("asked", asked)
            // Mutable, because Android writes the outcome into it.
            s.commit(PendingIntent.getBroadcast(c, id, back, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE).intentSender)
        }
    }

    private fun settings(c: Context) = PendingIntent.getActivity(c, 20, Intent(c, SetupActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    private fun now(c: Context, path: String) = PendingIntent.getActivity(c, 21, Intent(Intent.ACTION_VIEW, Uri.parse(path), c, SetupActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    fun note(c: Context, title: String, text: String, tap: PendingIntent) {
        val nm = c.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, c.getString(R.string.updates), NotificationManager.IMPORTANCE_LOW))
        nm.notify(NOTE, Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.badge).setColor(c.getColor(R.color.accent))
            .setContentTitle(title).setContentText(text).setStyle(Notification.BigTextStyle().bigText(text)).setContentIntent(tap).setAutoCancel(true).build())
    }

    /** What Android answered. */
    fun result(c: Context, i: Intent) {
        if (i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1) != prefs(c).getInt("session", -1)) return
        val code = i.getIntExtra("code", 0)
        val asked = i.getBooleanExtra("asked", false)
        when (val status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_SUCCESS -> Unit   // replaced() says it: this process is usually gone by now.
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                say(c, "Android wants your yes to install 1.$code.")
                @Suppress("DEPRECATION") val ask = i.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (asked && screens > 0 && ask != null) c.startActivity(ask)
                else note(c, "Nexo 1.$code is ready", "Android wants your yes once. Tap to install.", now(c, "nexo://update"))
            }
            else -> {
                val why = i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
                val reason = when (status) {
                    PackageInstaller.STATUS_FAILURE_ABORTED -> "the install was cancelled"
                    PackageInstaller.STATUS_FAILURE_BLOCKED -> "the phone blocked it"
                    PackageInstaller.STATUS_FAILURE_STORAGE -> "there is not enough free space"
                    PackageInstaller.STATUS_FAILURE_CONFLICT -> "it conflicts with the installed app"
                    PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> "this phone cannot run it"
                    PackageInstaller.STATUS_FAILURE_INVALID -> "Android found the file invalid"
                    else -> "Android refused it"
                } + if (why.isNullOrBlank()) "" else " ($why)"
                prefs(c).edit().putInt("refused", code).apply()
                say(c, "1.$code was not installed: $reason.", true)
                if (!asked) note(c, "Nexo did not update", "1.$code was not installed: $reason. Tap to get it from the install page.", PendingIntent.getActivity(c, 22, Intent(Intent.ACTION_VIEW, Uri.parse(PAGE)), PendingIntent.FLAG_IMMUTABLE))
            }
        }
    }

    /** The first run of a new version. */
    fun replaced(c: Context) {
        val p = prefs(c)
        File(c.filesDir, "update.apk").delete()
        if (p.getInt("installing", 0) != BuildConfig.VERSION_CODE) return
        say(c, "Updated to 1.${BuildConfig.VERSION_CODE}.")
        if (p.getBoolean("asked", false)) note(c, "Nexo updated to 1.${BuildConfig.VERSION_CODE}", "Tap to open.", open(c, ""))
        p.edit().remove("installing").remove("asked").remove("refused").apply()
    }
}

class UpdateCheck(c: Context, p: WorkerParameters) : CoroutineWorker(c, p) {
    override suspend fun doWork(): Result { Update.run(applicationContext, false); return Result.success() }
}
/** Waits until the phone is idle, then tries again. */
class UpdateIdle(c: Context, p: WorkerParameters) : CoroutineWorker(c, p) {
    override suspend fun doWork(): Result { Update.run(applicationContext, false, idle = true); return Result.success() }
}
class UpdateResult : BroadcastReceiver() { override fun onReceive(c: Context, i: Intent) = Update.result(c, i) }
