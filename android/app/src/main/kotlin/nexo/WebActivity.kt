package nexo

import android.app.Activity
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Message
import android.os.Parcel
import android.view.Gravity
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.ProgressBar
import android.widget.TextView
import android.window.OnBackInvokedDispatcher

/** One page. The view is made when the page is first shown, so pages kept from last time cost nothing until then. */
class Tab(val id: Int, val opener: Tab? = null) {
    var view: WebView? = null
    var saved: Bundle? = null
    var url = ""
    var title = ""
    var progress = 100
    var loading = false
    var failed: String? = null
}

/**
 * Web pages, drawn by the phone itself. Nexo can read and press here while the screen is in front of him (WebHands.kt), and he
 * sees when it does. nexo://web?url=... opens a page in it.
 */
class WebActivity : Activity() {
    val tabs = mutableListOf<Tab>()
    lateinit var tab: Tab
    private var lastId = 0
    private var nexo: WebNexo? = null
    private val hands = WebHands(this)
    private var full: View? = null                       // a video over everything
    private var fullDone: WebChromeClient.CustomViewCallback? = null
    private var chosen: ValueCallback<Array<Uri>>? = null
    /** The box a page has open, in words. A page with one open answers nothing else. */
    var box: String? = null
    private var boxView: AlertDialog? = null
    private var handed = 0L

    private inline fun <reified T : View> v(id: Int): T = findViewById(id)
    private val prefs get() = getSharedPreferences("nexo", Context.MODE_PRIVATE)
    private val allowed get() = prefs.getBoolean("webNexo", true)

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        draw()
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { back() }
        val kept = b?.getBundle("tabs")
        kept?.getParcelableArrayList("all", Bundle::class.java)?.forEach { t ->
            tabs += Tab(t.getInt("id")).apply { url = t.getString("url", ""); title = t.getString("title", ""); saved = t.getBundle("state") }
        }
        lastId = tabs.maxOfOrNull { it.id } ?: 0
        if (tabs.isEmpty()) tabs += Tab(++lastId)
        show(tabs.firstOrNull { it.id == kept?.getInt("on") } ?: tabs.last())
        if (b == null) asked(intent)
    }
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); asked(i) }

    /** nexo://web?url=...: any app or page can send one, so it is an address to visit and nothing else. */
    private fun asked(i: Intent?) {
        val u = i?.data?.takeIf { i.action == Intent.ACTION_VIEW && it.scheme == "nexo" && it.isHierarchical }?.getQueryParameter("url") ?: return
        if (!isWeb(u) || hostOf(u).isEmpty()) return
        closeSheet()
        val there = tabs.firstOrNull { it.url == u }
        if (there != null) return show(there)
        if (tab.url.isNotEmpty() && newTab() == null) return
        load(u)
    }

    override fun onStart() { super.onStart(); tab.view?.onResume(); listen() }
    override fun onStop() { super.onStop(); nexo?.stop(); nexo = null; hands.leave(); tab.view?.onPause(); CookieManager.getInstance().flush() }
    override fun onDestroy() { super.onDestroy(); chosen?.onReceiveValue(null); boxView?.dismiss(); tabs.forEach { it.view?.destroy() } }
    override fun onSaveInstanceState(out: Bundle) {
        super.onSaveInstanceState(out)
        var room = 300_000                                 // the system takes about 1 MB for everything
        val all = ArrayList(tabs.sortedByDescending { it === tab }.map { t ->
            val s = t.view?.let { w -> Bundle().also { w.saveState(it) } } ?: t.saved
            val size = s?.let { Parcel.obtain().run { writeBundle(it); dataSize().also { recycle() } } } ?: 0
            Bundle().apply { putInt("id", t.id); putString("url", t.url.take(4000)); putString("title", t.title); if (size in 1..room) { room -= size; putBundle("state", s) } }
        }.sortedBy { it.getInt("id") })
        out.putBundle("tabs", Bundle().apply { putParcelableArrayList("all", all); putInt("on", tab.id) })
    }
    /** Turning the phone or changing the theme keeps the pages; only what is around them is drawn again. */
    override fun onConfigurationChanged(c: Configuration) {
        super.onConfigurationChanged(c)
        if (full != null) return
        val words = v<EditText>(R.id.address).run { onFocusChangeListener = null; if (hasFocus()) text.toString() else null }   // it hears of focus while the old views go
        v<ViewGroup>(R.id.page).removeAllViews()
        draw(); show(tab); hands.redraw()
        if (words != null) v<EditText>(R.id.address).run { requestFocus(); setText(words); setSelection(words.length) }
    }

    // ---- Nexo

    fun listen() {
        nexo?.stop()
        nexo = Store.uid?.let { u -> WebNexo(u, !allowed) { c, wait -> hands.act(c, wait) }.also { it.start() } }
    }
    fun allowNexo(on: Boolean) { prefs.edit().putBoolean("webNexo", on).apply(); listen(); if (!on) { hands.leave(); say(getString(R.string.web_nexo_off)) } }

    // ---- what is around the page

    private fun draw() {
        setContentView(R.layout.web)
        val light = if (resources.getBoolean(R.bool.light)) WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS else 0
        window.insetsController?.setSystemBarsAppearance(light, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS)
        window.setBackgroundDrawableResource(R.color.page)
        v<View>(R.id.root).setOnApplyWindowInsetsListener { _, i ->
            val s = i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
            val keys = i.getInsets(WindowInsets.Type.ime()).bottom
            v<View>(R.id.screen).setPadding(s.left, s.top, s.right, maxOf(s.bottom, keys))
            v<View>(R.id.sheetBody).setPadding(s.left, 0, s.right, s.bottom)
            v<View>(R.id.bar).visibility = if (keys > s.bottom) View.GONE else View.VISIBLE
            WindowInsets.CONSUMED
        }
        v<EditText>(R.id.address).run {
            setOnEditorActionListener { _, _, e -> if (e == null || e.action == KeyEvent.ACTION_DOWN) go(); true }
            setOnFocusChangeListener { _, on -> if (on) { setText(tab.url); post { selectAll() } } else around() }
        }
        v<View>(R.id.reload).setOnClickListener { if (tab.loading) tab.view?.stopLoading() else again() }
        v<View>(R.id.again).setOnClickListener { again() }
        v<View>(R.id.back).setOnClickListener { if (tab.view?.canGoBack() == true) tab.view?.goBack() else tab.opener?.let { close(tab) } }
        v<View>(R.id.forward).setOnClickListener { tab.view?.goForward() }
        v<View>(R.id.tabs).setOnClickListener { sheet() }
        v<View>(R.id.more).setOnClickListener { menu(it) }
        v<View>(R.id.sheet).setOnClickListener { closeSheet() }
        v<View>(R.id.newTab).setOnClickListener { closeSheet(); if (newTab() != null) typeHere() }
    }

    /** The bar, the line and the messages, as they are for the page in front. */
    fun around() {
        val t = tab; val w = t.view
        v<EditText>(R.id.address).run { if (!hasFocus()) setText(hostOf(t.url).ifEmpty { t.url }) }
        v<View>(R.id.unsafe).visibility = if (t.url.startsWith("http://", true)) View.VISIBLE else View.GONE
        v<ImageView>(R.id.reload).run { setImageResource(if (t.loading) R.drawable.web_close else R.drawable.web_reload); contentDescription = getString(if (t.loading) R.string.web_stop else R.string.web_reload); visibility = if (t.url.isEmpty()) View.GONE else View.VISIBLE }
        v<ProgressBar>(R.id.progress).run { visibility = if (t.loading) View.VISIBLE else View.GONE; progress = maxOf(8, t.progress) }
        for ((id, on) in listOf(R.id.back to (w?.canGoBack() == true || t.opener in tabs), R.id.forward to (w?.canGoForward() == true))) v<View>(id).run { isEnabled = on; alpha = if (on) 1f else .35f }
        v<TextView>(R.id.count).text = tabs.size.toString()
        v<View>(R.id.tabs).contentDescription = "${getString(R.string.web_tabs)}, ${tabs.size}"
        v<View>(R.id.empty).visibility = if (t.url.isEmpty() && !t.loading) View.VISIBLE else View.GONE
        v<View>(R.id.failed).visibility = if (t.failed != null) View.VISIBLE else View.GONE
        v<TextView>(R.id.failedText).text = t.failed
    }

    private val hush = Runnable { v<View>(R.id.note).visibility = View.GONE }
    /** One line over the page, with at most one thing to do. */
    fun say(text: String, todo: Int = 0, seconds: Int = 8, act: () -> Unit = {}) {
        v<TextView>(R.id.noteText).text = text
        v<TextView>(R.id.noteDo).run { if (todo == 0) setText(R.string.ok) else setText(todo); setOnClickListener { hush.run(); act() } }
        v<View>(R.id.note).run { visibility = View.VISIBLE; removeCallbacks(hush); postDelayed(hush, seconds * 1000L) }
    }

    private fun typeHere() { v<EditText>(R.id.address).run { requestFocus(); post { getSystemService(InputMethodManager::class.java).showSoftInput(this, 0) } } }
    private fun keysAway() { v<EditText>(R.id.address).run { clearFocus(); getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(windowToken, 0) } }
    private fun go() { val u = toUrl(v<EditText>(R.id.address).text.toString()) ?: return; keysAway(); load(u); tab.view?.requestFocus() }

    private fun menu(at: View) {
        val web = isWeb(tab.url)
        PopupMenu(this, at, Gravity.END).run {
            fun row(text: Int, on: Boolean = true, act: () -> Unit) = menu.add(text).setEnabled(on).setOnMenuItemClickListener { act(); true }
            row(R.string.web_new) { if (newTab() != null) typeHere() }
            row(R.string.web_chrome, web) { chrome(tab.url) }
            row(R.string.web_share, web) { share(tab.url) }
            row(R.string.web_copy, web) { copy(tab.url) }
            if (Store.uid == null) row(R.string.web_nexo_out) { startActivity(Intent(this@WebActivity, SetupActivity::class.java)) }
            else row(R.string.web_nexo) { allowNexo(!allowed) }.setCheckable(true).setChecked(allowed)
            show()
        }
    }
    private fun share(url: String) = startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, url), null))
    private fun copy(url: String) = getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("", url))

    // ---- tabs

    private fun sheet() {
        val list = v<LinearLayout>(R.id.list)
        list.removeAllViews()
        for (t in tabs) list.addView(LayoutInflater.from(this).inflate(R.layout.web_tab, list, false).apply {
            findViewById<TextView>(R.id.title).run { text = t.title.ifBlank { hostOf(t.url).ifEmpty { getString(R.string.web_tab_empty) } }; if (t === tab) setTextColor(getColor(R.color.accent)) }
            findViewById<TextView>(R.id.line).run { text = hostOf(t.url); visibility = if (text.isEmpty()) View.GONE else View.VISIBLE }
            setOnClickListener { closeSheet(); show(t) }
            findViewById<View>(R.id.close).setOnClickListener { close(t); if (v<View>(R.id.sheet).visibility == View.VISIBLE) sheet() }
        })
        keysAway()
        v<View>(R.id.sheet).visibility = View.VISIBLE
    }
    private fun closeSheet() { v<View>(R.id.sheet).visibility = View.GONE }

    fun newTab(opener: Tab? = null): Tab? {
        if (tabs.size >= MOST) { say(getString(R.string.web_no_tabs, tabs.size)); return null }
        return Tab(++lastId, opener).also { tabs += it; show(it) }
    }
    fun show(t: Tab) {
        if (::tab.isInitialized && tab !== t) { tab.view?.onPause(); v<ViewGroup>(R.id.page).removeAllViews() }
        tab = t
        val w = t.view ?: view(t).also { t.view = it; val s = t.saved; t.saved = null; if (s != null && it.restoreState(s) != null) Unit else if (isWeb(t.url)) it.loadUrl(t.url) }
        w.onResume()
        w.visibility = if (t.url.isEmpty() && !t.loading) View.INVISIBLE else View.VISIBLE
        if (w.parent == null) v<ViewGroup>(R.id.page).addView(w, FrameLayout.LayoutParams(-1, -1))
        if (!w.requestFocus()) v<View>(R.id.page).requestFocus()       // or the address takes it, and Back only leaves the address
        around()
    }
    fun close(t: Tab) {
        val at = tabs.indexOf(t)
        if (at < 0) return
        tabs.remove(t)
        if (tabs.isEmpty()) tabs += Tab(++lastId)
        if (t === tab) show(t.opener?.takeIf { it in tabs } ?: tabs[minOf(at, tabs.size - 1)]) else around()
        t.view?.run { (parent as? ViewGroup)?.removeView(this); destroy() }
        t.view = null
    }
    fun load(url: String) {
        if (isGoogleSignIn(url)) return google(tab, url)
        tab.url = url; tab.failed = null
        cookies(tab.view!!, url)
        tab.view!!.visibility = View.VISIBLE
        tab.view!!.loadUrl(url)
        around()
    }
    private fun again() { tab.failed = null; val w = tab.view ?: return show(tab); if (isWeb(w.url)) w.reload() else if (isWeb(tab.url)) w.loadUrl(tab.url); around() }

    fun back() {
        val w = tab.view
        when {
            full != null -> endFull()
            v<View>(R.id.sheet).visibility == View.VISIBLE -> closeSheet()
            v<View>(R.id.address).hasFocus() -> keysAway()
            w?.canGoBack() == true -> w.goBack()
            tab.opener in tabs -> close(tab)
            else -> moveTaskToBack(true)                       // the pages stay for next time
        }
    }
    @Deprecated("Android 12") override fun onBackPressed() = back()

    // ---- leaving for other apps

    fun chrome(url: String) {
        val i = Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { startActivity(i.setPackage("com.android.chrome")) } catch (_: ActivityNotFoundException) {
            try { startActivity(i.setPackage(null)) } catch (_: ActivityNotFoundException) { say(getString(R.string.web_no_app)) }
        }
    }
    /** Google's sign-in goes to Chrome. When another site asked for it, the site goes too: the answer comes back to the site. */
    private fun google(t: Tab, url: String) {
        val site = listOfNotNull(t.url, t.opener?.url).firstOrNull { isWeb(it) && !isGoogleSignIn(it) }
        val whole = site != null && isGoogleForSite(url)
        val to = if (whole) site!! else url
        if (t.url.isEmpty() && t.opener in tabs) t.view?.post { close(t) }
        if (hands.busy || nexo == null && !hasWindowFocus()) return say(getString(R.string.web_google_ask), R.string.web_chrome, 60) { chrome(to) }
        if (System.currentTimeMillis() - handed < 3000) return   // a page that tries again and again
        handed = System.currentTimeMillis()
        say(if (whole) getString(R.string.web_google_site, hostOf(site)) else getString(R.string.web_google), seconds = 60)
        chrome(to)
    }
    private fun other(url: String, by: Boolean): Boolean {
        val i = when (linkOf(url)) {
            Link.PAGE -> return false
            Link.NO -> return true
            Link.MAIL -> Intent(Intent.ACTION_SENDTO, Uri.parse(url))
            Link.CALL -> Intent(Intent.ACTION_DIAL, Uri.parse(url))
            Link.APP -> Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE)
            Link.INTENT -> (runCatching { Intent.parseUri(url, Intent.URI_INTENT_SCHEME) }.getOrNull() ?: return true).apply {
                // only what a page may ask of any app: no named screen, no rights to files
                component = null; selector = null; clipData = null; addCategory(Intent.CATEGORY_BROWSABLE)
                if (data != null && linkOf(data.toString()) == Link.NO) return true
            }
        }
        val instead = i.getStringExtra("browser_fallback_url")?.takeIf { isWeb(it) }
        i.flags = Intent.FLAG_ACTIVITY_NEW_TASK
        fun start() { try { startActivity(i) } catch (_: Exception) { if (instead != null) load(instead) else say(getString(R.string.web_no_app)) } }
        if (by && !hands.busy) start() else say(getString(R.string.web_other_app), R.string.open) { start() }
        return true
    }

    // ---- one page's view

    /** Other sites inside a page keep cookies only while the page is a sign-in, where some need them. */
    private fun cookies(w: WebView, url: String) = CookieManager.getInstance().setAcceptThirdPartyCookies(w, isLogin(url))

    private fun view(t: Tab) = WebView(this).apply {
        settings.run {
            javaScriptEnabled = true; domStorageEnabled = true
            useWideViewPort = true; loadWithOverviewMode = true; setSupportZoom(true); builtInZoomControls = true; displayZoomControls = false
            setSupportMultipleWindows(true); mediaPlaybackRequiresUserGesture = true
            allowFileAccess = false; allowContentAccess = false; mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW; safeBrowsingEnabled = true
        }
        setBackgroundColor(getColor(android.R.color.white))
        webViewClient = Pages(t); webChromeClient = Around(t)
        setDownloadListener { url, agent, how, type, _ -> download(t, url, agent, how, type) }
        setOnLongClickListener { press(this) }
    }
    private fun press(w: WebView): Boolean {
        val hit = w.hitTestResult
        val url = hit.extra?.takeIf { hit.type == WebView.HitTestResult.SRC_ANCHOR_TYPE && isWeb(it) } ?: return false
        AlertDialog.Builder(this).setTitle(hostOf(url)).setItems(arrayOf(getString(R.string.web_open_new), getString(R.string.web_chrome), getString(R.string.web_copy), getString(R.string.web_share))) { _, i ->
            when (i) { 0 -> { val from = tab; if (newTab(from) != null) load(url) }; 1 -> chrome(url); 2 -> copy(url); 3 -> share(url) }
        }.show()
        return true
    }
    private fun download(t: Tab, url: String, agent: String?, how: String?, type: String?) {
        if (t.url.isEmpty() && t.opener in tabs) t.view?.post { close(t) }        // a tab opened only for the file
        if (!isWeb(url)) return say(getString(R.string.web_download_no), R.string.web_chrome) { chrome(tab.url) }
        val name = URLUtil.guessFileName(url, how, type)
        val r = DownloadManager.Request(Uri.parse(url)).setTitle(name).setMimeType(type).addRequestHeader("User-Agent", agent)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED).setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
        CookieManager.getInstance().getCookie(url)?.let { r.addRequestHeader("Cookie", it) }
        try { getSystemService(DownloadManager::class.java).enqueue(r); say(getString(R.string.web_download, name)) } catch (_: Exception) { say(getString(R.string.web_download_no), R.string.web_chrome) { chrome(tab.url) } }
    }

    private inner class Pages(val t: Tab) : WebViewClient() {
        override fun shouldOverrideUrlLoading(w: WebView, r: WebResourceRequest): Boolean {
            val u = r.url.toString()
            if (!r.isForMainFrame) return linkOf(u) != Link.PAGE && linkOf(u) != Link.NO
            if (isGoogleSignIn(u)) { google(t, u); return true }
            if (other(u, r.hasGesture())) return true
            cookies(w, u)
            return false
        }
        override fun onPageStarted(w: WebView, url: String, icon: Bitmap?) {
            if (isGoogleSignIn(url)) { w.stopLoading(); google(t, url); return }   // by a form, which is not asked about above
            cookies(w, url)
            t.loading = true; t.progress = 0; t.failed = null
            if (t === tab) { w.visibility = View.VISIBLE; around() }
        }
        /** The address changes when the new page is there, not when it is asked for, so no page stands under another's name. */
        override fun doUpdateVisitedHistory(w: WebView, url: String, again: Boolean) { if (isWeb(url)) t.url = url; if (t === tab) around() }
        override fun onPageFinished(w: WebView, url: String) { t.loading = false; t.title = w.title.orEmpty(); if (t === tab) around() }
        override fun onReceivedError(w: WebView, r: WebResourceRequest, e: WebResourceError) { if (r.isForMainFrame) fail(r.url.toString(), e.description.toString()) }
        override fun onReceivedSslError(w: WebView, h: SslErrorHandler, e: SslError) { h.cancel(); if (hostOf(e.url) == hostOf(w.url) || w.url == null || w.url == "about:blank") fail(e.url, getString(R.string.web_cert)) }
        private fun fail(url: String, why: String) { t.url = url; t.failed = getString(R.string.web_failed, hostOf(url), why); t.loading = false; if (t === tab) around() }
        override fun onRenderProcessGone(w: WebView, d: RenderProcessGoneDetail): Boolean {
            (w.parent as? ViewGroup)?.removeView(w); w.destroy()
            t.view = null; t.loading = false; t.failed = getString(R.string.web_crashed)
            if (t === tab) around()
            return true
        }
    }

    private inner class Around(val t: Tab) : WebChromeClient() {
        override fun onProgressChanged(w: WebView, p: Int) { t.progress = p; if (t === tab) around() }
        override fun onReceivedTitle(w: WebView, title: String?) { t.title = title.orEmpty() }
        override fun onCreateWindow(w: WebView, dialog: Boolean, by: Boolean, m: Message): Boolean {
            if (!by) return false                                // a window nobody asked for
            val n = newTab(t) ?: return false
            n.view!!.visibility = View.VISIBLE
            (m.obj as WebView.WebViewTransport).webView = n.view
            m.sendToTarget()
            return true
        }
        override fun onCloseWindow(w: WebView) { if (t.opener != null) close(t) }

        override fun onShowFileChooser(w: WebView, done: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
            chosen?.onReceiveValue(null); chosen = null
            if (hands.busy) { done.onReceiveValue(null); return true }     // files are his to choose
            chosen = done
            val i = p.createIntent().putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
            try { startActivityForResult(i, FILE) } catch (_: ActivityNotFoundException) { chosen = null; done.onReceiveValue(null); say(getString(R.string.web_no_files)) }
            return true
        }

        override fun onShowCustomView(v: View, done: CustomViewCallback) {
            if (full != null) return done.onCustomViewHidden()
            full = v; fullDone = done
            v.setBackgroundColor(0xFF000000.toInt()); v.keepScreenOn = true
            (window.decorView as ViewGroup).addView(v, FrameLayout.LayoutParams(-1, -1))
            window.insetsController?.run { systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE; hide(WindowInsets.Type.systemBars()) }
        }
        override fun onHideCustomView() = endFull()

        override fun onJsAlert(w: WebView, url: String?, m: String?, r: JsResult) = ask(url, m, r) { setPositiveButton(R.string.ok) { _, _ -> r.confirm() } }
        override fun onJsConfirm(w: WebView, url: String?, m: String?, r: JsResult) = ask(url, m, r) { setPositiveButton(R.string.ok) { _, _ -> r.confirm() }; setNegativeButton(R.string.cancel) { _, _ -> r.cancel() } }
        override fun onJsPrompt(w: WebView, url: String?, m: String?, before: String?, r: JsPromptResult) = ask(url, m, r) {
            val f = EditText(this@WebActivity).apply { setText(before) }
            val pad = (20 * resources.displayMetrics.density).toInt()
            setView(FrameLayout(this@WebActivity).apply { setPadding(pad, 0, pad, 0); addView(f) })
            setPositiveButton(R.string.ok) { _, _ -> r.confirm(f.text.toString()) }; setNegativeButton(R.string.cancel) { _, _ -> r.cancel() }
        }
        override fun onJsBeforeUnload(w: WebView, url: String?, m: String?, r: JsResult) = ask(null, getString(R.string.web_leave_line), r) {
            setTitle(R.string.web_leave); setPositiveButton(R.string.web_leave_do) { _, _ -> r.confirm() }; setNegativeButton(R.string.web_stay) { _, _ -> r.cancel() }
        }
        /** A box the page opened. The page stands still until he answers it. */
        private fun ask(url: String?, m: String?, r: JsResult, more: AlertDialog.Builder.() -> Unit): Boolean {
            if (isFinishing || t !== tab) { r.cancel(); return true }    // a page behind another does not speak over it
            box = m.orEmpty().take(500)
            hands.boxed()
            boxView = AlertDialog.Builder(this@WebActivity).setTitle(getString(R.string.web_says, hostOf(url))).setMessage(m.orEmpty().take(2000)).setOnCancelListener { r.cancel() }.setOnDismissListener { box = null; boxView = null }.apply(more).show()
            return true
        }
    }

    private fun endFull() {
        val f = full ?: return
        full = null
        (f.parent as? ViewGroup)?.removeView(f)
        window.insetsController?.show(WindowInsets.Type.systemBars())
        fullDone?.onCustomViewHidden(); fullDone = null
        onConfigurationChanged(resources.configuration)               // the phone may have been turned meanwhile
    }
    @Deprecated("the framework's own way for this") override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        if (code != FILE) return
        val many = data?.clipData?.let { c -> Array(c.itemCount) { c.getItemAt(it).uri } }
        chosen?.onReceiveValue(if (result != RESULT_OK) null else many ?: WebChromeClient.FileChooserParams.parseResult(result, data)); chosen = null
    }

    companion object { const val MOST = 12; private const val FILE = 7 }
}
