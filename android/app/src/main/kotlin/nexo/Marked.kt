package nexo

import java.text.Normalizer
import java.util.Locale

/**
 * What was said, in two forms at once: plain (lower case, no accents, digits for numbers) to match against, and as he said it.
 * Every plain character remembers where it came from, so a title is his own words minus the parts that were understood.
 */
class Marked(said: String) {
    val original: String = Normalizer.normalize(said, Normalizer.Form.NFKC)
    var text = ""; private set
    private var from = IntArray(0)
    private var to = IntArray(0)
    private val gone = BooleanArray(original.length)

    init {
        val b = StringBuilder(); val at = ArrayList<Int>()
        original.forEachIndexed { i, c ->
            val low = Normalizer.normalize(c.toString().lowercase(Locale.ROOT), Normalizer.Form.NFD).replace(ACCENTS, "")
            Normalizer.normalize(low, Normalizer.Form.NFC).forEach { b.append(it); at += i }
        }
        text = b.toString(); from = at.toIntArray(); to = at.toIntArray()
        replace(Regex("\\b([ap])\\. ?m\\b\\.?")) { "${it.groupValues[1]}m" }
        replace(Regex("(\\d)[.,](\\d)(?![\\d])")) { "${it.groupValues[1]}_${it.groupValues[2]}" }
        replace(Regex("(\\d)\\.(\\d\\d)(?!\\d)")) { "${it.groupValues[1]}:${it.groupValues[2]}" }
        replace(Regex("’")) { "'" }
        replace(Regex("(?<=\\d) ?%")) { " percent" }
        replace(Regex("[,.!?;¿¡、。\"“”「」…-]")) { " " }
        replace(Regex("(\\d) ?(am|pm)\\b")) { "${it.groupValues[1]} ${it.groupValues[2]}" }
        replace(Regex("(\\d)h(\\d\\d)\\b")) { "${it.groupValues[1]}:${it.groupValues[2]}" }
        tidy()
    }

    fun replace(re: Regex, by: (MatchResult) -> String) {
        val all = re.findAll(text).filter { it.value.isNotEmpty() }.toList()
        if (all.isEmpty()) return
        val b = StringBuilder(); val f = ArrayList<Int>(); val t = ArrayList<Int>()
        var at = 0
        fun copy(end: Int) { while (at < end) { b.append(text[at]); f += from[at]; t += to[at]; at++ } }
        for (m in all) {
            copy(m.range.first)
            val new = by(m)
            val first = from[m.range.first]; val last = to[m.range.last]
            for (c in new) { b.append(c); f += first; t += last }
            at = m.range.last + 1
        }
        copy(text.length)
        text = b.toString(); from = f.toIntArray(); to = t.toIntArray()
    }
    private fun tidy() { replace(Regex(" {2,}")) { " " }; while (text.startsWith(' ')) drop(0); while (text.endsWith(' ')) drop(text.length - 1) }
    private fun drop(i: Int) { text = text.removeRange(i, i + 1); from = from.filterIndexed { k, _ -> k != i }.toIntArray(); to = to.filterIndexed { k, _ -> k != i }.toIntArray() }

    /** Takes a part out of both forms. A bar stays in the plain one, so that what stood on either side does not join up. */
    fun cut(r: IntRange) {
        if (r.isEmpty()) return
        for (i in from[r.first]..to[r.last]) gone[i] = true
        val f = from[r.first]; val t = to[r.last]
        text = text.replaceRange(r, " | ")
        from = from.copyOfRange(0, r.first) + intArrayOf(f, f, f) + from.copyOfRange(r.last + 1, from.size)
        to = to.copyOfRange(0, r.first) + intArrayOf(t, t, t) + to.copyOfRange(r.last + 1, to.size)
    }
    /** The first match, taken out. */
    fun take(re: Regex): MatchResult? = re.find(text)?.also { cut(it.range) }

    /** His own words for a part of the plain text. */
    fun his(r: IntRange?): String = if (r == null || r.isEmpty()) "" else original.substring(from[r.first], to[r.last] + 1).trim()
    fun his(g: MatchGroup?): String = his(g?.range)
    /** His own words, without what was taken out. */
    fun rest(): String {
        val b = StringBuilder()
        original.forEachIndexed { i, c -> if (!gone[i]) b.append(c) else if (b.isNotEmpty() && b.last() != ' ') b.append(' ') }
        return b.toString().replace(Regex("\\s+"), " ").trim()
    }

    companion object { private val ACCENTS = Regex("[\\u0300-\\u036f]") }
}
