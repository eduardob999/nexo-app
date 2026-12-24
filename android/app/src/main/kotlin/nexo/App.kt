package nexo

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

const val SITE = "https://eduardob999.github.io/nexo-app/"
const val CHANNEL = "timer"
val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        if (BuildConfig.EMU) {
            FirebaseAuth.getInstance().useEmulator("10.0.2.2", 9099)
            FirebaseFirestore.getInstance().useEmulator("10.0.2.2", 8080)
        }
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, getString(R.string.timer), NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
        Alarm.channel(this)
        Sync.every(this)
    }
}

/** A page of Nexo: in the installed web app when there is one, else in the browser. */
fun page(c: Context, path: String = ""): Intent {
    val i = Intent(Intent.ACTION_VIEW, Uri.parse(SITE + path)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    c.packageManager.queryIntentActivities(i, 0).map { it.activityInfo.packageName }.firstOrNull { "webapk" in it }?.let { i.setPackage(it) }
    return i
}
