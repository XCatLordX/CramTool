package com.cramtool.app

import com.cramtool.app.importer.OptionShuffle
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

class OptionShuffleTest {
    private val four = listOf("O(1)", "O(log n)", "O(n)", "O(n log n)")

    @Test fun orderIsPermutationAndNeverOriginal() {
        val r = Random(1)
        repeat(200) {
            val o = OptionShuffle.order(four, r)
            assertEquals(four.indices.toSet(), o.toSet())
            assertNotEquals(listOf(0, 1, 2, 3), o)
        }
    }

    @Test fun avoidsPreviousOrder() {
        val r = Random(7)
        var last: List<Int>? = null
        repeat(200) {
            val o = OptionShuffle.order(listOf("甲", "乙"), r, avoid = last)
            if (last != null) assertNotEquals(last, o)
            last = o
        }
    }

    @Test fun correctAnswerMovesAround() {
        // 正確答案（原本的 A）在多次出題中會出現在各個位置
        val r = Random(3)
        val positions = (1..100).map { OptionShuffle.order(four, r).indexOf(0) }.toSet()
        assertEquals(setOf(0, 1, 2, 3), positions)
    }

    @Test fun keepsOrderWhenOptionsReferToOthers() {
        assertFalse(OptionShuffle.canShuffle(listOf("貓", "狗", "魚", "以上皆是")))
        assertFalse(OptionShuffle.canShuffle(listOf("1", "2", "以上皆非")))
        assertFalse(OptionShuffle.canShuffle(listOf("x", "y", "None of the above")))
        assertFalse(OptionShuffle.canShuffle(listOf("x", "y", "z", "A 和 B")))
        assertFalse(OptionShuffle.canShuffle(listOf("x", "y", "選項 A 正確")))
        assertEquals(listOf(0, 1, 2, 3), OptionShuffle.order(listOf("貓", "狗", "魚", "以上皆是")))
        // 一般內容不受影響
        assertTrue(OptionShuffle.canShuffle(listOf("60 分以上", "Java, Python", "a, b", "DNA")))
        assertTrue(OptionShuffle.canShuffle(four))
        assertFalse(OptionShuffle.canShuffle(listOf("唯一")))
    }

    @Test fun displayLetterFollowsOrder() {
        val order = listOf(2, 0, 3, 1) // 畫面上 A=原C, B=原A, C=原D, D=原B
        assertEquals('B', OptionShuffle.displayLetter(0, order))
        assertEquals('D', OptionShuffle.displayLetter(1, order))
        assertEquals('A', OptionShuffle.displayLetter(2, order))
        assertEquals('C', OptionShuffle.displayLetter(2, null))
    }

    @Test fun remapsLettersInExplanation() {
        val order = listOf(2, 0, 3, 1)
        assertEquals(
            "答案是 B。(A) 錯在…；選項 D 也不對，C選項 太慢。答案：B、A",
            OptionShuffle.remapLetters("答案是 A。(C) 錯在…；選項 B 也不對，D選項 太慢。答案：A、C", order, 4),
        )
        // 一般英文字與未打亂時不改
        assertEquals("A stack is LIFO (see DNA).", OptionShuffle.remapLetters("A stack is LIFO (see DNA).", order, 4))
        assertEquals("答案是 A", OptionShuffle.remapLetters("答案是 A", null, 4))
        assertEquals("答案是 A", OptionShuffle.remapLetters("答案是 A", listOf(0, 1, 2, 3), 4))
    }
}
