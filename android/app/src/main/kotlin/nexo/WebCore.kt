package nexo

import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.PublicKey
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

// The rules of the Web screen, without a screen, so each can be tested. The PC has the same ones: relaunch/browser_core.py
// and relaunch/phoneweb_core.py. A change to one is made in the other.

// ---- addresses

private val SCHEME = Regex("^([a-zA-Z][a-zA-Z0-9+.\\-]*):(?!\\d)")
private val PLACE = Regex("^(localhost|[^/?#]+\\.[^/?#.\\d][^/?#.]*|\\d+(\\.\\d+){3})(:\\d+)?([/?#].*)?$")

/** What typing in the address bar means: an address, or a search. Null when it is neither. */
fun toUrl(text: String?): String? {
    val t = text.orEmpty().trim()
    if (t.isEmpty()) return null
    SCHEME.find(t)?.let { return if (isWeb(t) && "//" in t) t else null }
    if (t.none { it.isWhitespace() } && PLACE.matches(t)) return (if (Regex("^localhost\\b").containsMatchIn(t)) "http://" else "https://") + t
    return "https://duckduckgo.com/?q=" + quote(t)
}
fun isWeb(url: String?): Boolean = url != null && (url.startsWith("http://", true) || url.startsWith("https://", true))
private fun quote(t: String) = buildString {
    for (b in t.toByteArray()) { val c = (b.toInt() and 255).toChar(); if (c in 'a'..'z' || c in 'A'..'Z' || c in '0'..'9' || c in "_.-~/") append(c) else append("%%%02X".format(b.toInt() and 255)) }
}
/** The host as he should see it: what follows an @ and nothing before it, in small letters. */
fun hostOf(url: String?): String = Regex("^https?://([^/?#\\\\]*)", RegexOption.IGNORE_CASE).find(url.orEmpty())?.groupValues?.get(1)?.substringAfterLast('@')?.replace(Regex(":\\d*$"), "")?.lowercase().orEmpty()
private fun pathOf(url: String) = url.substringAfter("//").let { it.indexOfAny(charArrayOf('/', '?', '#')).let { i -> if (i < 0) "/" else it.substring(i) } }

private val LOGIN_HOST = Regex("^(accounts?|auth\\d*|login\\d*|signin|sso|idp|id|cas|adfs|sts|saml|oauth\\d*)[.-]|(^|\\.)login\\.", RegexOption.IGNORE_CASE)
private val LOGIN_PATH = Regex("log[-_]?in|log[-_]?on|sign[-_]?in|/auth(?!or)|/sso|/idp/|saml|oauth|openid|challenge|two[-_]?factor|2fa|mfa|/otp|verif", RegexOption.IGNORE_CASE)
/** An address that belongs to signing in. Only there may other sites in the page keep cookies. */
fun isLogin(url: String): Boolean = LOGIN_HOST.containsMatchIn(hostOf(url)) || LOGIN_PATH.containsMatchIn(pathOf(url).substringBefore('?').substringBefore('#'))

private val GOOGLE = Regex("^accounts\\.google\\.[a-z.]{2,6}$")
/** Google's sign-in, which it refuses inside another app. Its quiet checks, which show nothing, may go on here. */
fun isGoogleSignIn(url: String): Boolean {
    if (!GOOGLE.matches(hostOf(url))) return false
    val p = pathOf(url)
    return !(Regex("^/(ServiceLogin|CheckCookie|InteractiveLogin)\\?").containsMatchIn(p) && Regex("[?&]passive=(true|1)").containsMatchIn(p)) && !Regex("^/(Logout|accounts/SetSID|SetSID)\\b", RegexOption.IGNORE_CASE).containsMatchIn(p)
}
/** Another site asking Google who he is. The answer goes back to that site, so the whole site has to be in Chrome. */
fun isGoogleForSite(url: String): Boolean = isGoogleSignIn(url) && Regex("/(o/oauth2|gsi|signin/oauth)(/|\\?|$)").containsMatchIn(pathOf(url))

/** Where a link leads that is not a page: another app, or nowhere. */
enum class Link { PAGE, MAIL, CALL, INTENT, APP, NO }
private val NEVER = setOf("file", "content", "javascript", "data", "blob", "about", "chrome", "android.resource", "view-source", "filesystem", "nexo")
fun linkOf(url: String): Link = when (val s = url.substringBefore(':', "").lowercase()) {
    "http", "https" -> Link.PAGE
    "mailto" -> Link.MAIL
    "tel" -> Link.CALL
    "intent" -> Link.INTENT
    "", in NEVER -> Link.NO
    else -> if (Regex("[a-z][a-z0-9+.\\-]*").matches(s)) Link.APP else Link.NO
}

// ---- what Nexo may press

// A press that can cost him money or data waits for him. \b is spelled out: on a phone and on a PC it means different things.
private const val W = "[\\p{L}\\p{N}_]"
private val LOSS = Regex("(?<!$W)(pay|buy|purchase|order|check ?out|transfer|withdraw|donate|bid|delete|remove|erase|deactivate|close account|pagar|comprar|eliminar|borrar)(?!$W)" +
    "|支払|購入|注文|決済|振込|送金|寄付|寄附|削除|消去|退会|解約", RegexOption.IGNORE_CASE)
fun isLoss(text: String): Boolean = LOSS.containsMatchIn(text)

// ---- the line to the PC

const val WEB_INFO = "nexo-phoneweb-v1"
fun b64(raw: ByteArray): String = Base64.getEncoder().encodeToString(raw)

/** One side's key for one session. It is never stored. */
class Half(private val keys: KeyPair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()) {
    val pub: ByteArray = (keys.public as ECPublicKey).w.run { byteArrayOf(4) + fixed(affineX) + fixed(affineY) }
    /** The key both sides reach. The public halves are part of it, in the order phone, PC. */
    fun meet(sid: String, peer: ByteArray): Channel {
        val shared = KeyAgreement.getInstance("ECDH").run { init(keys.private); doPhase(point(peer), true); generateSecret() }
        return Channel(sid, hkdf(shared, sid.toByteArray(), WEB_INFO.toByteArray() + pub + peer))
    }
    private fun fixed(n: BigInteger): ByteArray = n.toByteArray().let { if (it.size > 32) it.copyOfRange(it.size - 32, it.size) else ByteArray(32 - it.size) + it }
    private fun point(raw: ByteArray): PublicKey {
        require(raw.size == 65 && raw[0] == 4.toByte())
        val curve = AlgorithmParameters.getInstance("EC").apply { init(ECGenParameterSpec("secp256r1")) }.getParameterSpec(ECParameterSpec::class.java)
        return KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(BigInteger(1, raw.copyOfRange(1, 33)), BigInteger(1, raw.copyOfRange(33, 65))), curve))
    }
}

fun hkdf(secret: ByteArray, salt: ByteArray, info: ByteArray): ByteArray {
    fun mac(key: ByteArray, data: ByteArray) = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key, "HmacSHA256")); doFinal(data) }
    return mac(mac(salt, secret), info + 1)          // 32 bytes are one round
}

/** Seals what goes through Firestore. Each piece is bound to what it is and its number, so none passes for another. */
class Channel(private val sid: String, key: ByteArray) {
    private val key = SecretKeySpec(key, "AES")
    private fun cipher(mode: Int, iv: ByteArray, kind: String, n: Long) = Cipher.getInstance("AES/GCM/NoPadding").apply { init(mode, key, GCMParameterSpec(128, iv)); updateAAD("$sid|$kind|$n".toByteArray()) }
    fun seal(kind: String, n: Long, raw: ByteArray): ByteArray { val iv = ByteArray(12).also { SecureRandom().nextBytes(it) }; return iv + cipher(Cipher.ENCRYPT_MODE, iv, kind, n).doFinal(raw) }
    /** Null when it was not made with this session's key, for this place. */
    fun open(kind: String, n: Long, blob: ByteArray): ByteArray? =
        if (blob.size < 28) null else runCatching { cipher(Cipher.DECRYPT_MODE, blob.copyOf(12), kind, n).doFinal(blob, 12, blob.size - 12) }.getOrNull()
}
