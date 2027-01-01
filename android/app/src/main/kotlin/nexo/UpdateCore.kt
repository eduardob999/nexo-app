package nexo

/** The rules of the self-update, without Android, so they can be tested. */
object UpdateCore {
    data class Latest(val code: Int, val sha256: String)

    private val CODE = Regex("\"code\"\\s*:\\s*(\\d{1,6})\\s*[,}]")
    private val SHA = Regex("\"sha256\"\\s*:\\s*\"([0-9a-fA-F]{64})\"")

    /** nexo-update.json, published beside the APK: {"code": 8, "sha256": "..."}. */
    fun latest(json: String): Latest? {
        val code = CODE.find(json)?.groupValues?.get(1)?.toInt() ?: return null
        val sha = SHA.find(json)?.groupValues?.get(1) ?: return null
        return Latest(code, sha.lowercase())
    }

    /** What the downloaded file must be, or the reason it is refused. */
    fun refuse(wanted: Latest, installed: Long, ownPackage: String, ownSigners: Set<String>, sha256: String, pkg: String?, code: Long, signers: Set<String>): String? = when {
        sha256.lowercase() != wanted.sha256 -> "The download does not match the published checksum."
        pkg == null -> "The download is not an app Android can read."
        pkg != ownPackage -> "The download is a different app."
        code <= installed -> "The download is not newer than this version."
        signers.isEmpty() || signers != ownSigners -> "The download is signed with a different key."
        else -> null
    }

    data class Now(val screenOn: Boolean, val ownScreen: Boolean, val sound: Boolean, val ringing: Boolean, val timer: Boolean)

    /**
     * An install closes Nexo, so by itself it happens only with the screen off: no talk, no typing and no timer screen can be
     * open then. It also waits for sound, a ringing alarm and a running chore timer.
     */
    fun mayInstallByItself(n: Now) = !n.screenOn && !n.ownScreen && !n.sound && !n.ringing && !n.timer

    fun https(url: String) = url.startsWith("https://")
}
