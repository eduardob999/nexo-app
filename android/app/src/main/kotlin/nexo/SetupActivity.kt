package nexo

import android.Manifest
import android.app.Activity
import android.app.role.RoleManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.Switch
import android.widget.TextView
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext

/** Phone settings: sign in, allow notifications, make the side button open Nexo, put the widgets on the home screen. nexo://setup opens it. */
class SetupActivity : Activity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        setContentView(R.layout.main)
        findViewById<View>(R.id.open).setOnClickListener { startActivity(page(this)) }
        step(R.id.sign, R.string.step_sign) { signIn() }
        step(R.id.notify, R.string.step_notify) {
            if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
            if (asked) startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
            asked = true
        }
        step(R.id.web, R.string.step_web) { startActivity(Intent(this, WebActivity::class.java)) }
        step(R.id.side, R.string.step_side) { startActivity(Intent(Settings.ACTION_VOICE_INPUT_SETTINGS)) }
        step(R.id.addTimer, R.string.step_timer) { pin(TimerWidget::class.java) }
        step(R.id.addNext, R.string.step_next) { pin(NextWidget::class.java) }
        step(R.id.addButtons, R.string.step_buttons) { pin(ButtonsWidget::class.java) }
        step(R.id.alarm, R.string.step_alarm) { if (!Alarm.allowed(this)) findViewById<View>(R.id.notify).performClick() else Alarm.ring(this, getString(R.string.alarm_try), getString(R.string.alarm_try_line), "", 15_000) }
        findViewById<View>(R.id.version).run {
            findViewById<TextView>(R.id.text).text = getString(R.string.version, BuildConfig.VERSION_NAME)
            findViewById<TextView>(R.id.state).run { setText(R.string.update_now); setTextColor(getColor(R.color.accent)) }
            setOnClickListener { updateNow() }
        }
        findViewById<Switch>(R.id.auto).run { isChecked = Update.auto(context); setOnCheckedChangeListener { _, on -> Update.setAuto(context, on); show() } }
        findViewById<View>(R.id.page).setOnClickListener { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(Update.PAGE))) }
        if (b == null) asksUpdate(intent)
        findViewById<View>(R.id.out).setOnClickListener { scope.launch { Store.signOut(this@SetupActivity); Show.all(this@SetupActivity, false); withContext(Dispatchers.Main) { show() } } }
    }
    private var asked = false
    /** Nexo's own pages send him here with nexo://update. */
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); asksUpdate(i) }
    private fun asksUpdate(i: Intent) { if (i.data?.host == "update") updateNow() }
    private fun updateNow() {
        // Android asks for this once per app. Without it nothing can be installed.
        if (!packageManager.canRequestPackageInstalls()) startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
        else scope.launch { Update.run(applicationContext, true) }
    }
    override fun onStart() { super.onStart(); Update.changed = { runOnUiThread { show() } } }
    override fun onStop() { super.onStop(); Update.changed = null }
    private var error: String? = null

    override fun onResume() { super.onResume(); show(); if (Store.uid != null) scope.launch { Store.register(this@SetupActivity); Show.all(this@SetupActivity, true) } }
    override fun onRequestPermissionsResult(code: Int, p: Array<out String>, r: IntArray) { show(); Sync.now(this); scope.launch { Store.register(this@SetupActivity) } }

    private fun step(id: Int, text: Int, go: () -> Unit) { findViewById<View>(id).run { findViewById<TextView>(R.id.text).setText(text); setOnClickListener { go() } } }
    private fun state(id: Int, ok: Boolean, todo: Int) {
        findViewById<View>(id).run {
            findViewById<TextView>(R.id.state).run { setText(if (ok) R.string.ready else todo); setTextColor(getColor(if (ok) R.color.ok else R.color.accent)) }
        }
    }
    private fun show() {
        val m = AppWidgetManager.getInstance(this)
        fun has(w: Class<*>) = m.getAppWidgetIds(ComponentName(this, w)).isNotEmpty()
        state(R.id.sign, Store.uid != null, R.string.sign_in)
        state(R.id.notify, Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED, R.string.allow)
        state(R.id.side, getSystemService(RoleManager::class.java).isRoleHeld(RoleManager.ROLE_ASSISTANT), R.string.choose)
        state(R.id.addTimer, has(TimerWidget::class.java), R.string.add)
        state(R.id.addNext, has(NextWidget::class.java), R.string.add)
        state(R.id.addButtons, has(ButtonsWidget::class.java), R.string.add)
        findViewById<View>(R.id.alarm).findViewById<TextView>(R.id.state).run { setText(R.string.try_it); setTextColor(getColor(R.color.accent)) }
        findViewById<View>(R.id.web).findViewById<TextView>(R.id.state).run { setText(R.string.open); setTextColor(getColor(R.color.accent)) }
        findViewById<TextView>(R.id.error).run { text = error; visibility = if (error == null) View.GONE else View.VISIBLE }
        findViewById<TextView>(R.id.updateLine).text = Update.line(this) ?: getString(R.string.auto_update_line)
        findViewById<View>(R.id.page).visibility = if (Update.failed(this)) View.VISIBLE else View.GONE
        findViewById<View>(R.id.out).visibility = if (Store.uid == null) View.GONE else View.VISIBLE
    }
    private fun pin(w: Class<*>) { AppWidgetManager.getInstance(this).run { if (isRequestPinAppWidgetSupported) requestPinAppWidget(ComponentName(this@SetupActivity, w), null, null) } }

    private fun signIn() {
        if (Store.uid != null) return
        scope.launch(Dispatchers.Main) {
            error = null
            try {
                val auth = FirebaseAuth.getInstance()
                if (BuildConfig.EMU) auth.signInWithEmailAndPassword("test@example.com", "testtest").await()
                else {
                    val ask = GetCredentialRequest.Builder().addCredentialOption(GetSignInWithGoogleOption.Builder(getString(R.string.default_web_client_id)).build()).build()
                    val got = CredentialManager.create(this@SetupActivity).getCredential(this@SetupActivity, ask).credential
                    auth.signInWithCredential(GoogleAuthProvider.getCredential(GoogleIdTokenCredential.createFrom(got.data).idToken, null)).await()
                }
                scope.launch { Store.register(this@SetupActivity); Show.all(this@SetupActivity, true) }
            } catch (_: GetCredentialCancellationException) {
            } catch (e: Exception) { error = getString(R.string.sign_in_failed, e.message ?: e.javaClass.simpleName) }
            show()
        }
    }
}
