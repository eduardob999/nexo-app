package nexo

import org.junit.Assert.*
import org.junit.Test
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPair
import java.security.spec.*

/** What the Web screen decides by itself. The expected answers were printed by the PC's own functions. */
class WebCoreTest {
    private fun hex(s: String) = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    private fun half(secret: String, pub: String): Half {
        val curve = AlgorithmParameters.getInstance("EC").apply { init(ECGenParameterSpec("secp256r1")) }.getParameterSpec(ECParameterSpec::class.java)
        val f = KeyFactory.getInstance("EC"); val p = hex(pub)
        return Half(KeyPair(f.generatePublic(ECPublicKeySpec(ECPoint(BigInteger(1, p.copyOfRange(1, 33)), BigInteger(1, p.copyOfRange(33, 65))), curve)), f.generatePrivate(ECPrivateKeySpec(BigInteger(secret, 16), curve))))
    }
    // the same numbers are in relaunch/test_phoneweb_core.py on the PC
    private val pc = "04201f3bd3cdc13eaa44ae28319f10fdc382aa30a59bef2f29942ab84a285d8f27d949c1b6eaa1610ef466a04fc18a77e7af0f2697aa8c46d98d06f993424e1323"
    private val phone = "046d93bd3666b5ff04afeb76757db04a1027a482b6a0a35216768ce4a047a527eb606eeb3004216920e5c252150d48eaee76537382e52c37d046d4b347943237dc"
    private val blob = hex("000102030405060708090a0b9bf4e6e75a9c3493cd7d2b3219ac9d2b74ec180484af3442a6936d191470ee6b1531e3231bcac4263511e87235")

    @Test fun opensWhatThePcSealed() {
        val h = half("1f2e3d4c5b6a79880123456789abcdeffedcba98765432100112233445566778", phone)
        assertArrayEquals(hex(phone), h.pub)
        val ch = h.meet("c2Vzc2lvbg==", hex(pc))
        assertEquals("{\"do\":\"read\",\"text\":\"京都\"}", String(ch.open("ask", 7, blob)!!))
        assertNull(ch.open("ask", 8, blob)); assertNull(ch.open("answer", 7, blob)); assertNull(ch.open("ask", 7, ByteArray(3)))
        assertNull(ch.open("ask", 7, blob.copyOf().also { it[20] = (it[20] + 1).toByte() }))
    }
    @Test fun twoFreshHalvesMeet() {
        repeat(40) {                                      // often enough for a coordinate that starts with a zero
            val a = Half(); val b = Half()
            assertEquals(65, a.pub.size)
            assertThrows(Exception::class.java) { a.meet("s", ByteArray(65) { 4 }) }
            assertNotEquals(b64(a.pub), b64(b.pub))
        }
    }
    @Test fun hkdfOfTheStandard() = assertEquals("3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf",
        hkdf(ByteArray(22) { 11 }, hex("000102030405060708090a0b0c"), hex("f0f1f2f3f4f5f6f7f8f9")).joinToString("") { "%02x".format(it) })

    @Test fun addresses() {
        for ((t, u) in listOf("example.com" to "https://example.com", "example.com/a b" to "https://duckduckgo.com/?q=example.com/a%20b", "localhost:8000/x" to "http://localhost:8000/x",
            "http://a.b/c" to "http://a.b/c", "HTTPS://A.b" to "HTTPS://A.b", "ftp://a.b" to null, "javascript:alert(1)" to null, "10.0.2.2:8000/p" to "https://10.0.2.2:8000/p",
            "3.14" to "https://duckduckgo.com/?q=3.14", "hello" to "https://duckduckgo.com/?q=hello", "file:///etc/passwd" to null, "a.b:80" to "https://a.b:80",
            "京都 天気" to "https://duckduckgo.com/?q=%E4%BA%AC%E9%83%BD%20%E5%A4%A9%E6%B0%97", "日本.jp" to "https://日本.jp", "mailto:a@b.c" to null, "https:foo" to null, "a.b?q=1" to "https://a.b?q=1",
            "  " to null, "C++ & c#" to "https://duckduckgo.com/?q=C%2B%2B%20%26%20c%23", "about:blank" to null, "user:pass" to null, "foo:8080" to "https://duckduckgo.com/?q=foo%3A8080",
            "it's (a) *test*!~" to "https://duckduckgo.com/?q=it%27s%20%28a%29%20%2Atest%2A%21~")) assertEquals(t, u, toUrl(t))
    }
    @Test fun hosts() {
        assertEquals("a.b", hostOf("https://A.b:80/x")); assertEquals("evil.com", hostOf("https://good.com@evil.com/")); assertEquals("evil.com", hostOf("https://evil.com\\@good.com")); assertEquals("", hostOf("about:blank"))
    }
    @Test fun losses() {
        for (t in listOf("Buy now", "Pay ¥1,200", "Check out", "checkout", "CHECK OUT", "注文を確定する", "お支払い", "Delete", "close account", "Eliminar", "bid", "pay-now", "削除", "解約する", "Order history")) assertTrue(t, isLoss(t))
        for (t in listOf("Reorder", "ordered", "Payment", "今すぐbuy", "undelete", "Cancel", "Send", "biddable", "pay_now", "Next", "お買い物を続ける", "repay")) assertFalse(t, isLoss(t))
    }
    @Test fun google() {
        for (u in listOf("https://accounts.google.com/v3/signin/identifier?x=1", "https://accounts.google.co.jp/ServiceLogin?continue=x", "https://accounts.google.com/", "https://accounts.google.com/o/oauth2/v2/auth?client_id=1")) assertTrue(u, isGoogleSignIn(u))
        for (u in listOf("https://accounts.google.com/ServiceLogin?passive=true&continue=x", "https://accounts.google.com/Logout?x", "https://www.google.com/", "https://accounts.google.com.evil.com/", "https://evil.com/accounts.google.com")) assertFalse(u, isGoogleSignIn(u))
        assertTrue(isGoogleForSite("https://accounts.google.com/o/oauth2/v2/auth?client_id=1")); assertFalse(isGoogleForSite("https://accounts.google.com/v3/signin/identifier"))
    }
    @Test fun signIns() {
        for (u in listOf("https://auth.kyoto-u.ac.jp/x", "https://a.b/login", "https://a.b/idp/profile/SAML2", "https://login.microsoftonline.com/")) assertTrue(u, isLogin(u))
        for (u in listOf("https://a.b/authors", "https://a.b/?next=/login", "https://a.b/")) assertFalse(u, isLogin(u))
    }
    @Test fun links() {
        for ((u, l) in listOf("https://a.b" to Link.PAGE, "MAILTO:a@b" to Link.MAIL, "tel:1" to Link.CALL, "intent://x#Intent;end" to Link.INTENT, "line://x" to Link.APP, "file:///x" to Link.NO, "JavaScript:x" to Link.NO, "content://x" to Link.NO, "nexo://web?url=x" to Link.NO, "x" to Link.NO)) assertEquals(u, l, linkOf(u))
    }
}
