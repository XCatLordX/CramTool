import Foundation

public enum QuestionType: String, Codable, CaseIterable, Sendable {
    case single = "SINGLE", multiple = "MULTIPLE", trueFalse = "TRUE_FALSE", fill = "FILL", short = "SHORT"

    public var label: String {
        switch self {
        case .single: "單選"
        case .multiple: "多選"
        case .trueFalse: "是非"
        case .fill: "填空"
        case .short: "簡答"
        }
    }

    public var isChoice: Bool { self == .single || self == .multiple || self == .trueFalse }
}

/// 毫秒時間戳（與 Android 版備份格式一致）
public typealias Millis = Int64

public extension Date {
    var millis: Millis { Millis((timeIntervalSince1970 * 1000).rounded()) }
    init(millis: Millis) { self.init(timeIntervalSince1970: TimeInterval(millis) / 1000) }
}

public func nowMillis() -> Millis { Date().millis }

public struct Bank: Codable, Identifiable, Hashable, Sendable {
    public var id: Int64
    public var name: String
    public var description: String
    public var createdAt: Millis

    public init(id: Int64, name: String, description: String = "", createdAt: Millis = nowMillis()) {
        self.id = id; self.name = name; self.description = description; self.createdAt = createdAt
    }
}

/// 題目＋作答統計。
///
/// answers 的意義依題型而定：
///  - 單選／多選／是非：正確選項的索引（0 起算）字串，例如 ["0","2"]
///  - 填空：所有可接受的答案文字
///  - 簡答：參考答案（一筆）
public struct Question: Codable, Identifiable, Hashable, Sendable {
    public var id: Int64
    public var bankId: Int64
    public var chapter: String
    public var type: QuestionType
    public var stem: String
    public var options: [String]
    public var answers: [String]
    public var explanation: String
    public var orderInBank: Int
    // ---- 統計 ----
    public var attempts: Int = 0
    public var correctCount: Int = 0
    public var wrongCount: Int = 0
    public var lastAnsweredAt: Millis? = nil
    public var lastResultCorrect: Bool? = nil
    /// 是否在錯題本中
    public var inWrongBook: Bool = false
    /// 進入錯題本後連續答對的次數，達門檻即自動移出
    public var reviewStreak: Int = 0
    public var starred: Bool = false

    public init(id: Int64, bankId: Int64, chapter: String, type: QuestionType, stem: String,
                options: [String], answers: [String], explanation: String, orderInBank: Int) {
        self.id = id; self.bankId = bankId; self.chapter = chapter; self.type = type; self.stem = stem
        self.options = options; self.answers = answers; self.explanation = explanation; self.orderInBank = orderInBank
    }

    public var correctIndices: Set<Int> { Set(answers.compactMap { Int($0) }) }
}

public struct Folder: Codable, Identifiable, Hashable, Sendable {
    public var id: Int64
    public var parentId: Int64?
    public var name: String
    public var createdAt: Millis

    public init(id: Int64, parentId: Int64? = nil, name: String, createdAt: Millis = nowMillis()) {
        self.id = id; self.parentId = parentId; self.name = name; self.createdAt = createdAt
    }
}

public struct Note: Codable, Identifiable, Hashable, Sendable {
    public var id: Int64
    public var folderId: Int64?
    public var title: String
    public var content: String
    public var createdAt: Millis
    public var updatedAt: Millis
    public var lastOpenedAt: Millis? = nil
    /// 閱讀模式：0 = 自動（有多個小節就分頁）、1 = 捲動、2 = 分頁
    public var viewMode: Int = 0
    /// 分頁模式目前所在頁
    public var lessonPage: Int = 0
    /// 已完成的小節標題（用標題而非頁碼，編輯筆記後仍對得上）
    public var completed: Set<String> = []
    /// 分頁後的總頁數（列表顯示學習進度用）
    public var pageCount: Int = 0
    /// 筆記內嵌小測驗（```quiz 區塊）自動建立的題庫
    public var quizBankId: Int64? = nil

    public init(id: Int64, folderId: Int64? = nil, title: String, content: String, createdAt: Millis = nowMillis()) {
        self.id = id; self.folderId = folderId; self.title = title; self.content = content
        self.createdAt = createdAt; self.updatedAt = createdAt
    }

    public var completedCount: Int { min(completed.count, pageCount) }
}

public enum AnswerMode: Int, Codable, Sendable { case practice = 0, exam = 1 }

/// 每一次作答的紀錄（學習統計用）
public struct AnswerLog: Codable, Hashable, Sendable {
    public var questionId: Int64
    public var bankId: Int64
    public var chapter: String
    public var correct: Bool
    public var answeredAt: Millis
    public var mode: AnswerMode

    public init(questionId: Int64, bankId: Int64, chapter: String, correct: Bool, answeredAt: Millis = nowMillis(), mode: AnswerMode = .practice) {
        self.questionId = questionId; self.bankId = bankId; self.chapter = chapter
        self.correct = correct; self.answeredAt = answeredAt; self.mode = mode
    }
}

/// 一次模擬考的成績
public struct ExamResult: Codable, Identifiable, Hashable, Sendable {
    public var id: Int64
    public var bankId: Int64
    public var bankName: String
    public var startedAt: Millis
    public var finishedAt: Millis
    /// 0 = 不限時
    public var timeLimitSec: Int
    public var durationSec: Int
    public var total: Int
    public var correct: Int
    public var unanswered: Int

    public init(id: Int64, bankId: Int64, bankName: String, startedAt: Millis, finishedAt: Millis,
                timeLimitSec: Int, durationSec: Int, total: Int, correct: Int, unanswered: Int) {
        self.id = id; self.bankId = bankId; self.bankName = bankName; self.startedAt = startedAt; self.finishedAt = finishedAt
        self.timeLimitSec = timeLimitSec; self.durationSec = durationSec; self.total = total; self.correct = correct; self.unanswered = unanswered
    }

    public var score: Int { total == 0 ? 0 : Int((Double(correct) * 100 / Double(total)).rounded()) }
}
