package com.cramtool.app.importer

import kotlin.random.Random

/**
 * 選項洗牌：每次出題時把選項換到不同位置，避免「背位置」而不是背內容。
 *
 * 順序以「顯示位置 → 原始索引」表示：order[display] = original。
 * 作答、批改一律使用原始索引，只有畫面上的字母跟著顯示位置走。
 */
object OptionShuffle {
    /** 會指涉其他選項的寫法（例如「以上皆是」），打亂後意思會跑掉，這類題目維持原順序 */
    private val REFERS_TO_OTHERS = Regex(
        "以上\\s*(皆|都|均|全|所述|選項|各項|說法)|上述\\s*(皆|都|均|全|選項|各項|說法)|皆是|皆非|皆正確|皆錯誤|全部正確|全部錯誤|" +
            "all of the above|none of the above|both of the above|neither of the above",
        RegexOption.IGNORE_CASE,
    )
    /** 「A 和 B」「選項 C」這類直接點名其他選項字母的寫法（只認大寫，避免誤判一般英文） */
    private val NAMES_LETTER = Regex("(?<![A-Za-z])[A-H]\\s*[和與及、,，&]\\s*[A-H](?![A-Za-z])|選項\\s*[A-H](?![A-Za-z])|both [A-H] and [A-H]")

    fun canShuffle(options: List<String>): Boolean =
        options.size >= 2 && options.none { REFERS_TO_OTHERS.containsMatchIn(it) || NAMES_LETTER.containsMatchIn(it) }

    /**
     * 產生新的顯示順序。可以打亂時保證與 [avoid]（預設為原始順序）不同，
     * 這樣連續兩次看到同一題，選項位置一定會變。
     */
    fun order(options: List<String>, random: Random = Random, avoid: List<Int>? = null): List<Int> {
        val identity = options.indices.toList()
        if (!canShuffle(options)) return identity
        val bad = avoid ?: identity
        repeat(20) {
            val o = identity.shuffled(random)
            if (o != bad) return o
        }
        // 保底：整體往後輪轉一格，必定與原順序不同
        return identity.drop(1) + identity.first()
    }

    /** 原始索引 → 顯示字母（A、B、C…） */
    fun displayLetter(original: Int, order: List<Int>?): Char {
        val display = order?.indexOf(original)?.takeIf { it >= 0 } ?: original
        return 'A' + display
    }

    /**
     * 解析裡常會寫「(B) 錯在…」「選項 C」「答案是 A」，選項換位置後要把字母一起換掉，
     * 不然解析會對不上畫面。只改明確指涉選項的寫法，一般英文字不動。
     */
    fun remapLetters(text: String, order: List<Int>?, optionCount: Int): String {
        if (order == null || order == order.indices.toList()) return text
        val max = 'A' + (optionCount - 1)
        fun map(c: Char): Char {
            val up = c.uppercaseChar()
            if (up < 'A' || up > max) return c
            return displayLetter(up - 'A', order)
        }
        // 1) 括號：(A)、（A）
        var out = Regex("([(（])([A-Ha-h])([)）])").replace(text) { m ->
            m.groupValues[1] + map(m.groupValues[2][0]) + m.groupValues[3]
        }
        // 2) 「選項 A」「選 A」「答案是 A」「答案：A、C」與「A 選項」
        out = Regex("((?:選項|選|答案(?:是|為|應為|應該是)?)[:：]?\\s*)([A-H](?:\\s*[、,，和與及/]\\s*[A-H])*)(?![A-Za-z])").replace(out) { m ->
            m.groupValues[1] + m.groupValues[2].map { if (it in 'A'..'H') map(it) else it }.joinToString("")
        }
        out = Regex("(?<![A-Za-z])([A-H])(\\s*選項)").replace(out) { m -> map(m.groupValues[1][0]) + m.groupValues[2] }
        return out
    }
}
