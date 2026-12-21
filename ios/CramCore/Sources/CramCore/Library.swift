import Foundation
import Observation

public enum ThemeMode: String, Codable, CaseIterable, Sendable {
    case system = "SYSTEM", light = "LIGHT", dark = "DARK"
    public var label: String { switch self { case .system: "跟隨系統"; case .light: "淺色"; case .dark: "深色" } }
}

/// App 設定（跟著資料一起存檔、一起備份）
public struct Settings: Codable, Equatable, Sendable {
    public var theme: ThemeMode = .system
    public var soundEnabled = true
    public var hapticsEnabled = true
    /// 刷題時每次打亂選擇題的選項順序
    public var shuffleOptions = true
    /// 錯題連續答對幾次後自動移出錯題本
    public var masteryThreshold = 2
    /// 閱讀字體大小倍率
    public var fontScale = 1.0
    public init() {}
}

/// 題目來源篩選（題庫設定頁）
public enum QuestionSource: String, CaseIterable, Sendable {
    case all, unanswered, wrongBook, everWrong, starred
    public var label: String {
        switch self {
        case .all: "全部"; case .unanswered: "未作答"; case .wrongBook: "錯題本"; case .everWrong: "曾答錯"; case .starred: "已收藏"
        }
    }
    public func matches(_ q: Question) -> Bool {
        switch self {
        case .all: true
        case .unanswered: q.attempts == 0
        case .wrongBook: q.inWrongBook
        case .everWrong: q.wrongCount > 0
        case .starred: q.starred
        }
    }
}

public struct BankSummary: Identifiable, Sendable {
    public let bank: Bank
    public let total: Int
    public let answered: Int
    public let wrong: Int
    public var id: Int64 { bank.id }
}

public struct ChapterSummary: Identifiable, Sendable {
    public let chapter: String
    public let total: Int
    public let answered: Int
    public let wrong: Int
    public var id: String { chapter }
}

public struct BankStat: Identifiable, Sendable {
    public let bankId: Int64
    public let name: String
    public let total: Int
    public let answered: Int
    public let wrong: Int
    public let attempts: Int
    public let correct: Int
    public var id: Int64 { bankId }
    public var accuracy: Double { attempts == 0 ? 0 : Double(correct) / Double(attempts) }
}

/// 存檔內容
struct LibraryData: Codable {
    var version = 1
    var nextId: Int64 = 1
    var banks: [Bank] = []
    var questions: [Question] = []
    var folders: [Folder] = []
    var notes: [Note] = []
    var logs: [AnswerLog] = []
    var exams: [ExamResult] = []
    var settings = Settings()
    /// Android 版的學習計畫：iOS 暫不支援，但保留下來，備份回 Android 時不會遺失
    var plans: [PlanDTO] = []
}

/// 所有資料與操作。畫面直接觀察這個物件（@Observable）。
@Observable
public final class Library {
    public private(set) var banks: [Bank] = []
    /// 依 id 存放題目
    public private(set) var questionsById: [Int64: Question] = [:]
    public private(set) var folders: [Folder] = []
    public private(set) var notes: [Note] = []
    public private(set) var logs: [AnswerLog] = []
    public private(set) var exams: [ExamResult] = []
    public var settings = Settings() { didSet { if settings != oldValue { changed() } } }
    var plans: [PlanDTO] = []
    private var nextId: Int64 = 1

    /// 每題上次顯示的選項順序：下次出題時避開，確保位置有變（不存檔）
    @ObservationIgnored public var lastOptionOrder: [Int64: [Int]] = [:]

    /// 資料變更時呼叫（App 用來延遲存檔）
    @ObservationIgnored public var onChange: (() -> Void)?
    /// 存檔位置；nil = 只在記憶體（測試用）
    @ObservationIgnored public let fileURL: URL?

    public init(fileURL: URL? = nil) {
        self.fileURL = fileURL
        if let fileURL, let data = try? Data(contentsOf: fileURL), let d = try? JSONDecoder().decode(LibraryData.self, from: data) {
            apply(d)
        }
    }

    private func apply(_ d: LibraryData) {
        nextId = d.nextId; banks = d.banks; folders = d.folders; notes = d.notes
        logs = d.logs; exams = d.exams; settings = d.settings; plans = d.plans
        questionsById = Dictionary(d.questions.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    }

    private var snapshot: LibraryData {
        LibraryData(nextId: nextId, banks: banks, questions: questionsById.values.sorted { $0.id < $1.id },
                    folders: folders, notes: notes, logs: logs, exams: exams, settings: settings, plans: plans)
    }

    /// 寫入檔案（原子寫入，避免寫到一半當機毀損）
    public func save() throws {
        guard let fileURL else { return }
        try FileManager.default.createDirectory(at: fileURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(snapshot).write(to: fileURL, options: .atomic)
    }

    private func changed() { onChange?() }

    private func newId() -> Int64 { defer { nextId += 1 }; return nextId }

    // MARK: - 題庫查詢

    public func bank(_ id: Int64) -> Bank? { banks.first { $0.id == id } }

    public func question(_ id: Int64) -> Question? { questionsById[id] }

    /// 依傳入順序回傳題目
    public func questions(ids: [Int64]) -> [Question] { ids.compactMap { questionsById[$0] } }

    public func questions(bankId: Int64) -> [Question] {
        questionsById.values.filter { $0.bankId == bankId }.sorted { $0.orderInBank != $1.orderInBank ? $0.orderInBank < $1.orderInBank : $0.id < $1.id }
    }

    public var bankSummaries: [BankSummary] {
        var agg: [Int64: (Int, Int, Int)] = [:]
        for q in questionsById.values {
            let a = agg[q.bankId] ?? (0, 0, 0)
            agg[q.bankId] = (a.0 + 1, a.1 + (q.attempts > 0 ? 1 : 0), a.2 + (q.inWrongBook ? 1 : 0))
        }
        return banks.sorted { $0.createdAt > $1.createdAt }.map { b in
            let a = agg[b.id] ?? (0, 0, 0)
            return BankSummary(bank: b, total: a.0, answered: a.1, wrong: a.2)
        }
    }

    /// 章節依第一次出現的題號排序
    public func chapters(bankId: Int64) -> [ChapterSummary] {
        var order: [String] = []
        var agg: [String: (Int, Int, Int)] = [:]
        for q in questions(bankId: bankId) {
            if agg[q.chapter] == nil { order.append(q.chapter) }
            let a = agg[q.chapter] ?? (0, 0, 0)
            agg[q.chapter] = (a.0 + 1, a.1 + (q.attempts > 0 ? 1 : 0), a.2 + (q.inWrongBook ? 1 : 0))
        }
        return order.map { c in let a = agg[c]!; return ChapterSummary(chapter: c, total: a.0, answered: a.1, wrong: a.2) }
    }

    /// 錯題本：最近答錯的在前
    public var wrongQuestions: [Question] {
        questionsById.values.filter(\.inWrongBook).sorted { ($0.lastAnsweredAt ?? 0) > ($1.lastAnsweredAt ?? 0) }
    }

    public var wrongCount: Int { questionsById.values.reduce(0) { $0 + ($1.inWrongBook ? 1 : 0) } }

    // MARK: - 題庫操作

    /// targetBankId 為 nil 時建立新題庫；否則附加到既有題庫
    @discardableResult
    public func importQuestions(bankName: String, description: String = "", _ parsed: [ParsedQuestion], into targetBankId: Int64? = nil) -> Int64 {
        let bankId: Int64
        if let t = targetBankId, bank(t) != nil { bankId = t } else {
            bankId = newId()
            banks.append(Bank(id: bankId, name: bankName, description: description))
        }
        let start = (questionsById.values.filter { $0.bankId == bankId }.map(\.orderInBank).max() ?? -1) + 1
        for (i, p) in parsed.enumerated() {
            let id = newId()
            questionsById[id] = Question(id: id, bankId: bankId, chapter: p.chapter, type: p.type, stem: p.stem,
                                         options: p.options, answers: p.answers, explanation: p.explanation, orderInBank: start + i)
        }
        changed()
        return bankId
    }

    public func renameBank(_ id: Int64, to name: String) {
        guard let i = banks.firstIndex(where: { $0.id == id }) else { return }
        banks[i].name = name; changed()
    }

    public func deleteBanks(_ ids: Set<Int64>) {
        banks.removeAll { ids.contains($0.id) }
        questionsById = questionsById.filter { !ids.contains($0.value.bankId) }
        for i in notes.indices where notes[i].quizBankId.map(ids.contains) == true { notes[i].quizBankId = nil }
        changed()
    }

    public func resetStats(bankIds: Set<Int64>? = nil) {
        for (id, q) in questionsById where bankIds?.contains(q.bankId) ?? true {
            var n = q
            n.attempts = 0; n.correctCount = 0; n.wrongCount = 0; n.lastAnsweredAt = nil; n.lastResultCorrect = nil
            n.inWrongBook = false; n.reviewStreak = 0
            questionsById[id] = n
        }
        if let bankIds { logs.removeAll { bankIds.contains($0.bankId) } } else { logs = []; exams = [] }
        changed()
    }

    /// 記錄一次作答並套用錯題本規則：答錯 → 進錯題本；錯題連續答對達門檻 → 移出
    public func recordAnswer(_ questionId: Int64, correct: Bool, mode: AnswerMode = .practice, at time: Millis = nowMillis()) {
        guard var q = questionsById[questionId] else { return }
        logs.append(AnswerLog(questionId: q.id, bankId: q.bankId, chapter: q.chapter, correct: correct, answeredAt: time, mode: mode))
        if !correct {
            q.inWrongBook = true; q.reviewStreak = 0
        } else if q.inWrongBook {
            q.reviewStreak += 1
            if q.reviewStreak >= settings.masteryThreshold { q.inWrongBook = false; q.reviewStreak = 0 }
        }
        q.attempts += 1
        if correct { q.correctCount += 1 } else { q.wrongCount += 1 }
        q.lastAnsweredAt = time
        q.lastResultCorrect = correct
        questionsById[questionId] = q
        changed()
    }

    public func setStarred(_ id: Int64, _ v: Bool) { update(id) { $0.starred = v } }
    public func setInWrongBook(_ id: Int64, _ v: Bool) { update(id) { $0.inWrongBook = v; $0.reviewStreak = 0 } }

    private func update(_ id: Int64, _ f: (inout Question) -> Void) {
        guard var q = questionsById[id] else { return }
        f(&q); questionsById[id] = q; changed()
    }

    // MARK: - 模擬考

    @discardableResult
    public func addExam(_ r: ExamResult) -> Int64 {
        var e = r; e.id = newId(); exams.append(e); changed(); return e.id
    }

    public func updateExam(_ r: ExamResult) {
        guard let i = exams.firstIndex(where: { $0.id == r.id }) else { return }
        exams[i] = r; changed()
    }

    // MARK: - 筆記與資料夾

    public func note(_ id: Int64) -> Note? { notes.first { $0.id == id } }

    public func folder(_ id: Int64) -> Folder? { folders.first { $0.id == id } }

    public func subfolders(of parent: Int64?) -> [Folder] {
        folders.filter { $0.parentId == parent }.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    /// 最近更新的在前
    public func notes(in folder: Int64?) -> [Note] {
        notes.filter { $0.folderId == folder }.sorted { $0.updatedAt > $1.updatedAt }
    }

    /// 資料夾路徑（最上層在前）
    public func folderPath(_ id: Int64?) -> [Folder] {
        var path: [Folder] = []
        var cur = id
        var guardCount = 0
        while let c = cur, let f = folder(c), guardCount < 64 { path.insert(f, at: 0); cur = f.parentId; guardCount += 1 }
        return path
    }

    @discardableResult
    public func createFolder(_ name: String, parent: Int64?) -> Int64 {
        let id = newId(); folders.append(Folder(id: id, parentId: parent, name: name)); changed(); return id
    }

    public func renameFolder(_ id: Int64, to name: String) {
        guard let i = folders.firstIndex(where: { $0.id == id }) else { return }
        folders[i].name = name; changed()
    }

    /// 刪除資料夾：連同裡面的子資料夾與筆記一起刪除
    public func deleteFolders(_ ids: Set<Int64>) {
        var all = ids
        var grew = true
        while grew {
            let more = Set(folders.filter { $0.parentId.map(all.contains) == true }.map(\.id))
            grew = !more.isSubset(of: all)
            all.formUnion(more)
        }
        deleteNotes(Set(notes.filter { $0.folderId.map(all.contains) == true }.map(\.id)))
        folders.removeAll { all.contains($0.id) }
        changed()
    }

    /// 移動筆記與資料夾（資料夾不能移到自己裡面）
    public func move(notes noteIds: Set<Int64>, folders folderIds: Set<Int64>, to target: Int64?) {
        let targetPath = Set(folderPath(target).map(\.id))
        for i in folders.indices where folderIds.contains(folders[i].id) && !targetPath.contains(folders[i].id) {
            folders[i].parentId = target
        }
        for i in notes.indices where noteIds.contains(notes[i].id) { notes[i].folderId = target }
        changed()
    }

    @discardableResult
    public func createNote(title: String, content: String, folder: Int64?) -> Int64 {
        let id = newId()
        notes.append(Note(id: id, folderId: folder, title: title, content: content))
        syncQuizzes(noteId: id)
        changed()
        return id
    }

    public func updateNote(_ id: Int64, title: String, content: String) {
        guard let i = notes.firstIndex(where: { $0.id == id }) else { return }
        notes[i].title = title; notes[i].content = content; notes[i].updatedAt = nowMillis()
        syncQuizzes(noteId: id)
        changed()
    }

    public func deleteNotes(_ ids: Set<Int64>) {
        let quizBanks = Set(notes.filter { ids.contains($0.id) }.compactMap(\.quizBankId))
        notes.removeAll { ids.contains($0.id) }
        if !quizBanks.isEmpty { deleteBanks(quizBanks) }
        changed()
    }

    /// 閱讀狀態（開啟時間、頁碼、頁數、閱讀模式）——不改「更新時間」
    public func updateReading(_ id: Int64, _ f: (inout Note) -> Void) {
        guard let i = notes.firstIndex(where: { $0.id == id }) else { return }
        var n = notes[i]; f(&n)
        if n != notes[i] { notes[i] = n; changed() }
    }

    public func setSectionCompleted(_ id: Int64, title: String, _ done: Bool) {
        updateReading(id) { if done { $0.completed.insert(title) } else { $0.completed.remove(title) } }
    }

    /// 筆記內嵌小測驗 → 題庫「📖 筆記名稱」，章節 = 小節標題。
    /// 以「小節＋題目文字」比對：沒變的題目保留作答紀錄。回傳題目總數。
    @discardableResult
    public func syncQuizzes(noteId: Int64) -> Int {
        guard let ni = notes.firstIndex(where: { $0.id == noteId }) else { return 0 }
        let note = notes[ni]
        let quizzes = NoteQuiz.extract(note.content).filter { !$0.questions.isEmpty }
        var bankId = note.quizBankId.flatMap { bank($0) != nil ? $0 : nil }
        if quizzes.isEmpty {
            if let b = bankId { banks.removeAll { $0.id == b }; questionsById = questionsById.filter { $0.value.bankId != b } }
            notes[ni].quizBankId = nil
            return 0
        }
        let name = "📖 \(note.title)"
        if let b = bankId { if let i = banks.firstIndex(where: { $0.id == b }) { banks[i].name = name } } else {
            let b = newId()
            banks.append(Bank(id: b, name: name, description: "筆記「\(note.title)」各小節的小測驗（自動建立）"))
            bankId = b
        }
        let bid = bankId!
        var existing: [String: Question] = [:]
        for q in questionsById.values where q.bankId == bid { existing["\(q.chapter)\u{1}\(q.stem.trimmed)"] = q }
        var keep = Set<Int64>()
        var order = 0
        for sq in quizzes {
            for pq in sq.questions {
                if var old = existing["\(sq.section)\u{1}\(pq.stem.trimmed)"] {
                    keep.insert(old.id)
                    old.type = pq.type; old.options = pq.options; old.answers = pq.answers
                    old.explanation = pq.explanation; old.orderInBank = order
                    questionsById[old.id] = old
                } else {
                    let id = newId()
                    questionsById[id] = Question(id: id, bankId: bid, chapter: sq.section, type: pq.type, stem: pq.stem,
                                                 options: pq.options, answers: pq.answers, explanation: pq.explanation, orderInBank: order)
                    keep.insert(id)
                }
                order += 1
            }
        }
        for q in existing.values where !keep.contains(q.id) { questionsById[q.id] = nil }
        notes[ni].quizBankId = bid
        return order
    }

    /// 小節小測驗的題目 id（依題號）
    public func quizQuestionIds(noteId: Int64, section: String) -> [Int64] {
        guard let b = note(noteId)?.quizBankId else { return [] }
        return questions(bankId: b).filter { $0.chapter == section }.map(\.id)
    }

    // MARK: - 統計

    public var activeDays: Set<String> { Set(logs.map { StatsCalc.dayKey(Date(millis: $0.answeredAt)) }) }

    public var chapterStats: [ChapterStat] {
        var agg: [String: (Int64, String, Int, Int)] = [:]
        for l in logs {
            let k = "\(l.bankId)\u{1}\(l.chapter)"
            let a = agg[k] ?? (l.bankId, l.chapter, 0, 0)
            agg[k] = (a.0, a.1, a.2 + 1, a.3 + (l.correct ? 1 : 0))
        }
        var counts: [String: Int] = [:]
        for q in questionsById.values { counts["\(q.bankId)\u{1}\(q.chapter)", default: 0] += 1 }
        return agg.compactMap { k, a in
            guard let b = bank(a.0) else { return nil }
            return ChapterStat(bankId: a.0, bankName: b.name, chapter: a.1, attempts: a.2, correct: a.3, questions: counts[k] ?? 0)
        }
    }

    public var bankStats: [BankStat] {
        bankSummaries.map { s in
            let ls = logs.filter { $0.bankId == s.bank.id }
            return BankStat(bankId: s.bank.id, name: s.bank.name, total: s.total, answered: s.answered, wrong: s.wrong,
                            attempts: ls.count, correct: ls.filter(\.correct).count)
        }
    }

    /// 筆記學習進度：（完成小節數, 總小節數）
    public var lessonProgress: (done: Int, total: Int) {
        notes.reduce((0, 0)) { ($0.0 + $1.completedCount, $0.1 + $1.pageCount) }
    }

    // MARK: - 備份

    public func exportBackup(appVersion: String) -> BackupFile {
        BackupFile.from(snapshot, appVersion: appVersion)
    }

    /// replace = 先清空現有資料再還原（並套用備份中的設定）；false = 合併
    public func restore(_ f: BackupFile, replace: Bool) {
        var d = snapshot
        if replace { d = LibraryData(nextId: nextId); d.settings = settings }
        f.merge(into: &d, replace: replace)
        apply(d)
        changed()
    }
}
