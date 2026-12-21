import XCTest
@testable import CramCore

final class NotesTests: XCTestCase {
    func testMarkdownBlocks() {
        let b = Markdown.parse("""
        # 標題
        第一段
        第二行

        - 項目 **粗體**
          接續
        1. 第一
        - [x] 完成
        > 引言
        ---
        | a | b |
        |---|---|
        | 1 | 2 \\| 3 |
        ```swift
        let x = 1
        ```
        $$x^2$$
        ![圖](a.png)
        """)
        XCTAssertEqual(b, [
            .heading(level: 1, text: "標題"),
            .paragraph("第一段\n第二行"),
            .listItem(depth: 0, marker: nil, text: "項目 **粗體** 接續", checked: nil),
            .listItem(depth: 0, marker: "1.", text: "第一", checked: nil),
            .listItem(depth: 0, marker: nil, text: "完成", checked: true),
            .quote("引言"),
            .rule,
            .table(header: ["a", "b"], rows: [["1", "2 | 3"]]),
            .code(language: "swift", code: "let x = 1"),
            .math("x^2"),
            .image(alt: "圖", src: "a.png"),
        ])
        XCTAssertEqual(Markdown.plainText("**粗** [連結](u) `c` *斜*"), "粗 連結 c 斜")
        XCTAssertEqual(Markdown.guessTitle("\n\n## 嗨 **你**\n內文"), "嗨 你")
    }

    func testInlineSpans() {
        let s = Inline.spans("普通 **粗 *斜*** `code` $x$ [連](http://a) a_b_c")
        XCTAssertEqual(s.map(\.text), ["普通 ", "粗 ", "斜", " ", "code", " ", "x", " ", "連", " a_b_c"])
        XCTAssertEqual(s[2].styles, [.bold, .italic])
        XCTAssertEqual(s[4].styles, [.code])
        XCTAssertEqual(s[8].styles, [.link("http://a")])
    }

    func testLessonSample() {
        let pages = Lesson.paginate(Markdown.parse(Prompts.sample))
        // 與 Android 版 LessonTest 相同的分頁結果
        XCTAssertEqual(pages.map(\.title), ["導讀", "4 堆疊與佇列", "4.1 堆疊（Stack）", "4.2 佇列（Queue）", "5 樹", "5.1 二元樹"])
        XCTAssertEqual(pages.map(\.depth), [0, 1, 2, 2, 1, 2])
        XCTAssertEqual(pages[2].chapter, "4 堆疊與佇列")
        XCTAssertNil(pages[1].chapter)
        let quizzes = NoteQuiz.extract(Prompts.sample)
        XCTAssertEqual(quizzes.map(\.section), ["4.1 堆疊（Stack）", "4.2 佇列（Queue）", "5.1 二元樹"])
        XCTAssertEqual(quizzes.map { $0.questions.count }, [3, 3, 3])
        XCTAssertTrue(quizzes.allSatisfy { $0.warnings.isEmpty })
        XCTAssertEqual(quizzes[0].questions[0].chapter, "4.1 堆疊（Stack）")
    }

    func testFenceAndContinuation() {
        XCTAssertEqual(Lesson.stripOuterFence("```markdown\n# A\n```"), "# A")
        XCTAssertEqual(Lesson.appendContinuation("# A\n內容\n（未完，請回覆「繼續」）\n", "```md\n### 1.2\n```"), "# A\n內容\n\n### 1.2")
    }

    func testStats() {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "Asia/Taipei")!
        let today = cal.date(from: DateComponents(year: 2026, month: 3, day: 10, hour: 12))!
        let s = StatsCalc.streak(["2026-03-10", "2026-03-09", "2026-03-08", "2026-03-01", "2026-03-02", "2026-03-03", "2026-03-04"], today: today, calendar: cal)
        XCTAssertEqual(s, Streak(current: 3, best: 4))
        XCTAssertEqual(StatsCalc.streak(["2026-03-09"], today: today, calendar: cal).current, 1)
        let logs = [AnswerLog(questionId: 1, bankId: 1, chapter: "c", correct: true, answeredAt: today.millis),
                    AnswerLog(questionId: 1, bankId: 1, chapter: "c", correct: false, answeredAt: today.millis)]
        let bars = StatsCalc.lastDays(logs, today: today, days: 3, calendar: cal)
        XCTAssertEqual(bars.map(\.day), ["2026-03-08", "2026-03-09", "2026-03-10"])
        XCTAssertEqual(bars.last?.total, 2)
        XCTAssertEqual(StatsCalc.niceMax(37), 50)
    }
}
