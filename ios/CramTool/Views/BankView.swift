import SwiftUI
import CramCore

/// 題庫設定：挑章節範圍、題目來源、題數與順序，開始刷題或模擬考
struct BankView: View {
    let bankId: Int64
    @Environment(AppModel.self) private var app
    @Environment(Library.self) private var lib
    @Environment(\.dismiss) private var dismiss

    @State private var selected: Set<String>? = nil
    @State private var source: QuestionSource = .all
    @State private var count = 20
    @State private var random = true
    @State private var showExam = false
    @State private var showRename = false
    @State private var renameText = ""
    @State private var confirmDelete = false

    var body: some View {
        let chapters = lib.chapters(bankId: bankId)
        let sel = selected ?? Set(chapters.map(\.chapter))
        let all = lib.questions(bankId: bankId)
        let pool = all.filter { sel.contains($0.chapter) && source.matches($0) }
        let take = count == 0 ? pool.count : min(count, pool.count)

        List {
            Section {
                ForEach(chapters) { c in
                    Button {
                        var s = sel
                        if s.contains(c.chapter) { s.remove(c.chapter) } else { s.insert(c.chapter) }
                        selected = s
                    } label: {
                        HStack {
                            Image(systemName: sel.contains(c.chapter) ? "checkmark.circle.fill" : "circle")
                                .foregroundStyle(sel.contains(c.chapter) ? Color.accentColor : .secondary)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(c.chapter).foregroundStyle(.primary)
                                Text("\(c.total) 題 · 已作答 \(c.answered)" + (c.wrong > 0 ? " · 錯題 \(c.wrong)" : ""))
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            } header: {
                HStack {
                    Text("章節範圍")
                    Spacer()
                    Button(sel.count == chapters.count ? "全不選" : "全選") {
                        selected = sel.count == chapters.count ? [] : Set(chapters.map(\.chapter))
                    }
                    .font(.caption)
                }
            }

            Section("題目來源") {
                Picker("來源", selection: $source) {
                    ForEach(QuestionSource.allCases, id: \.self) { s in
                        Text("\(s.label)（\(all.filter { sel.contains($0.chapter) && s.matches($0) }.count)）").tag(s)
                    }
                }
            }
            Section("題數與順序") {
                Picker("題數", selection: $count) {
                    Text("10").tag(10); Text("20").tag(20); Text("50").tag(50); Text("全部").tag(0)
                }
                .pickerStyle(.segmented)
                Picker("順序", selection: $random) {
                    Text("隨機").tag(true); Text("依題號").tag(false)
                }
                .pickerStyle(.segmented)
            }
        }
        .navigationTitle(lib.bank(bankId)?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) {
            HStack(spacing: 12) {
                Button { showExam = true } label: { Label("模擬考", systemImage: "timer") }
                    .buttonStyle(.bordered)
                    .disabled(take == 0)
                Button {
                    let picked = (random ? pool.shuffled() : pool).prefix(take).map(\.id)
                    app.startQuiz(QuizRequest(title: lib.bank(bankId)?.name ?? "刷題", questionIds: Array(picked)))
                } label: {
                    Label(take > 0 ? "開始刷題（\(take) 題）" : "沒有符合條件的題目", systemImage: "play.fill").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .disabled(take == 0)
                .accessibilityIdentifier("startQuiz")
            }
            .controlSize(.large)
            .padding()
            .background(.bar)
        }
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    NavigationLink(value: BrowseRoute(id: bankId)) { Label("瀏覽題目", systemImage: "list.bullet") }
                    Button { renameText = lib.bank(bankId)?.name ?? ""; showRename = true } label: { Label("重新命名", systemImage: "pencil") }
                    Button { lib.resetStats(bankIds: [bankId]) } label: { Label("重置作答紀錄", systemImage: "arrow.counterclockwise") }
                    Button(role: .destructive) { confirmDelete = true } label: { Label("刪除題庫", systemImage: "trash") }
                } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .nameAlert("重新命名題庫", isPresented: $showRename, text: $renameText) { lib.renameBank(bankId, to: $0) }
        .confirmationDialog("刪除這個題庫？", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("刪除", role: .destructive) { lib.deleteBanks([bankId]); dismiss() }
        }
        .sheet(isPresented: $showExam) {
            ExamSetupSheet(count: take) { limitMin, shuffle in
                showExam = false
                let picked = pool.shuffled().prefix(take).map(\.id)
                app.startExam(ExamRequest(bankId: bankId, bankName: lib.bank(bankId)?.name ?? "", questionIds: Array(picked),
                                          timeLimitSec: limitMin * 60, shuffleOptions: shuffle))
            }
            .presentationDetents([.medium])
        }
    }
}

struct ExamSetupSheet: View {
    let count: Int
    let onStart: (Int, Bool) -> Void
    @Environment(Library.self) private var lib
    @State private var limit = 20
    @State private var shuffle = true
    private let limits = [0, 10, 20, 30, 45, 60, 90]

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("共 \(count) 題（依目前選的章節與來源隨機抽題）。作答中不顯示對錯，交卷後一次看成績與解析。")
                        .font(.callout).foregroundStyle(.secondary)
                }
                Section("時間限制") {
                    Picker("時間限制", selection: $limit) {
                        ForEach(limits, id: \.self) { m in Text(m == 0 ? "不限時" : "\(m) 分").tag(m) }
                    }
                }
                Section { Toggle("打亂選項順序", isOn: $shuffle) }
            }
            .navigationTitle("模擬考設定")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("開始考試") { onStart(limit, shuffle) }.accessibilityIdentifier("startExam")
                }
            }
            .onAppear {
                // 預設：每題約 1 分鐘
                limit = limits.dropFirst().min { abs($0 - count) < abs($1 - count) } ?? 20
                shuffle = lib.settings.shuffleOptions
            }
        }
    }
}

/// 瀏覽題庫所有題目與答案
struct BrowseView: View {
    let bankId: Int64
    @Environment(Library.self) private var lib
    @State private var open: Set<Int64> = []

    var body: some View {
        let qs = lib.questions(bankId: bankId)
        List {
            ForEach(lib.chapters(bankId: bankId)) { c in
                Section(c.chapter) {
                    ForEach(qs.filter { $0.chapter == c.chapter }) { q in
                        QuestionDisclosure(question: q, isOpen: open.contains(q.id)) {
                            if open.contains(q.id) { open.remove(q.id) } else { open.insert(q.id) }
                        }
                        .swipeActions {
                            Button { lib.setStarred(q.id, !q.starred) } label: {
                                Label(q.starred ? "取消收藏" : "收藏", systemImage: q.starred ? "star.slash" : "star")
                            }
                            .tint(.yellow)
                        }
                    }
                }
            }
        }
        .navigationTitle("瀏覽題目")
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// 可展開的題目列
struct QuestionDisclosure: View {
    let question: Question
    let isOpen: Bool
    var subtitle: String? = nil
    let toggle: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Button(action: toggle) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("\(question.type.label)" + (subtitle.map { " · \($0)" } ?? ""))
                            .font(.caption).foregroundStyle(.secondary)
                        Text(question.stem).foregroundStyle(.primary).multilineTextAlignment(.leading)
                    }
                    Spacer()
                    if question.starred { Image(systemName: "star.fill").foregroundStyle(.yellow) }
                    Image(systemName: isOpen ? "chevron.up" : "chevron.down").foregroundStyle(.secondary).font(.caption)
                }
            }
            .buttonStyle(.plain)
            if isOpen { AnswerReveal(question: question) }
        }
        .padding(.vertical, 2)
    }
}
