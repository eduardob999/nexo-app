package nexo

import android.app.Activity
import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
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
        Notes.channels(this)
        Remind.channel(this)
        Sync.every(this)
        Update.every(this)
        registerActivityLifecycleCallbacks(object : ActivityLifecycleCallbacks {
            override fun onActivityStarted(a: Activity) { Update.screens++ }
            override fun onActivityStopped(a: Activity) { Update.screens-- }
            override fun onActivityCreated(a: Activity, b: Bundle?) = Unit
            override fun onActivityResumed(a: Activity) = Unit
            override fun onActivityPaused(a: Activity) = Unit
            override fun onActivitySaveInstanceState(a: Activity, b: Bundle) = Unit
            override fun onActivityDestroyed(a: Activity) = Unit
        })
    }
}

/** A page of Nexo, in this app. */
fun page(c: Context, path: String = ""): Intent =
    Intent(Intent.ACTION_VIEW, Uri.parse(SITE + path), c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
