import SwiftUI
import CramCore

/// 解析好的筆記（內容變了才重算）
struct ParsedNote: Equatable {
    let content: String
    let blocks: [MdBlock]
    let pages: [LessonPage]
    let outline: [OutlineEntry]

    init(_ content: String) {
        self.content = content
        blocks = Markdown.parse(content)
        pages = Lesson.paginate(blocks)
        outline = Markdown.outline(blocks)
    }

    /// 捲動模式：第 i 個區塊屬於哪個小節（小測驗按鈕要知道）
    var sectionOfBlock: [Int: String] {
        var map: [Int: String] = [:]
        var bi = 0
        for p in pages {
            for b in p.blocks {
                while bi < blocks.count && blocks[bi] != b { bi += 1 }
                if bi < blocks.count { map[bi] = p.title; bi += 1 }
            }
        }
        return map
    }
}

struct NoteReaderView: View {
    let noteId: Int64
    @Environment(AppModel.self) private var app
    @Environment(Library.self) private var lib
    @State private var parsed: ParsedNote?
    @State private var page = 0
    @State private var showOutline = false
    @State private var editing: NoteEditTarget?
    @State private var fullscreen = false
    @State private var showFullscreenBar = false
    @State private var scrollTarget: Int?

    var body: some View {
        Group {
            if let note = lib.note(noteId), let p = parsed {
                let lesson = note.viewMode == 2 || (note.viewMode == 0 && p.pages.count > 1)
                if lesson { lessonView(note, p) } else { scrollView(note, p) }
            } else {
                ProgressView()
            }
        }
        .navigationTitle(lib.note(noteId)?.title ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(fullscreen ? .hidden : .visible, for: .navigationBar, .tabBar)
        .statusBarHidden(fullscreen)
        .toolbar {
            ToolbarItemGroup(placement: .primaryAction) {
                Button { showOutline = true } label: { Image(systemName: "list.bullet.indent") }.accessibilityLabel("大綱")
                Menu {
                    Button { withAnimation { fullscreen = true } } label: { Label("全螢幕", systemImage: "arrow.up.left.and.arrow.down.right") }
                    Button { editing = NoteEditTarget(noteId: noteId, folderId: nil) } label: { Label("編輯", systemImage: "pencil") }
                    Picker("閱讀模式", selection: Binding(
                        get: { lib.note(noteId)?.viewMode ?? 0 },
                        set: { v in lib.updateReading(noteId) { $0.viewMode = v } })) {
                        Text("自動").tag(0); Text("捲動").tag(1); Text("分頁（課程）").tag(2)
                    }
                } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .overlay(alignment: .topTrailing) {
            if fullscreen && showFullscreenBar {
                Button { withAnimation { fullscreen = false; showFullscreenBar = false } } label: {
                    Label("結束全螢幕", systemImage: "arrow.down.right.and.arrow.up.left")
                        .padding(.horizontal, 14).padding(.vertical, 8)
                        .background(.regularMaterial, in: Capsule())
                }
                .padding()
                .transition(.opacity)
            }
        }
        .sheet(isPresented: $showOutline) { outlineSheet }
        .sheet(item: $editing) { NoteEditView(target: $0) }
        .task(id: lib.note(noteId)?.content) {
            guard let n = lib.note(noteId) else { return }
            let p = ParsedNote(n.content)
            let first = parsed == nil
            parsed = p
            if first { page = min(n.lessonPage, max(0, p.pages.count - 1)) }
            lib.updateReading(noteId) { $0.pageCount = p.pages.count; $0.lastOpenedAt = nowMillis() }
        }
        .onChange(of: page) { _, v in lib.updateReading(noteId) { $0.lessonPage = v } }
        .onChange(of: app.lessonAdvance) { _, v in
            guard v == noteId, let p = parsed else { return }
            app.lessonAdvance = nil
            completeAndNext(p)
        }
    }

    /// 全螢幕時點一下：短暫顯示「結束全螢幕」按鈕
    private func tapInFullscreen() {
        guard fullscreen else { return }
        withAnimation { showFullscreenBar = true }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { withAnimation { showFullscreenBar = false } }
    }

    private func startQuiz(section: String) {
        let ids = lib.quizQuestionIds(noteId: noteId, section: section)
        app.startQuiz(QuizRequest(title: "\(section) 小測驗", questionIds: ids, lessonNoteId: noteId))
    }

    private func quizInfo(section: String) -> QuizCardInfo {
        QuizCardInfo(section: section, count: lib.quizQuestionIds(noteId: noteId, section: section).count) { startQuiz(section: section) }
    }

    private func completeAndNext(_ p: ParsedNote) {
        guard p.pages.indices.contains(page) else { return }
        lib.setSectionCompleted(noteId, title: p.pages[page].title, true)
        if page < p.pages.count - 1 { withAnimation { page += 1 } } else { app.toast("🎉 整份筆記讀完了！") }
    }

    // MARK: 分頁（課程）模式

    private func lessonView(_ note: Note, _ p: ParsedNote) -> some View {
        TabView(selection: $page) {
            ForEach(Array(p.pages.enumerated()), id: \.offset) { i, pg in
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            if let c = pg.chapter { Text(c).font(.caption).foregroundStyle(.secondary) }
                            Spacer()
                            if note.completed.contains(pg.title) {
                                Label("已完成", systemImage: "checkmark.circle.fill").font(.caption).foregroundStyle(Color.correct)
                            }
                        }
                        ForEach(Array(pg.blocks.enumerated()), id: \.offset) { _, b in
                            BlockView(block: b, scale: lib.settings.fontScale, quiz: b.isQuiz ? quizInfo(section: pg.title) : nil)
                        }
                    }
                    .padding()
                    .padding(.bottom, 24)
                }
                .contentShape(Rectangle())
                .onTapGesture { tapInFullscreen() }
                .tag(i)
            }
        }
        .tabViewStyle(.page(indexDisplayMode: .never))
        .safeAreaInset(edge: .bottom) {
            HStack {
                Button { withAnimation { page -= 1 } } label: { Label("上一節", systemImage: "chevron.left") }
                    .disabled(page == 0)
                Spacer()
                Text("\(page + 1) / \(p.pages.count)").font(.callout.monospacedDigit()).foregroundStyle(.secondary)
                    .accessibilityIdentifier("pageIndicator")
                Spacer()
                Button { completeAndNext(p) } label: {
                    Label(page == p.pages.count - 1 ? "完成" : "下一節", systemImage: "chevron.right")
                        .labelStyle(TrailingIconLabelStyle())
                }
                .buttonStyle(.borderedProminent)
                .accessibilityIdentifier("nextPage")
            }
            .padding(.horizontal).padding(.vertical, 10)
            .background(.bar)
        }
    }

    // MARK: 捲動模式

    private func scrollView(_ note: Note, _ p: ParsedNote) -> some View {
        let sections = p.sectionOfBlock
        return ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    ForEach(Array(p.blocks.enumerated()), id: \.offset) { i, b in
                        BlockView(block: b, scale: lib.settings.fontScale, quiz: b.isQuiz ? sections[i].map { quizInfo(section: $0) } : nil)
                            .id(i)
                    }
                }
                .padding()
                .padding(.bottom, 40)
            }
            .contentShape(Rectangle())
            .onTapGesture { tapInFullscreen() }
            .onChange(of: scrollTarget) { _, t in
                if let t { withAnimation { proxy.scrollTo(t, anchor: .top) }; scrollTarget = nil }
            }
        }
    }

    // MARK: 大綱

    private var outlineSheet: some View {
        NavigationStack {
            List {
                if let note = lib.note(noteId), let p = parsed {
                    let lesson = note.viewMode == 2 || (note.viewMode == 0 && p.pages.count > 1)
                    if lesson {
                        Section("\(note.completedCount) / \(p.pages.count) 節已完成") {
                            ForEach(Array(p.pages.enumerated()), id: \.offset) { i, pg in
                                Button {
                                    page = i; showOutline = false
                                } label: {
                                    HStack {
                                        Text(pg.title).fontWeight(pg.depth <= 1 ? .semibold : .regular)
                                            .foregroundStyle(i == page ? Color.accentColor : .primary)
                                        Spacer()
                                        if note.completed.contains(pg.title) { Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.correct) }
                                    }
                                    .padding(.leading, Double(max(0, pg.depth - 1)) * 16)
                                }
                            }
                        }
                    } else {
                        ForEach(p.outline, id: \.blockIndex) { e in
                            Button(e.title) { scrollTarget = e.blockIndex; showOutline = false }
                                .padding(.leading, Double(max(0, e.level - 1)) * 14)
                                .fontWeight(e.level <= 2 ? .semibold : .regular)
                        }
                    }
                }
            }
            .navigationTitle("大綱")
            .navigationBarTitleDisplayMode(.inline)
        }
        .presentationDetents([.medium, .large])
    }
}

extension MdBlock {
    var isQuiz: Bool { if case .quiz = self { true } else { false } }
}

struct TrailingIconLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 4) { configuration.title; configuration.icon }
    }
}
