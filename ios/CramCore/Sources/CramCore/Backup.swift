import Foundation

// 備份檔格式（JSON）——與 Android 版完全相同，兩邊可以互相還原。
// 欄位用 Optional 讀取，缺少的欄位給預設值，才能讀舊版或另一個平台的備份。

public struct BackupError: Error, LocalizedError, Equatable {
    public let message: String
    public var errorDescription: String? { message }
}

struct BankDTO: Codable { var id: Int64; var name: String; var description: String?; var createdAt: Int64? }

struct QuestionDTO: Codable {
    var id: Int64; var bankId: Int64; var chapter: String; var type: String; var stem: String
    var options: [String]?; var answers: [String]?; var explanation: String?; var orderInBank: Int?
    var attempts: Int?; var correctCount: Int?; var wrongCount: Int?; var lastAnsweredAt: Int64?
    var lastResultCorrect: Bool?; var inWrongBook: Bool?; var reviewStreak: Int?; var starred: Bool?
}

struct FolderDTO: Codable { var id: Int64; var parentId: Int64?; var name: String; var createdAt: Int64? }

struct NoteDTO: Codable {
    var id: Int64; var folderId: Int64?; var title: String; var content: String
    var createdAt: Int64?; var updatedAt: Int64?; var lastOpenedAt: Int64?; var readPosition: Int?
    var viewMode: Int?; var lessonPage: Int?; var completedPages: String?; var pageCount: Int?
    var sourceType: Int?; var sourcePath: String?
}

struct AnswerLogDTO: Codable { var questionId: Int64; var bankId: Int64; var chapter: String; var correct: Bool; var answeredAt: Int64; var mode: Int? }

struct ExamDTO: Codable {
    var bankId: Int64; var bankName: String; var startedAt: Int64; var finishedAt: Int64; var timeLimitSec: Int?
    var durationSec: Int?; var total: Int; var correct: Int; var unanswered: Int?
}

/// Android 的學習計畫（iOS 尚未支援，原樣保留）
struct PlanDTO: Codable, Equatable {
    var title: String; var type: Int?; var date: Int64; var timeMinutes: Int?; var note: String?
    var linkType: Int?; var linkId: Int64?; var done: Bool?; var reminderMinutes: Int?; var syncCalendar: Bool?; var createdAt: Int64?
}

public struct BackupFile: Codable {
    public static let appId = "CramTool"
    public static let format = 1

    var app: String?
    var format: Int?
    var exportedAt: Int64?
    var appVersion: String?
    var banks: [BankDTO]?
    var questions: [QuestionDTO]?
    var folders: [FolderDTO]?
    var notes: [NoteDTO]?
    var answerLog: [AnswerLogDTO]?
    var exams: [ExamDTO]?
    var plans: [PlanDTO]?
    var settings: [String: String]?

    public func encoded() throws -> Data {
        let e = JSONEncoder()
        e.outputFormatting = [.sortedKeys]
        return try e.encode(self)
    }

    public static func decode(_ data: Data) throws -> BackupFile {
        guard let f = try? JSONDecoder().decode(BackupFile.self, from: data) else {
            throw BackupError(message: "這不是 CramTool 備份檔，或檔案已損壞")
        }
        if f.app != appId { throw BackupError(message: "這不是 CramTool 備份檔") }
        if (f.format ?? 1) > format { throw BackupError(message: "備份檔來自較新版本的 App，請先更新 App") }
        return f
    }

    /// 摘要文字：「2 個題庫（30 題）、1 個資料夾、3 篇筆記」
    public var summary: String {
        var s = "\(banks?.count ?? 0) 個題庫（\(questions?.count ?? 0) 題）、\(folders?.count ?? 0) 個資料夾、\(notes?.count ?? 0) 篇筆記"
        if let e = exams, !e.isEmpty { s += "、\(e.count) 次模擬考" }
        if let p = plans, !p.isEmpty { s += "、\(p.count) 個計畫" }
        return s
    }

    static func from(_ d: LibraryData, appVersion: String) -> BackupFile {
        BackupFile(
            app: appId, format: format, exportedAt: nowMillis(), appVersion: appVersion,
            banks: d.banks.map { BankDTO(id: $0.id, name: $0.name, description: $0.description, createdAt: $0.createdAt) },
            questions: d.questions.map { q in
                QuestionDTO(id: q.id, bankId: q.bankId, chapter: q.chapter, type: q.type.rawValue, stem: q.stem, options: q.options,
                            answers: q.answers, explanation: q.explanation, orderInBank: q.orderInBank, attempts: q.attempts,
                            correctCount: q.correctCount, wrongCount: q.wrongCount, lastAnsweredAt: q.lastAnsweredAt,
                            lastResultCorrect: q.lastResultCorrect, inWrongBook: q.inWrongBook, reviewStreak: q.reviewStreak, starred: q.starred)
            },
            folders: d.folders.map { FolderDTO(id: $0.id, parentId: $0.parentId, name: $0.name, createdAt: $0.createdAt) },
            notes: d.notes.map { n in
                NoteDTO(id: n.id, folderId: n.folderId, title: n.title, content: n.content, createdAt: n.createdAt, updatedAt: n.updatedAt,
                        lastOpenedAt: n.lastOpenedAt, readPosition: 0, viewMode: n.viewMode, lessonPage: n.lessonPage,
                        completedPages: n.completed.sorted().joined(separator: "\n"), pageCount: n.pageCount, sourceType: 0, sourcePath: nil)
            },
            answerLog: d.logs.map { AnswerLogDTO(questionId: $0.questionId, bankId: $0.bankId, chapter: $0.chapter, correct: $0.correct,
                                                 answeredAt: $0.answeredAt, mode: $0.mode.rawValue) },
            exams: d.exams.map { ExamDTO(bankId: $0.bankId, bankName: $0.bankName, startedAt: $0.startedAt, finishedAt: $0.finishedAt,
                                         timeLimitSec: $0.timeLimitSec, durationSec: $0.durationSec, total: $0.total,
                                         correct: $0.correct, unanswered: $0.unanswered) },
            plans: d.plans,
            settings: [
                "themeMode": d.settings.theme.rawValue,
                "soundEnabled": String(d.settings.soundEnabled),
                "hapticsEnabled": String(d.settings.hapticsEnabled),
                "shuffleOptions": String(d.settings.shuffleOptions),
                "masteryThreshold": String(d.settings.masteryThreshold),
                "fontScale": String(d.settings.fontScale),
            ])
    }

    /// 把備份加進資料（id 全部重新編號，題目、筆記、作答紀錄的對應關係跟著換）
    func merge(into d: inout LibraryData, replace: Bool) {
        func newId() -> Int64 { defer { d.nextId += 1 }; return d.nextId }
        var bankMap: [Int64: Int64] = [:]
        for b in banks ?? [] {
            let id = newId(); bankMap[b.id] = id
            d.banks.append(Bank(id: id, name: b.name, description: b.description ?? "", createdAt: b.createdAt ?? nowMillis()))
        }
        var qMap: [Int64: Int64] = [:]
        for q in questions ?? [] {
            guard let b = bankMap[q.bankId] else { continue }
            let id = newId(); qMap[q.id] = id
            var n = Question(id: id, bankId: b, chapter: q.chapter, type: QuestionType(rawValue: q.type) ?? .single, stem: q.stem,
                             options: q.options ?? [], answers: q.answers ?? [], explanation: q.explanation ?? "", orderInBank: q.orderInBank ?? 0)
            n.attempts = q.attempts ?? 0; n.correctCount = q.correctCount ?? 0; n.wrongCount = q.wrongCount ?? 0
            n.lastAnsweredAt = q.lastAnsweredAt; n.lastResultCorrect = q.lastResultCorrect
            n.inWrongBook = q.inWrongBook ?? false; n.reviewStreak = q.reviewStreak ?? 0; n.starred = q.starred ?? false
            d.questions.append(n)
        }
        for l in answerLog ?? [] {
            d.logs.append(AnswerLog(questionId: qMap[l.questionId] ?? -1, bankId: bankMap[l.bankId] ?? -1, chapter: l.chapter,
                                    correct: l.correct, answeredAt: l.answeredAt, mode: AnswerMode(rawValue: l.mode ?? 0) ?? .practice))
        }
        for e in exams ?? [] {
            d.exams.append(ExamResult(id: newId(), bankId: bankMap[e.bankId] ?? -1, bankName: e.bankName, startedAt: e.startedAt,
                                      finishedAt: e.finishedAt, timeLimitSec: e.timeLimitSec ?? 0, durationSec: e.durationSec ?? 0,
                                      total: e.total, correct: e.correct, unanswered: e.unanswered ?? 0))
        }
        var fMap: [Int64: Int64] = [:]
        for f in folders ?? [] { fMap[f.id] = newId() }
        for f in folders ?? [] {
            d.folders.append(Folder(id: fMap[f.id]!, parentId: f.parentId.flatMap { fMap[$0] }, name: f.name, createdAt: f.createdAt ?? nowMillis()))
        }
        var nMap: [Int64: Int64] = [:]
        for n in notes ?? [] {
            let id = newId(); nMap[n.id] = id
            // PDF／Word／PPT 匯入的筆記在 iOS 只保留轉出的文字（原始檔留在原本的手機上）
            var note = Note(id: id, folderId: n.folderId.flatMap { fMap[$0] }, title: n.title, content: n.content, createdAt: n.createdAt ?? nowMillis())
            note.updatedAt = n.updatedAt ?? note.createdAt
            note.lastOpenedAt = n.lastOpenedAt
            note.viewMode = n.viewMode ?? 0
            note.lessonPage = n.lessonPage ?? 0
            note.completed = Set((n.completedPages ?? "").components(separatedBy: "\n").filter { !$0.isBlank })
            note.pageCount = n.pageCount ?? 0
            d.notes.append(note)
        }
        for p in plans ?? [] {
            var np = p
            switch p.linkType ?? 0 {
            case 1: np.linkId = p.linkId.flatMap { bankMap[$0] }
            case 2: np.linkId = p.linkId.flatMap { nMap[$0] }
            default: break
            }
            if np.linkId == nil { np.linkType = 0 }
            np.syncCalendar = false
            d.plans.append(np)
        }
        if replace, let s = settings {
            if let v = s["themeMode"].flatMap(ThemeMode.init(rawValue:)) { d.settings.theme = v }
            if let v = s["soundEnabled"].flatMap(Bool.init) { d.settings.soundEnabled = v }
            if let v = s["hapticsEnabled"].flatMap(Bool.init) { d.settings.hapticsEnabled = v }
            if let v = s["shuffleOptions"].flatMap(Bool.init) { d.settings.shuffleOptions = v }
            if let v = s["masteryThreshold"].flatMap(Int.init), (1...10).contains(v) { d.settings.masteryThreshold = v }
            if let v = s["fontScale"].flatMap(Double.init), (0.5...3).contains(v) { d.settings.fontScale = v }
        }
    }
}
