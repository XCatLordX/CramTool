import SwiftUI
import UniformTypeIdentifiers
import CramCore

struct BackupDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
    let data: Data
    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws { data = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}

struct SettingsView: View {
    @Environment(AppModel.self) private var app
    @Environment(Library.self) private var lib
    @State private var exportDoc: BackupDocument?
    @State private var importing = false
    @State private var pendingRestore: BackupFile?
    @State private var confirmReset = false

    var body: some View {
        @Bindable var lib = lib
        NavigationStack {
            Form {
                Section("外觀") {
                    Picker("顯示模式", selection: $lib.settings.theme) {
                        ForEach(ThemeMode.allCases, id: \.self) { Text($0.label).tag($0) }
                    }
                    .pickerStyle(.segmented)
                }
                Section {
                    Toggle("答題音效", isOn: $lib.settings.soundEnabled)
                    Toggle("答題震動", isOn: $lib.settings.hapticsEnabled)
                    HStack {
                        Text("試聽")
                        Spacer()
                        Button("答對") { app.feedback.play(.correct) }.buttonStyle(.bordered)
                        Button("答錯") { app.feedback.play(.wrong) }.buttonStyle(.bordered)
                        Button("完成") { app.feedback.play(.finish) }.buttonStyle(.bordered)
                    }
                } header: { Text("音效與震動") } footer: { Text("手機開啟靜音模式時不會播放音效。") }
                Section("刷題與閱讀") {
                    Toggle(isOn: $lib.settings.shuffleOptions) {
                        VStack(alignment: .leading) {
                            Text("打亂選項順序")
                            Text("每次出現同一題時，選項換到不同位置（含「以上皆是」等的題目維持原順序）")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    .accessibilityIdentifier("shuffleToggle")
                    Stepper(value: $lib.settings.masteryThreshold, in: 1...10) {
                        VStack(alignment: .leading) {
                            Text("錯題熟練門檻：\(lib.settings.masteryThreshold) 次")
                            Text("錯題連續答對這麼多次後自動移出錯題本").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    Stepper(value: $lib.settings.fontScale, in: 0.8...1.6, step: 0.1) {
                        Text("閱讀字體大小：\(Int((lib.settings.fontScale * 100).rounded()))%")
                    }
                }
                Section {
                    Button { exportBackup() } label: { Label("匯出備份", systemImage: "square.and.arrow.up") }
                    Button { importing = true } label: { Label("從備份還原", systemImage: "square.and.arrow.down") }
                    Button(role: .destructive) { confirmReset = true } label: { Label("清除所有作答紀錄", systemImage: "trash") }
                } header: { Text("資料") } footer: {
                    Text("備份包含題庫、作答紀錄、錯題本、筆記與設定，可存到 iCloud 雲碟。備份檔與 Android 版 CramTool 通用。")
                }
                Section("關於") {
                    LabeledContent("版本", value: "CramTool \(app.appVersion)")
                    Button("複製出題提示詞") { app.copy(Prompts.questionBank, message: "已複製出題提示詞") }
                    Button("複製筆記提示詞") { app.copy(Prompts.lesson, message: "已複製筆記提示詞") }
                }
            }
            .navigationTitle("設定")
            .fileExporter(isPresented: Binding(get: { exportDoc != nil }, set: { if !$0 { exportDoc = nil } }),
                          document: exportDoc, contentType: .json, defaultFilename: backupName()) { r in
                if case .success = r { app.toast("備份完成") }
                exportDoc = nil
            }
            .fileImporter(isPresented: $importing, allowedContentTypes: [.json, .plainText, .data]) { r in
                guard case let .success(url) = r else { return }
                let ok = url.startAccessingSecurityScopedResource()
                defer { if ok { url.stopAccessingSecurityScopedResource() } }
                do { pendingRestore = try BackupFile.decode(try Data(contentsOf: url)) }
                catch { app.toast((error as? BackupError)?.message ?? "無法讀取備份檔") }
            }
            .confirmationDialog("還原備份", isPresented: Binding(get: { pendingRestore != nil }, set: { if !$0 { pendingRestore = nil } }),
                                titleVisibility: .visible) {
                Button("合併到現有資料") { restore(replace: false) }
                Button("取代現有資料", role: .destructive) { restore(replace: true) }
            } message: { Text("備份內容：\(pendingRestore?.summary ?? "")") }
            .confirmationDialog("清除所有作答紀錄？", isPresented: $confirmReset, titleVisibility: .visible) {
                Button("清除", role: .destructive) { lib.resetStats(); app.toast("已清除作答紀錄") }
            } message: { Text("作答次數、錯題本與模擬考紀錄會清空；題目、收藏與筆記保留。") }
        }
    }

    private func backupName() -> String {
        let f = DateFormatter()
        f.dateFormat = "yyyyMMdd-HHmm"
        return "CramTool-備份-\(f.string(from: Date())).json"
    }

    private func exportBackup() {
        do { exportDoc = BackupDocument(data: try lib.exportBackup(appVersion: "iOS \(app.appVersion)").encoded()) }
        catch { app.toast("匯出失敗") }
    }

    private func restore(replace: Bool) {
        guard let f = pendingRestore else { return }
        lib.restore(f, replace: replace)
        pendingRestore = nil
        app.toast("已還原：\(f.summary)")
    }
}
