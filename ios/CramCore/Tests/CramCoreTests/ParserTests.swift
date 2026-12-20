import XCTest
@testable import CramCore

/// 與 Android 版共用的範例題庫
func sampleBankJSON() throws -> String {
    var url = URL(fileURLWithPath: #filePath)
    for _ in 0..<5 { url.deleteLastPathComponent() }
    return try String(contentsOf: url.appendingPathComponent("samples/sample_bank.json"), encoding: .utf8)
}

final class ParserTests: XCTestCase {
    func sample() throws -> String { try sampleBankJSON() }

    func testSampleBank() throws {
        let r = try QuestionParser.parse(try sample())
        XCTAssertEqual(r.questions.count, 8)
        XCTAssertEqual(r.questions[0].type, .single)
        XCTAssertEqual(r.questions[0].answers, ["1"])
        XCTAssertEqual(r.questions[0].options, ["O(1)", "O(log n)", "O(n)", "O(n log n)"])
        XCTAssertTrue(r.warnings.isEmpty)
    }

    func testLenientFormats() throws {
        let raw = """
        這是題目：
        ```json
        {
          bank: '資料結構',
          // 註解
          "questions": [
            {"題目": "哪些是線性結構？", "options": ["A. 陣列", "B. 樹", "C. 佇列"], "answer": "AC", "章節": "Ch1",},
            {"question": "堆疊是 LIFO", "answer": true},
            {"question": "二元樹每個節點最多幾個子節點", "answer": "2"},
            {"question": "選 2", "options": ["x", "y", "z"], "answer": 2},
            {"question": "物件選項", "options": {"B": "乙", "A": "甲"}, "correct_answer": "乙"},
            {"question": "沒有答案", "options": ["1", "2"]},
          ]
        }
        ```
        """
        let r = try QuestionParser.parse(raw)
        XCTAssertEqual(r.bankName, "資料結構")
        XCTAssertEqual(r.questions.count, 5)
        XCTAssertEqual(r.questions[0].type, .multiple)
        XCTAssertEqual(r.questions[0].options, ["陣列", "樹", "佇列"])
        XCTAssertEqual(r.questions[0].answers, ["0", "2"])
        XCTAssertEqual(r.questions[0].chapter, "Ch1")
        XCTAssertEqual(r.questions[1].type, .trueFalse)
        XCTAssertEqual(r.questions[1].answers, ["0"])
        XCTAssertEqual(r.questions[2].type, .fill)
        XCTAssertEqual(r.questions[3].answers, ["2"]) // 數字自動判斷 0 起算
        XCTAssertEqual(r.questions[4].options, ["甲", "乙"])
        XCTAssertEqual(r.questions[4].answers, ["1"])
        XCTAssertEqual(r.warnings.count, 1)
    }

    func testTruncatedSalvageAndMerge() throws {
        let full = try sample()
        let cut = String(full.prefix(full.count * 2 / 3))
        let r = try QuestionParser.parse(cut)
        XCTAssertTrue(r.truncated)
        XCTAssertGreaterThan(r.questions.count, 2)
        XCTAssertLessThan(r.questions.count, 8)
        let (merged, dup) = QuestionParser.merge(r, try QuestionParser.parse(full))
        XCTAssertEqual(merged.questions.count, 8)
        XCTAssertEqual(dup, r.questions.count)
        XCTAssertFalse(merged.truncated)
    }

    func testErrors() {
        XCTAssertThrowsError(try QuestionParser.parse("沒有 JSON"))
        XCTAssertThrowsError(try QuestionParser.parse("{\"questions\": []}"))
    }

    func testGrader() throws {
        var q = Question(id: 1, bankId: 1, chapter: "c", type: .fill, stem: "s", options: [], answers: ["O(n log n)"], explanation: "", orderInBank: 0)
        XCTAssertTrue(Grader.gradeFill(q, input: "ｏ(n log n)。"))
        XCTAssertFalse(Grader.gradeFill(q, input: " "))
        q.type = .multiple; q.answers = ["0", "2"]
        XCTAssertTrue(Grader.gradeChoice(q, selected: [2, 0]))
        XCTAssertFalse(Grader.gradeChoice(q, selected: [0]))
    }
}

/// 可重現的亂數（測試用）
struct SeededRNG: RandomNumberGenerator {
    var state: UInt64
    init(_ seed: UInt64) { state = seed &+ 0x9E3779B97F4A7C15 }
    mutating func next() -> UInt64 {
        state &+= 0x9E3779B97F4A7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return z ^ (z >> 31)
    }
}

final class OptionShuffleTests: XCTestCase {
    let four = ["O(1)", "O(log n)", "O(n)", "O(n log n)"]

    func testNeverOriginalAndMovesAround() {
        var r = SeededRNG(1)
        var positions = Set<Int>()
        for _ in 0..<200 {
            let o = OptionShuffle.order(four, using: &r)
            XCTAssertEqual(Set(o), [0, 1, 2, 3])
            XCTAssertNotEqual(o, [0, 1, 2, 3])
            positions.insert(o.firstIndex(of: 0)!)
        }
        XCTAssertEqual(positions, [0, 1, 2, 3])
    }

    func testAvoidsPrevious() {
        var r = SeededRNG(7)
        var last: [Int]? = nil
        for _ in 0..<100 {
            let o = OptionShuffle.order(["甲", "乙"], using: &r, avoid: last)
            if let last { XCTAssertNotEqual(o, last) }
            last = o
        }
    }

    func testKeepsOrder() {
        XCTAssertFalse(OptionShuffle.canShuffle(["貓", "狗", "魚", "以上皆是"]))
        XCTAssertFalse(OptionShuffle.canShuffle(["x", "y", "None of the above"]))
        XCTAssertFalse(OptionShuffle.canShuffle(["x", "y", "z", "A 和 B"]))
        XCTAssertTrue(OptionShuffle.canShuffle(["60 分以上", "Java, Python", "a, b", "DNA"]))
        XCTAssertEqual(OptionShuffle.order(["貓", "狗", "以上皆非"]), [0, 1, 2])
    }

    func testLetters() {
        let order = [2, 0, 3, 1]
        XCTAssertEqual(OptionShuffle.displayLetter(0, order), "B")
        XCTAssertEqual(OptionShuffle.displayLetter(2, nil), "C")
        XCTAssertEqual(
            OptionShuffle.remapLetters("答案是 A。(C) 錯在…；選項 B 也不對，D選項 太慢。答案：A、C", order, optionCount: 4),
            "答案是 B。(A) 錯在…；選項 D 也不對，C選項 太慢。答案：B、A")
        XCTAssertEqual(OptionShuffle.remapLetters("A stack is LIFO (see DNA).", order, optionCount: 4), "A stack is LIFO (see DNA).")
    }
}
