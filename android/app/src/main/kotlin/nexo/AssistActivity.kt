package nexo

import android.app.Activity
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** What a long press of the side button opens: a sheet over whatever is on screen. */
class AssistActivity : Activity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        setContentView(R.layout.assist)
        window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
        findViewById<View>(R.id.outside).setOnClickListener { finish() }
        fun go(id: Int, path: String) = findViewById<View>(id).setOnClickListener { startActivity(page(this, path)); finish() }
        go(R.id.chat, "#/chat"); go(R.id.voice, "?add=voice"); go(R.id.card, "?add=1"); go(R.id.today, "")
    }
    override fun onResume() { super.onResume(); show(false); show(true) }
    /** The same view as the widget, so the timer is handled in one place. */
    private fun show(server: Boolean) {
        scope.launch {
            val s = Store.screen(this@AssistActivity, server)
            withContext(Dispatchers.Main) {
                if (isDestroyed) return@withContext
                val box = findViewById<FrameLayout>(R.id.timer)
                box.removeAllViews()
                box.addView(Show.timer(this@AssistActivity, s).apply(applicationContext, box))
            }
        }
    }
}
