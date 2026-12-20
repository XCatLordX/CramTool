import SwiftUI
import CramCore

struct FolderRoute: Hashable { let id: Int64 }
struct NoteRoute: Hashable { let id: Int64 }

enum NoteItem: Hashable { case folder(Int64), note(Int64) }

struct NotesView: View {
    var body: some View {
        NavigationStack {
            FolderView(folderId: nil)
                .navigationDestination(for: FolderRoute.self) { FolderView(folderId: $0.id) }
                .navigationDestination(for: NoteRoute.self) { NoteReaderView(noteId: $0.id) }
        }
    }
}

/// 一個資料夾的內容（nil = 最上層）
struct FolderView: View {
    let folderId: Int64?
    @Environment(AppModel.self) private var app
    @Environment(Library.self) private var lib
    @Environment(\.editMode) private var editMode

    @State private var selection: Set<NoteItem> = []
    @State private var editing: NoteEditTarget?
    @State private var showNewFolder = false
    @State private var folderName = ""
    @State private var renamingFolder: Int64?
    @State private var showRename = false
    @State private var moving: Set<NoteItem>?
    @State private var deleting: Set<NoteItem>?

    var body: some View {
        let folders = lib.subfolders(of: folderId)
        let notes = lib.notes(in: folderId)
        Group {
            if folders.isEmpty && notes.isEmpty {
                ContentUnavailableView {
                    Label(folderId == nil ? "還沒有筆記" : "資料夾是空的", systemImage: "book.closed")
                } description: {
                    Text("請 AI 依照筆記提示詞整理講義，貼上後就能分小節閱讀、每節做小測驗。")
                } actions: {
                    Button("新增筆記") { editing = NoteEditTarget(noteId: nil, folderId: folderId) }.buttonStyle(.borderedProminent)
                    Button("複製筆記提示詞") { app.copy(Prompts.lesson, message: "已複製筆記提示詞") }
                    Button("載入範例筆記") { addSample() }
                }
            } else {
                List(selection: $selection) {
                    if !folders.isEmpty {
                        Section("資料夾") {
                            ForEach(folders) { f in
                                NavigationLink(value: FolderRoute(id: f.id)) {
                                    Label {
                                        VStack(alignment: .leading) {
                                            Text(f.name)
                                            Text("\(lib.notes(in: f.id).count) 篇筆記" + (lib.subfolders(of: f.id).isEmpty ? "" : " · \(lib.subfolders(of: f.id).count) 個資料夾"))
                                                .font(.caption).foregroundStyle(.secondary)
                                        }
                                    } icon: { Image(systemName: "folder.fill").foregroundStyle(.tint) }
                                }
                                .tag(NoteItem.folder(f.id))
                                .contextMenu {
                                    Button { renamingFolder = f.id; folderName = f.name; showRename = true } label: { Label("重新命名", systemImage: "pencil") }
                                    Button { moving = [.folder(f.id)] } label: { Label("移動", systemImage: "folder") }
                                    Button(role: .destructive) { deleting = [.folder(f.id)] } label: { Label("刪除", systemImage: "trash") }
                                }
                            }
                        }
                    }
                    if !notes.isEmpty {
                        Section("筆記") {
                            ForEach(notes) { n in
                                NavigationLink(value: NoteRoute(id: n.id)) { NoteRow(note: n) }
                                    .tag(NoteItem.note(n.id))
                                    .contextMenu {
                                        Button { editing = NoteEditTarget(noteId: n.id, folderId: n.folderId) } label: { Label("編輯", systemImage: "pencil") }
                                        Button { moving = [.note(n.id)] } label: { Label("移動", systemImage: "folder") }
                                        Button(role: .destructive) { deleting = [.note(n.id)] } label: { Label("刪除", systemImage: "trash") }
                                    }
                                    .swipeActions {
                                        Button(role: .destructive) { deleting = [.note(n.id)] } label: { Label("刪除", systemImage: "trash") }
                                    }
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle(folderId.flatMap { lib.folder($0)?.name } ?? "筆記")
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                if !(folders.isEmpty && notes.isEmpty) { EditButton() }
            }
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button { editing = NoteEditTarget(noteId: nil, folderId: folderId) } label: { Label("新增筆記", systemImage: "square.and.pencil") }
                    Button { folderName = ""; showNewFolder = true } label: { Label("新增資料夾", systemImage: "folder.badge.plus") }
                    Divider()
                    Button { app.copy(Prompts.lesson, message: "已複製筆記提示詞") } label: { Label("複製筆記提示詞", systemImage: "text.bubble") }
                    Button { addSample() } label: { Label("載入範例筆記", systemImage: "sparkles") }
                } label: { Image(systemName: "plus") }
                .accessibilityIdentifier("notesAdd")
            }
            ToolbarItemGroup(placement: .bottomBar) {
                if editMode?.wrappedValue.isEditing == true {
                    Button("移動") { moving = selection }.disabled(selection.isEmpty)
                    Spacer()
                    Text("已選 \(selection.count) 項").font(.caption)
                    Spacer()
                    Button("刪除", role: .destructive) { deleting = selection }.disabled(selection.isEmpty)
                }
            }
        }
        .sheet(item: $editing) { t in NoteEditView(target: t) }
        .sheet(isPresented: Binding(get: { moving != nil }, set: { if !$0 { moving = nil } })) {
            MoveSheet(items: moving ?? []) { target in
                let items = moving ?? []
                lib.move(notes: Set(items.compactMap { if case let .note(i) = $0 { i } else { nil } }),
                         folders: Set(items.compactMap { if case let .folder(i) = $0 { i } else { nil } }), to: target)
                moving = nil; selection = []; editMode?.wrappedValue = .inactive
            }
        }
        .nameAlert("新增資料夾", isPresented: $showNewFolder, text: $folderName) { lib.createFolder($0, parent: folderId) }
        .nameAlert("重新命名資料夾", isPresented: $showRename, text: $folderName) { name in
            if let id = renamingFolder { lib.renameFolder(id, to: name) }
        }
        .confirmationDialog("刪除所選項目？", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
            Button("刪除", role: .destructive) {
                let items = deleting ?? []
                lib.deleteFolders(Set(items.compactMap { if case let .folder(i) = $0 { i } else { nil } }))
                lib.deleteNotes(Set(items.compactMap { if case let .note(i) = $0 { i } else { nil } }))
                deleting = nil; selection = []; editMode?.wrappedValue = .inactive
            }
        } message: { Text("資料夾裡的筆記會一起刪除；筆記的小測驗題庫也會刪除。") }
    }

    private func addSample() {
        let id = lib.createNote(title: "資料結構入門（範例課程）", content: Prompts.sample, folder: folderId)
        app.toast("已加入範例筆記（含 \(lib.note(id)?.quizBankId.map { lib.questions(bankId: $0).count } ?? 0) 題小測驗）")
    }
}

struct NoteRow: View {
    let note: Note
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(note.title).font(.headline).lineLimit(2)
            HStack(spacing: 8) {
                if note.pageCount > 1 {
                    Text(note.completedCount >= note.pageCount ? "✓ 已讀完" : "\(note.completedCount)/\(note.pageCount) 節")
                        .foregroundStyle(note.completedCount >= note.pageCount ? Color.correct : .secondary)
                }
                if note.quizBankId != nil { Text("含小測驗") }
                Text(relativeDate(note.updatedAt))
            }
            .font(.caption).foregroundStyle(.secondary)
            if note.pageCount > 1 { ProgressLine(done: note.completedCount, total: note.pageCount) }
        }
        .padding(.vertical, 2)
    }
}

/// 選擇要移到哪個資料夾
struct MoveSheet: View {
    let items: Set<NoteItem>
    let onMove: (Int64?) -> Void
    @Environment(Library.self) private var lib
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Button { onMove(nil) } label: { Label("最上層", systemImage: "tray") }
                ForEach(rows, id: \.0.id) { f, depth in
                    Button { onMove(f.id) } label: { Label(f.name, systemImage: "folder") }
                        .padding(.leading, Double(depth) * 16)
                        .disabled(items.contains(.folder(f.id)))
                }
            }
            .navigationTitle("移動到…")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } } }
        }
        .presentationDetents([.medium, .large])
    }

    /// 樹狀展開（不含被移動的資料夾底下）
    private var rows: [(Folder, Int)] {
        var out: [(Folder, Int)] = []
        func walk(_ parent: Int64?, _ depth: Int) {
            for f in lib.subfolders(of: parent) {
                out.append((f, depth))
                if !items.contains(.folder(f.id)) { walk(f.id, depth + 1) }
            }
        }
        walk(nil, 0)
        return out
    }
}

struct NoteEditTarget: Identifiable {
    let noteId: Int64?
    let folderId: Int64?
    var id: String { "\(noteId ?? -1)-\(folderId ?? -1)" }
}

/// 新增或編輯筆記（Markdown 原文）
struct NoteEditView: View {
    let target: NoteEditTarget
    @Environment(AppModel.self) private var app
    @Environment(Library.self) private var lib
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var content = ""
    @State private var loaded = false

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                TextField("標題（留空則用第一個標題）", text: $title)
                    .font(.headline)
                    .padding()
                Divider()
                TextEditor(text: $content)
                    .font(.system(.callout, design: .monospaced))
                    .padding(.horizontal, 8)
                    .accessibilityIdentifier("noteContent")
                    .overlay(alignment: .topLeading) {
                        if content.isEmpty {
                            Text("把 AI 整理好的 Markdown 筆記貼在這裡").foregroundStyle(.tertiary).padding(16).allowsHitTesting(false)
                        }
                    }
            }
            .navigationTitle(target.noteId == nil ? "新增筆記" : "編輯筆記")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("儲存") { save() }.disabled(content.isBlankText).accessibilityIdentifier("saveNote")
                }
                ToolbarItemGroup(placement: .bottomBar) {
                    Button { if let s = UIPasteboard.general.string { content = Lesson.stripOuterFence(s) } } label: {
                        Label("貼上", systemImage: "doc.on.clipboard")
                    }
                    Spacer()
                    Button {
                        if let s = UIPasteboard.general.string { content = Lesson.appendContinuation(content, s); app.toast("已接在最後面") }
                    } label: { Label("接續貼上", systemImage: "text.append") }
                    Spacer()
                    Menu {
                        Button("複製筆記提示詞") { app.copy(Prompts.lesson, message: "已複製筆記提示詞") }
                        Button("填入範例內容") { content = Prompts.sample }
                    } label: { Label("提示詞", systemImage: "text.bubble") }
                }
            }
            .onAppear {
                guard !loaded else { return }
                loaded = true
                if let id = target.noteId, let n = lib.note(id) { title = n.title; content = n.content }
            }
        }
    }

    private func save() {
        let c = content
        let t = title.isBlankText ? Markdown.guessTitle(c) : title.trimmingCharacters(in: .whitespacesAndNewlines)
        let id: Int64
        if let existing = target.noteId { lib.updateNote(existing, title: t, content: c); id = existing }
        else { id = lib.createNote(title: t, content: c, folder: target.folderId) }
        if let b = lib.note(id)?.quizBankId {
            app.toast("已儲存，小測驗共 \(lib.questions(bankId: b).count) 題")
        } else { app.toast("已儲存") }
        dismiss()
    }
}
