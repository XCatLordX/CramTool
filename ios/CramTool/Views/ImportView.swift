import SwiftUI
import UniformTypeIdentifiers
import CramCore

/// 匯入題庫：貼上 AI 產生的 JSON（可分段接續貼上）或選檔案
struct ImportView: View {
    @Environment(AppModel.self) private var app
    @Environment(Library.self) private var lib
    @Environment(\.dismiss) private var dismiss

    @State private var text = ""
    @State private var result: ParseResult?
    @State private var error: String?
    @State private var bankName = ""
    @State private var target: Int64? = nil
    @State private var pickingFile = false

    var body: some View {
        NavigationStack {
            Form {
                if let r = result {
                    previewSection(r)
                } else {
                    Section {
                        TextEditor(text: $text)
                            .font(.system(.footnote, design: .monospaced))
                            .frame(minHeight: 220)
                            .accessibilityIdentifier("importText")
                            .overlay(alignment: .topLeading) {
                                if text.isEmpty {
                                    Text("把 AI 產生的題庫 JSON 貼在這裡").foregroundStyle(.tertiary).padding(.top, 8).padding(.leading, 4).allowsHitTesting(false)
                                }
                            }
                    } footer: {
                        Text("支援 ```json 區塊、中英文欄位名稱、A/B/C 或選項原文當答案。內容太長被截斷時，會救回完整的題目，再接續貼上下一段。")
                    }
                    Section {
                        Button { if let s = UIPasteboard.general.string { text = s } } label: { Label("貼上剪貼簿", systemImage: "doc.on.clipboard") }
                        Button { pickingFile = true } label: { Label("從檔案匯入", systemImage: "folder") }
                        Button { app.copy(Prompts.questionBank, message: "已複製出題提示詞") } label: { Label("複製出題提示詞", systemImage: "text.bubble") }
                    }
                    if let e = error {
                        Section { Text(e).foregroundStyle(Color.wrong).font(.callout) }
                    }
                }
            }
            .navigationTitle(result == nil ? "匯入題庫" : "確認匯入")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if result == nil {
                        Button("解析") { parse(text) }.disabled(text.isBlankText).accessibilityIdentifier("parseImport")
                    }
                }
            }
            .fileImporter(isPresented: $pickingFile, allowedContentTypes: [.json, .plainText, .text]) { r in
                guard case let .success(url) = r else { return }
                let ok = url.startAccessingSecurityScopedResource()
                defer { if ok { url.stopAccessingSecurityScopedResource() } }
                if let s = try? String(contentsOf: url, encoding: .utf8) { text = s; parse(s) } else { error = "無法讀取檔案" }
            }
        }
    }

    private func parse(_ s: String) {
        do {
            let r = try QuestionParser.parse(s)
            if let prev = result {
                let (m, dup) = QuestionParser.merge(prev, r)
                result = m
                if dup > 0 { app.toast("略過 \(dup) 題重複的題目") }
            } else {
                result = r
                bankName = r.bankName ?? "新題庫"
            }
            error = nil
        } catch {
            self.error = (error as? ParseError)?.message ?? error.localizedDescription
        }
    }

    @ViewBuilder
    private func previewSection(_ r: ParseResult) -> some View {
        Section {
            Text("解析成功：\(r.questions.count) 題").font(.headline).foregroundStyle(Color.correct)
            let chapters = Dictionary(grouping: r.questions, by: \.chapter)
            ForEach(Array(Set(r.questions.map(\.chapter))).sorted(), id: \.self) { c in
                LabeledContent(c, value: "\(chapters[c]?.count ?? 0) 題")
            }
        }
        if r.truncated || !r.warnings.isEmpty {
            Section("注意") {
                ForEach(r.warnings, id: \.self) { Text($0).font(.callout).foregroundStyle(.orange) }
                if r.truncated {
                    Button { if let s = UIPasteboard.general.string { parse(s) } } label: {
                        Label("接續貼上下一段", systemImage: "plus.square.on.square")
                    }
                }
            }
        }
        Section("匯入到") {
            Picker("題庫", selection: $target) {
                Text("建立新題庫").tag(Int64?.none)
                ForEach(lib.banks) { b in Text(b.name).tag(Int64?.some(b.id)) }
            }
            if target == nil { TextField("題庫名稱", text: $bankName) }
        }
        Section {
            Button {
                let id = lib.importQuestions(bankName: bankName.isBlankText ? "新題庫" : bankName, description: r.description, r.questions, into: target)
                app.toast("已匯入 \(r.questions.count) 題到「\(lib.bank(id)?.name ?? "")」")
                dismiss()
            } label: { Text("匯入 \(r.questions.count) 題").frame(maxWidth: .infinity).bold() }
                .accessibilityIdentifier("confirmImport")
            Button("重新貼上", role: .destructive) { result = nil; text = "" }
        }
    }
}
