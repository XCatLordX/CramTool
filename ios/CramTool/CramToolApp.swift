import SwiftUI
import CramCore

@main
struct CramToolApp: App {
    @State private var app = AppModel()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(app)
                .environment(app.library)
                .preferredColorScheme(app.library.settings.theme.colorScheme)
        }
    }
}

extension ThemeMode {
    var colorScheme: ColorScheme? {
        switch self { case .system: nil; case .light: .light; case .dark: .dark }
    }
}

extension QuizSession: Identifiable {}
extension ExamSession: Identifiable {}

/// App 層級狀態：資料、目前的刷題／考試、提示訊息
@Observable
final class AppModel {
    let library: Library
    let feedback: Feedback
    var quiz: QuizSession?
    var exam: ExamSession?
    /// 小測驗做完按「繼續下一節」：記下筆記 id，閱讀器收到後翻到下一節
    var lessonAdvance: Int64?
    var toastMessage: String?

    @ObservationIgnored private var saveTask: Task<Void, Never>?
    @ObservationIgnored private var toastTask: Task<Void, Never>?

    static var isUITest: Bool { ProcessInfo.processInfo.arguments.contains("-uitest-reset") }

    init() {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let url = dir.appendingPathComponent("CramTool/library.json")
        if Self.isUITest { try? FileManager.default.removeItem(at: url) }
        library = Library(fileURL: url)
        feedback = Feedback(library: library)
        library.onChange = { [weak self] in self?.scheduleSave() }
    }

    /// 資料變更後稍等一下再存（連續作答時不會每題都寫檔）
    func scheduleSave() {
        saveTask?.cancel()
        saveTask = Task { @MainActor [library] in
            try? await Task.sleep(nanoseconds: 400_000_000)
            if Task.isCancelled { return }
            try? library.save()
        }
    }

    func saveNow() {
        saveTask?.cancel()
        try? library.save()
    }

    func startQuiz(_ r: QuizRequest) {
        guard !r.questionIds.isEmpty else { toast("沒有符合條件的題目"); return }
        let s = QuizSession(library: library, request: r)
        s.onCue = { [feedback] in feedback.play($0) }
        quiz = s
    }

    func startExam(_ r: ExamRequest) {
        let s = ExamSession(library: library, request: r)
        s.onCue = { [feedback] in feedback.play($0) }
        exam = s
    }

    /// 關掉目前的全螢幕畫面後再開刷題（兩個全螢幕畫面不能同時切換）
    func startQuizAfterDismiss(_ r: QuizRequest) {
        quiz = nil; exam = nil
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { self.startQuiz(r) }
    }

    func toast(_ msg: String) {
        toastMessage = msg
        toastTask?.cancel()
        toastTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 2_200_000_000)
            if !Task.isCancelled { toastMessage = nil }
        }
    }

    func copy(_ text: String, message: String = "已複製到剪貼簿") {
        UIPasteboard.general.string = text
        toast(message)
    }

    var appVersion: String {
        let v = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
        let b = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "?"
        return "\(v) (\(b))"
    }

    /// 內建範例題庫
    func loadSampleBank() {
        guard let url = Bundle.main.url(forResource: "sample_bank", withExtension: "json"),
              let text = try? String(contentsOf: url, encoding: .utf8),
              let r = try? QuestionParser.parse(text) else { toast("找不到範例題庫"); return }
        library.importQuestions(bankName: r.bankName ?? "範例題庫", description: r.description, r.questions)
        toast("已加入範例題庫（\(r.questions.count) 題）")
    }
}
