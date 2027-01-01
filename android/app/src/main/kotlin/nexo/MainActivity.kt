package nexo

import android.app.Activity
import android.content.pm.ShortcutManager
import android.net.Uri
import android.os.Bundle
import androidx.browser.customtabs.CustomTabsCallback
import com.google.androidbrowserhelper.trusted.LauncherActivity
import com.google.androidbrowserhelper.trusted.SessionStore
import com.google.androidbrowserhelper.trusted.SharedPreferencesTokenStore
import com.google.androidbrowserhelper.trusted.TwaLauncher
import kotlinx.coroutines.launch

private const val CHROME = "com.android.chrome"

/**
 * Nexo: the web app, full screen, drawn by Chrome with the sign-in and offline data it already holds. Chrome allows that because
 * eduardob999.github.io/.well-known/assetlinks.json names this app. The home screen icon points at this class, so its name stays.
 */
class MainActivity : LauncherActivity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        // The library puts "Site settings" on the icon's menu, where it takes the place of one of ours.
        runCatching { getSystemService(ShortcutManager::class.java).removeAllDynamicShortcuts() }
        scope.launch { Store.register(applicationContext) }
        Update.check(applicationContext)
    }
    /** The icon also says which version this is, so Nexo can tell him when a newer one is out. Links are left as they are. */
    override fun getLaunchingUrl(): Uri = super.getLaunchingUrl().let { u -> if (u.toString() == SITE) Uri.parse("$SITE?app=${BuildConfig.VERSION_CODE}") else u }

    /** Chrome, even when another browser is the default one: his sign-in is there. */
    override fun createTwaLauncher(): TwaLauncher {
        val chrome = runCatching { packageManager.getApplicationInfo(CHROME, 0).enabled }.getOrDefault(false)
        return if (chrome) TwaLauncher(this, CHROME, SessionStore.makeSessionId(taskId), SharedPreferencesTokenStore(this)) else super.createTwaLauncher()
    }
    /** The usual one closes the app when a page answers with an error. Nexo shows its own message instead. */
    override fun getCustomTabsCallback() = CustomTabsCallback()
}

/** The long-press shortcuts. The system clears the task a shortcut opens, so they open this one, which hands over to Nexo as it is. */
class GoActivity : Activity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        startActivity(page(this, intent.getStringExtra("path") ?: ""))
        finish()
    }
}
