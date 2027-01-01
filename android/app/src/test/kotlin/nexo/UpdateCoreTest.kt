package nexo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdateCoreTest {
    private val sha = "ab".repeat(32)
    private val want = UpdateCore.Latest(9, sha)
    private fun refuse(file: String = sha, pkg: String? = "a.b", code: Long = 9, signers: Set<String> = setOf("k")) =
        UpdateCore.refuse(want, 8, "a.b", setOf("k"), file, pkg, code, signers)

    @Test fun readsThePublishedFile() {
        assertEquals(want, UpdateCore.latest("{\"code\": 9, \"sha256\": \"${sha.uppercase()}\"}\n"))
        assertNull(UpdateCore.latest("{\"code\": 9}"))
        assertNull(UpdateCore.latest("{\"code\": 9.5, \"sha256\": \"$sha\"}"))
        assertNull(UpdateCore.latest("<html>Not Found</html>"))
    }

    @Test fun takesOnlyTheSameAppNewerWithTheSameKey() {
        assertNull(refuse())
        assertNotNull(refuse(file = "cd".repeat(32)))
        assertNotNull(refuse(pkg = null))
        assertNotNull(refuse(pkg = "a.c"))
        assertNotNull(refuse(code = 8))
        assertNotNull(refuse(signers = setOf("other")))
        assertNotNull(refuse(signers = setOf("k", "other")))
        assertNotNull(refuse(signers = emptySet()))
    }

    @Test fun installsByItselfOnlyWhenNothingIsGoingOn() {
        val quiet = UpdateCore.Now(screenOn = false, ownScreen = false, sound = false, ringing = false, timer = false)
        assertTrue(UpdateCore.mayInstallByItself(quiet))
        listOf(quiet.copy(screenOn = true), quiet.copy(ownScreen = true), quiet.copy(sound = true), quiet.copy(ringing = true), quiet.copy(timer = true))
            .forEach { assertFalse(UpdateCore.mayInstallByItself(it)) }
    }
}
