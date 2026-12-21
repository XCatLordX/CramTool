import Foundation
import Observation

/// 音效／震動提示（畫面層負責播放）
public enum Cue: Sendable { case correct, wrong, finish }

/// 一次刷題的設定
public struct QuizRequest: Hashable, Sendable {
    public var title: String
    public var questionIds: [Int64]
    /// 錯題複習模式：結果頁顯示移出錯題本的題數
    public var isReview: Bool
    /// 從筆記小節小測驗進入：結果頁顯示「繼續下一節」
    public var lessonNoteId: Int64?

    public init(title: String, questionIds: [Int64], isReview: Bool = false, lessonNoteId: Int64? = nil) {
        self.title = title; self.questionIds = questionIds; self.isReview = isReview; self.lessonNoteId = lessonNoteId
    }
}

public struct AnswerRecord: Sendable {
    public let question: Question
    public let correct: Bool
}

/// 刷題流程：一題一題作答，立即顯示對錯
@Observable
public final class QuizSession {
    public let request: QuizRequest
    public let questions: [Question]
    public private(set) var index = 0
    /// 目前這題選了哪些選項（原始索引）
    public private(set) var selected: Set<Int> = []
    public var input = ""
    public private(set) var revealed = false
    /// nil = 簡答題尚未自評
    public private(set) var correct: Bool? = nil
    public private(set) var records: [AnswerRecord] = []
    public private(set) var finished = false
    /// 本次練習中被移出錯題本的題數
    public private(set) var masteredCount = 0
    /// 題目 id → 選項顯示順序（order[顯示位置] = 原始索引）
    public let optionOrder: [Int64: [Int]]

    @ObservationIgnored private let library: Library
    @ObservationIgnored private var committed = false
    @ObservationIgnored public var onCue: ((Cue) -> Void)?

    public init<G: RandomNumberGenerator>(library: Library, request: QuizRequest, rng: inout G) {
        self.library = library
        self.request = request
        questions = library.questions(ids: request.questionIds)
        var orders: [Int64: [Int]] = [:]
        if library.settings.shuffleOptions {
            for q in questions where q.type == .single || q.type == .multiple {
                let o = OptionShuffle.order(q.options, using: &rng, avoid: library.lastOptionOrder[q.id])
                orders[q.id] = o
                library.lastOptionOrder[q.id] = o
            }
        }
        optionOrder = orders
    }

    public convenience init(library: Library, request: QuizRequest) {
        var g = SystemRandomNumberGenerator()
        self.init(library: library, request: request, rng: &g)
    }

    public var current: Question? { questions.indices.contains(index) ? questions[index] : nil }
    public var isLast: Bool { index >= questions.count - 1 }

    /// 目前這題的選項顯示順序
    public func order(for q: Question) -> [Int] { optionOrder[q.id] ?? Array(q.options.indices) }

    public func toggleOption(_ original: Int) {
        guard let q = current, !revealed else { return }
        if q.type == .multiple {
            if selected.contains(original) { selected.remove(original) } else { selected.insert(original) }
        } else { selected = [original] }
    }

    public var canSubmit: Bool {
        guard let q = current else { return false }
        switch q.type {
        case .fill: return !input.isBlank
        case .short: return true
        default: return !selected.isEmpty
        }
    }

    public func submit() {
        guard let q = current, !revealed else { return }
        switch q.type {
        case .fill: correct = Grader.gradeFill(q, input: input)
        case .short: correct = nil
        default: correct = Grader.gradeChoice(q, selected: selected)
        }
        revealed = true
        if let c = correct { onCue?(c ? .correct : .wrong) }
    }

    /// 簡答自評，或填空題自動批改太嚴格時手動改判
    public func judge(_ ok: Bool) {
        guard revealed, correct != ok else { return }
        correct = ok
        onCue?(ok ? .correct : .wrong)
    }

    public func next() {
        commitCurrent()
        if isLast { finish() } else {
            index += 1
            selected = []; input = ""; revealed = false; correct = nil; committed = false
        }
    }

    public func finishEarly() { commitCurrent(); finish() }

    /// 使用者直接離開畫面時呼叫：已看過答案的那題仍要記錄
    public func abandon() { if !finished { commitCurrent() } }

    private func finish() {
        finished = true
        if !records.isEmpty { onCue?(.finish) }
    }

    private func commitCurrent() {
        guard let q = current, revealed, let c = correct, !committed else { return }
        committed = true
        records.append(AnswerRecord(question: q, correct: c))
        let wasWrong = library.question(q.id)?.inWrongBook == true
        library.recordAnswer(q.id, correct: c)
        if wasWrong && library.question(q.id)?.inWrongBook == false { masteredCount += 1 }
    }

    public var wrongRecords: [AnswerRecord] { records.filter { !$0.correct } }
    public var rightCount: Int { records.filter(\.correct).count }
}

public struct ExamRequest: Hashable, Sendable {
    public var bankId: Int64
    public var bankName: String
    public var questionIds: [Int64]
    /// 0 = 不限時
    public var timeLimitSec: Int
    public var shuffleOptions: Bool

    public init(bankId: Int64, bankName: String, questionIds: [Int64], timeLimitSec: Int, shuffleOptions: Bool) {
        self.bankId = bankId; self.bankName = bankName; self.questionIds = questionIds
        self.timeLimitSec = timeLimitSec; self.shuffleOptions = shuffleOptions
    }
}

public struct ExamItem: Sendable {
    public let question: Question
    public let answered: Bool
    /// nil = 簡答題待自評
    public let correct: Bool?
    public let flagged: Bool
}

/// 模擬考：全部作答完交卷，交卷後才看成績與解析
@Observable
public final class ExamSession {
    public let request: ExamRequest
    public let questions: [Question]
    public let optionOrder: [Int64: [Int]]
    public let startedAt: Millis
    public var index = 0
    public private(set) var selected: [Int64: Set<Int>] = [:]
    public private(set) var texts: [Int64: String] = [:]
    public private(set) var flagged: Set<Int64> = []
    public private(set) var finished = false
    public private(set) var autoSubmitted = false
    public private(set) var elapsedSec = 0
    public private(set) var items: [ExamItem] = []
    public private(set) var selfGrades: [Int64: Bool] = [:]
    public private(set) var resultId: Int64? = nil

    @ObservationIgnored private let library: Library
    @ObservationIgnored public var onCue: ((Cue) -> Void)?

    public init<G: RandomNumberGenerator>(library: Library, request: ExamRequest, now: Millis = nowMillis(), rng: inout G) {
        self.library = library
        self.request = request
        self.startedAt = now
        questions = library.questions(ids: request.questionIds)
        var orders: [Int64: [Int]] = [:]
        for q in questions {
            if request.shuffleOptions && (q.type == .single || q.type == .multiple) {
                let o = OptionShuffle.order(q.options, using: &rng, avoid: library.lastOptionOrder[q.id])
                orders[q.id] = o
                library.lastOptionOrder[q.id] = o
            } else { orders[q.id] = Array(q.options.indices) }
        }
        optionOrder = orders
    }

    public convenience init(library: Library, request: ExamRequest) {
        var g = SystemRandomNumberGenerator()
        self.init(library: library, request: request, rng: &g)
    }

    public var current: Question? { questions.indices.contains(index) ? questions[index] : nil }

    public func order(for q: Question) -> [Int] { optionOrder[q.id] ?? Array(q.options.indices) }

    public var remainingSec: Int? { request.timeLimitSec > 0 ? max(0, request.timeLimitSec - elapsedSec) : nil }

    /// 由畫面每秒呼叫；時間到自動交卷
    public func tick(now: Millis = nowMillis()) {
        guard !finished else { return }
        elapsedSec = Int((now - startedAt) / 1000)
        if let r = remainingSec, r == 0 { submit(auto: true, now: now) }
    }

    public func isAnswered(_ q: Question) -> Bool {
        switch q.type {
        case .fill, .short: return !(texts[q.id] ?? "").isBlank
        default: return !(selected[q.id] ?? []).isEmpty
        }
    }

    public var answeredCount: Int { questions.filter(isAnswered).count }

    public func toggleOption(_ q: Question, _ original: Int) {
        guard !finished else { return }
        var cur = selected[q.id] ?? []
        if q.type == .multiple {
            if cur.contains(original) { cur.remove(original) } else { cur.insert(original) }
        } else { cur = cur.contains(original) ? [] : [original] }
        selected[q.id] = cur
    }

    public func setText(_ q: Question, _ s: String) { if !finished { texts[q.id] = s } }
    public func text(_ q: Question) -> String { texts[q.id] ?? "" }
    public func toggleFlag(_ q: Question) { if flagged.contains(q.id) { flagged.remove(q.id) } else { flagged.insert(q.id) } }
    public func goTo(_ i: Int) { index = min(max(0, i), max(0, questions.count - 1)) }

    public func submit(auto: Bool = false, now: Millis = nowMillis()) {
        guard !finished else { return }
        finished = true
        autoSubmitted = auto
        elapsedSec = Int((now - startedAt) / 1000)
        items = questions.map { q in
            let answered = isAnswered(q)
            let c: Bool?
            if !answered { c = false }
            else if q.type == .short { c = nil } // 交給使用者自評
            else if q.type == .fill { c = Grader.gradeFill(q, input: texts[q.id] ?? "") }
            else { c = Grader.gradeChoice(q, selected: selected[q.id] ?? []) }
            return ExamItem(question: q, answered: answered, correct: c, flagged: flagged.contains(q.id))
        }
        onCue?(.finish)
        // 未作答也算答錯，收進錯題本
        for it in items { if let c = it.correct { library.recordAnswer(it.question.id, correct: c, mode: .exam, at: now) } }
        resultId = library.addExam(result(now: now))
    }

    /// 簡答題自評（可改判，作答紀錄只記第一次）
    public func gradeShort(_ q: Question, _ ok: Bool) {
        let first = selfGrades[q.id] == nil
        selfGrades[q.id] = ok
        if first { library.recordAnswer(q.id, correct: ok, mode: .exam) }
        if let id = resultId {
            var r = result(now: library.exams.first { $0.id == id }?.finishedAt ?? nowMillis())
            r.id = id
            library.updateExam(r)
        }
    }

    public func correctOf(_ item: ExamItem) -> Bool? { item.correct ?? selfGrades[item.question.id] }
    public var correctCount: Int { items.filter { correctOf($0) == true }.count }
    public var pendingShort: [ExamItem] { items.filter { $0.correct == nil && selfGrades[$0.question.id] == nil } }
    public var score: Int { items.isEmpty ? 0 : Int((Double(correctCount) * 100 / Double(items.count)).rounded()) }
    public var wrongIds: [Int64] { items.filter { correctOf($0) == false }.map(\.question.id) }

    private func result(now: Millis) -> ExamResult {
        ExamResult(id: 0, bankId: request.bankId, bankName: request.bankName, startedAt: startedAt, finishedAt: now,
                   timeLimitSec: request.timeLimitSec, durationSec: elapsedSec, total: items.count,
                   correct: correctCount, unanswered: items.filter { !$0.answered }.count)
    }
}

public func formatClock(_ sec: Int) -> String { String(format: "%d:%02d", sec / 60, sec % 60) }
