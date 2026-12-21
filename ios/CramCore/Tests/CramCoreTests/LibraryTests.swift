import XCTest
@testable import CramCore

final class LibraryTests: XCTestCase {
    func sampleLibrary() throws -> (Library, Int64) {
        let lib = Library()
        let r = try QuestionParser.parse(try sampleBankJSON())
        let id = lib.importQuestions(bankName: "資料結構", r.questions)
        return (lib, id)
    }

    func testImportAndChapters() throws {
        let (lib, id) = try sampleLibrary()
        XCTAssertEqual(lib.questions(bankId: id).count, 8)
        XCTAssertEqual(lib.bankSummaries.first?.total, 8)
        XCTAssertFalse(lib.chapters(bankId: id).isEmpty)
        // 附加到同一題庫，題號接續
        lib.importQuestions(bankName: "x", [ParsedQuestion(chapter: "新", type: .fill, stem: "s", options: [], answers: ["a"], explanation: "")], into: id)
        XCTAssertEqual(lib.questions(bankId: id).last?.orderInBank, 8)
        XCTAssertEqual(lib.chapters(bankId: id).last?.chapter, "新")
    }

    func testWrongBookRules() throws {
        let (lib, id) = try sampleLibrary()
        let q = lib.questions(bankId: id)[0].id
        lib.recordAnswer(q, correct: false)
        XCTAssertTrue(lib.question(q)!.inWrongBook)
        XCTAssertEqual(lib.wrongCount, 1)
        lib.recordAnswer(q, correct: true)
        XCTAssertTrue(lib.question(q)!.inWrongBook) // 門檻 2：答對一次還不移出
        lib.recordAnswer(q, correct: true)
        XCTAssertFalse(lib.question(q)!.inWrongBook)
        XCTAssertEqual(lib.question(q)!.attempts, 3)
        XCTAssertEqual(lib.logs.count, 3)
        lib.resetStats(bankIds: [id])
        XCTAssertEqual(lib.question(q)!.attempts, 0)
        XCTAssertTrue(lib.logs.isEmpty)
    }

    func testQuizSessionShufflesAndRecords() throws {
        let (lib, id) = try sampleLibrary()
        let ids = lib.questions(bankId: id).map(\.id)
        var rng = SeededRNG(5)
        let s = QuizSession(library: lib, request: QuizRequest(title: "t", questionIds: ids), rng: &rng)
        var cues: [Cue] = []
        s.onCue = { cues.append($0) }
        let q0 = s.current!
        XCTAssertNotEqual(s.order(for: q0), [0, 1, 2, 3])
        s.toggleOption(0) // O(1)：錯
        s.submit()
        XCTAssertEqual(s.correct, false)
        s.next()
        // 第二次刷：順序與上次不同
        let s2 = QuizSession(library: lib, request: QuizRequest(title: "t", questionIds: [q0.id]), rng: &rng)
        XCTAssertNotEqual(s2.order(for: q0), s.order(for: q0))
        // 關閉設定則維持原順序
        lib.settings.shuffleOptions = false
        XCTAssertEqual(QuizSession(library: lib, request: QuizRequest(title: "t", questionIds: [q0.id])).order(for: q0), [0, 1, 2, 3])

        s.input = "o(n log n)"
        if s.current!.type == .fill { s.submit(); XCTAssertEqual(s.correct, true) }
        s.finishEarly()
        XCTAssertTrue(s.finished)
        XCTAssertEqual(s.records.count, 2)
        XCTAssertEqual(cues.first, .wrong)
        XCTAssertEqual(cues.last, .finish)
        XCTAssertTrue(lib.question(q0.id)!.inWrongBook)
    }

    func testExamSession() throws {
        let (lib, id) = try sampleLibrary()
        let qs = lib.questions(bankId: id)
        var rng = SeededRNG(9)
        let e = ExamSession(library: lib, request: ExamRequest(bankId: id, bankName: "資料結構", questionIds: qs.map(\.id), timeLimitSec: 60, shuffleOptions: true), now: 0, rng: &rng)
        e.toggleOption(qs[0], 1) // 正確答案 B
        if let short = qs.first(where: { $0.type == .short }) { e.setText(short, "用兩個堆疊") }
        e.tick(now: 30_000)
        XCTAssertEqual(e.remainingSec, 30)
        XCTAssertFalse(e.finished)
        e.tick(now: 61_000) // 時間到自動交卷
        XCTAssertTrue(e.finished)
        XCTAssertTrue(e.autoSubmitted)
        XCTAssertEqual(e.correctCount, 1)
        XCTAssertEqual(lib.exams.count, 1)
        XCTAssertEqual(lib.exams[0].unanswered, qs.count - e.answeredCount)
        if let short = e.pendingShort.first {
            e.gradeShort(short.question, true)
            XCTAssertEqual(lib.exams[0].correct, 2)
            XCTAssertTrue(e.pendingShort.isEmpty)
        }
        XCTAssertEqual(lib.logs.filter { $0.mode == .exam }.count, lib.logs.count)
    }

    func testNotesFoldersAndQuizSync() throws {
        let lib = Library()
        let f = lib.createFolder("期中", parent: nil)
        let sub = lib.createFolder("Ch4", parent: f)
        let n = lib.createNote(title: "資料結構", content: Prompts.sample, folder: sub)
        let bankId = try XCTUnwrap(lib.note(n)?.quizBankId)
        XCTAssertEqual(lib.bank(bankId)?.name, "📖 資料結構")
        XCTAssertEqual(lib.questions(bankId: bankId).count, 9)
        let ids = lib.quizQuestionIds(noteId: n, section: "4.1 堆疊（Stack）")
        XCTAssertEqual(ids.count, 3)
        lib.recordAnswer(ids[0], correct: true)
        // 改了筆記但題目沒變：作答紀錄保留
        lib.updateNote(n, title: "資料結構", content: Prompts.sample + "\n補充")
        XCTAssertEqual(lib.question(ids[0])?.attempts, 1)
        XCTAssertEqual(lib.folderPath(sub).map(\.name), ["期中", "Ch4"])
        // 資料夾不能移進自己的子資料夾
        lib.move(notes: [], folders: [f], to: sub)
        XCTAssertNil(lib.folder(f)?.parentId)
        lib.move(notes: [n], folders: [], to: nil)
        XCTAssertNil(lib.note(n)?.folderId)
        // 拿掉小測驗：題庫一起刪除
        lib.updateNote(n, title: "資料結構", content: "# 沒有測驗")
        XCTAssertNil(lib.bank(bankId))
        lib.deleteFolders([f])
        XCTAssertTrue(lib.folders.isEmpty)
        XCTAssertEqual(lib.notes.count, 1)
    }

    func testSaveLoadAndBackupRoundTrip() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let url = dir.appendingPathComponent("library.json")
        let lib = Library(fileURL: url)
        let r = try QuestionParser.parse(try sampleBankJSON())
        let id = lib.importQuestions(bankName: "資料結構", r.questions)
        let q = lib.questions(bankId: id)[0].id
        lib.recordAnswer(q, correct: false)
        let f = lib.createFolder("夾", parent: nil)
        let n = lib.createNote(title: "筆記", content: Prompts.sample, folder: f)
        lib.setSectionCompleted(n, title: "導讀", true)
        lib.settings.masteryThreshold = 3
        try lib.save()

        let again = Library(fileURL: url)
        XCTAssertEqual(again.questions(bankId: id).count, 8)
        XCTAssertTrue(again.question(q)!.inWrongBook)
        XCTAssertEqual(again.settings.masteryThreshold, 3)
        XCTAssertEqual(again.note(n)?.completed, ["導讀"])

        // 備份 → 另一台（取代）
        let data = try lib.exportBackup(appVersion: "1.0").encoded()
        let other = Library()
        other.restore(try BackupFile.decode(data), replace: true)
        XCTAssertEqual(other.banks.count, 2) // 題庫 + 筆記小測驗題庫
        XCTAssertEqual(other.wrongCount, 1)
        XCTAssertEqual(other.logs.count, 1)
        XCTAssertEqual(other.logs[0].questionId, other.wrongQuestions[0].id)
        XCTAssertEqual(other.settings.masteryThreshold, 3)
        XCTAssertEqual(other.notes.first?.folderId, other.folders.first?.id)
        // 合併：資料加倍
        other.restore(try BackupFile.decode(data), replace: false)
        XCTAssertEqual(other.banks.count, 4)
        XCTAssertThrowsError(try BackupFile.decode(Data("{\"app\":\"X\"}".utf8)))
    }

    func testAndroidBackupCompatibility() throws {
        // Android 版匯出的備份（欄位齊全＋缺欄位、含 PDF 筆記與計畫）
        let json = """
        {"app":"CramTool","format":1,"exportedAt":1,"appVersion":"0.10.1",
         "banks":[{"id":5,"name":"生物","description":"","createdAt":10}],
         "questions":[{"id":50,"bankId":5,"chapter":"Ch40","type":"MULTIPLE","stem":"哪些？","options":["a","b","c"],"answers":["0","2"],
                       "explanation":"","orderInBank":0,"attempts":2,"correctCount":1,"wrongCount":1,"lastAnsweredAt":null,
                       "lastResultCorrect":false,"inWrongBook":true,"reviewStreak":0,"starred":true},
                      {"id":51,"bankId":5,"chapter":"Ch40","type":"FILL","stem":"填空","answers":["x"]}],
         "folders":[{"id":1,"parentId":null,"name":"上層","createdAt":0},{"id":2,"parentId":1,"name":"下層"}],
         "notes":[{"id":7,"folderId":2,"title":"講義","content":"# 講義","completedPages":"導讀\\n1.1","pageCount":3,"sourceType":1,"sourcePath":"/data/x.pdf"}],
         "answerLog":[{"questionId":50,"bankId":5,"chapter":"Ch40","correct":false,"answeredAt":100,"mode":1}],
         "exams":[{"bankId":5,"bankName":"生物","startedAt":1,"finishedAt":2,"total":10,"correct":7}],
         "plans":[{"title":"期中考","type":0,"date":1700000000000,"linkType":1,"linkId":5,"done":false}],
         "settings":{"themeMode":"DARK","masteryThreshold":"4","soundStyle":"SOFT"}}
        """
        let lib = Library()
        lib.restore(try BackupFile.decode(Data(json.utf8)), replace: true)
        XCTAssertEqual(lib.questionsById.count, 2)
        let q = lib.questionsById.values.first { $0.type == .multiple }!
        XCTAssertEqual(q.correctIndices, [0, 2])
        XCTAssertTrue(q.starred && q.inWrongBook)
        XCTAssertEqual(lib.logs[0].questionId, q.id)
        XCTAssertEqual(lib.logs[0].mode, .exam)
        XCTAssertEqual(lib.exams[0].score, 70)
        XCTAssertEqual(lib.folderPath(lib.notes[0].folderId).map(\.name), ["上層", "下層"])
        XCTAssertEqual(lib.notes[0].completed, ["導讀", "1.1"])
        XCTAssertEqual(lib.settings.theme, .dark)
        XCTAssertEqual(lib.settings.masteryThreshold, 4)
        // 計畫原樣保留，備份回去仍在（連結改成新的題庫 id）
        let back = lib.exportBackup(appVersion: "ios")
        XCTAssertEqual(back.plans?.count, 1)
        XCTAssertEqual(back.plans?[0].linkId, lib.banks[0].id)
    }
}
