import SwiftUI
import CramCore

struct BankRoute: Hashable { let id: Int64 }
struct BrowseRoute: Hashable { let id: Int64 }

struct HomeView: View {
    @Environment(AppModel.self) private var app
    @Environment(Library.self) private var lib
    @State private var showImport = false
    @State private var renaming: Bank?
    @State private var renameText = ""
    @State private var showRename = false
    @State private var deleting: Bank?

    var body: some View {
        NavigationStack {
            Group {
                if lib.banks.isEmpty {
                    EmptyHomeView(showImport: $showImport)
                } else {
                    List {
                        ForEach(lib.bankSummaries) { s in
                            NavigationLink(value: BankRoute(id: s.bank.id)) { BankRow(summary: s) }
                                .contextMenu {
                                    Button { renaming = s.bank; renameText = s.bank.name; showRename = true } label: { Label("重新命名", systemImage: "pencil") }
                                    Button { lib.resetStats(bankIds: [s.bank.id]) } label: { Label("重置作答紀錄", systemImage: "arrow.counterclockwise") }
                                    Button(role: .destructive) { deleting = s.bank } label: { Label("刪除題庫", systemImage: "trash") }
                                }
                                .swipeActions {
                                    Button(role: .destructive) { deleting = s.bank } label: { Label("刪除", systemImage: "trash") }
                                }
                        }
                    }
                }
            }
            .navigationTitle("我的題庫")
            .navigationDestination(for: BankRoute.self) { BankView(bankId: $0.id) }
            .navigationDestination(for: BrowseRoute.self) { BrowseView(bankId: $0.id) }
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button { showImport = true } label: { Label("匯入題庫", systemImage: "plus") }
                        .accessibilityIdentifier("importBank")
                }
            }
            .sheet(isPresented: $showImport) { ImportView() }
            .nameAlert("重新命名題庫", isPresented: $showRename, text: $renameText) { name in
                if let b = renaming { lib.renameBank(b.id, to: name) }
            }
            .confirmationDialog("刪除題庫？", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
                Button("刪除「\(deleting?.name ?? "")」", role: .destructive) {
                    if let b = deleting { lib.deleteBanks([b.id]) }
                    deleting = nil
                }
            } message: { Text("題目與作答紀錄會一起刪除，無法復原。") }
        }
    }
}

struct BankRow: View {
    let summary: BankSummary
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(summary.bank.name).font(.headline)
            HStack(spacing: 12) {
                Text("\(summary.total) 題")
                Text("已作答 \(summary.answered)")
                if summary.wrong > 0 { Text("錯題 \(summary.wrong)").foregroundStyle(Color.wrong) }
            }
            .font(.caption).foregroundStyle(.secondary)
            ProgressLine(done: summary.answered, total: summary.total)
        }
        .padding(.vertical, 4)
    }
}

struct EmptyHomeView: View {
    @Environment(AppModel.self) private var app
    @Binding var showImport: Bool

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                Image(systemName: "tray.and.arrow.down").font(.system(size: 52)).foregroundStyle(.tint).padding(.top, 40)
                Text("還沒有題庫").font(.title2.bold())
                Text("請 AI（ChatGPT、Claude、Gemini…）依照出題提示詞產生題目 JSON，再貼上匯入。")
                    .multilineTextAlignment(.center).foregroundStyle(.secondary)
                VStack(spacing: 10) {
                    Button { showImport = true } label: { Label("匯入題庫", systemImage: "square.and.arrow.down").frame(maxWidth: .infinity) }
                        .buttonStyle(.borderedProminent)
                    Button { app.copy(Prompts.questionBank, message: "已複製出題提示詞") } label: {
                        Label("複製出題提示詞", systemImage: "doc.on.doc").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                    Button { app.loadSampleBank() } label: { Label("載入範例題庫", systemImage: "sparkles").frame(maxWidth: .infinity) }
                        .buttonStyle(.bordered)
                }
                .controlSize(.large)
                .padding(.top, 8)
            }
            .padding(24)
        }
    }
}
