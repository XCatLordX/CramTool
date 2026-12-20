import SwiftUI
import Combine
import CramCore

/// 模擬考：作答中不顯示對錯，交卷後看成績與解析
struct ExamView: View {
    let session: ExamSession
    @Environment(AppModel.self) private var app
    @State private var showOverview = false
    @State private var confirmSubmit = false
    @State private var confirmExit = false
    private let timer = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    var body: some View {
        NavigationStack {
            Group {
                if session.finished { ExamResultView(session: session) } else if let q = session.current { taking(q) }
                else { ContentUnavailableView("沒有題目", systemImage: "questionmark.folder") }
            }
        }
        .onReceive(timer) { _ in session.tick() }
    }

    private func taking(_ q: Question) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Text("\(q.chapter) · \(q.type.label)").font(.subheadline).foregroundStyle(.tint)
                    Spacer()
                    Button { session.toggleFlag(q) } label: {
                        Label(session.flagged.contains(q.id) ? "已標記" : "標記稍後檢查",
                              systemImage: session.flagged.contains(q.id) ? "flag.fill" : "flag")
                    }
                    .font(.caption)
                    .tint(session.flagged.contains(q.id) ? .orange : .secondary)
                }
                Text(q.stem).font(.title3).fixedSize(horizontal: false, vertical: true)
                switch q.type {
                case .single, .multiple, .trueFalse:
                    let order = session.order(for: q)
                    VStack(spacing: 10) {
                        ForEach(Array(order.enumerated()), id: \.offset) { display, i in
                            OptionRow(letter: q.type == .trueFalse ? (i == 0 ? "O" : "X") : OptionShuffle.displayLetter(i, order),
                                      text: q.options[i], selected: session.selected[q.id]?.contains(i) == true,
                                      revealed: false, isAnswer: false, multi: q.type == .multiple) { session.toggleOption(q, i) }
                                .accessibilityIdentifier("option-\(display)")
                        }
                    }
                case .fill:
                    TextField("你的答案", text: Binding(get: { session.text(q) }, set: { session.setText(q, $0) }))
                        .textFieldStyle(.roundedBorder).textInputAutocapitalization(.never).autocorrectionDisabled()
                case .short:
                    TextEditor(text: Binding(get: { session.text(q) }, set: { session.setText(q, $0) }))
                        .frame(minHeight: 140).padding(6)
                        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color(.separator)))
                        .overlay(alignment: .topLeading) {
                            if session.text(q).isEmpty {
                                Text("寫下答案，交卷後對照參考答案自評").foregroundStyle(.tertiary).padding(12).allowsHitTesting(false)
                            }
                        }
                }
            }
            .padding()
        }
        .safeAreaInset(edge: .bottom) {
            HStack(spacing: 12) {
                Button { session.goTo(session.index - 1) } label: { Label("上一題", systemImage: "chevron.left") }
                    .buttonStyle(.bordered).disabled(session.index == 0)
                if session.index < session.questions.count - 1 {
                    Button { session.goTo(session.index + 1) } label: { Text("下一題").frame(maxWidth: .infinity) }
                        .buttonStyle(.borderedProminent)
                } else {
                    Button { confirmSubmit = true } label: { Text("交卷").frame(maxWidth: .infinity) }
                        .buttonStyle(.borderedProminent)
                }
            }
            .controlSize(.large).padding().background(.bar)
        }
        .navigationTitle("模擬考 \(session.index + 1) / \(session.questions.count)")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button { confirmExit = true } label: { Image(systemName: "xmark") }.accessibilityLabel("離開")
            }
            ToolbarItem(placement: .principal) {
                VStack(spacing: 0) {
                    Text("模擬考 \(session.index + 1) / \(session.questions.count)").font(.headline)
                    Text(session.remainingSec.map { "剩餘 \(formatClock($0))" } ?? "已用 \(formatClock(session.elapsedSec))")
                        .font(.caption.monospacedDigit())
                        .foregroundStyle((session.remainingSec ?? 999) < 60 ? Color.wrong : .secondary)
                }
            }
            ToolbarItemGroup(placement: .primaryAction) {
                Button { showOverview = true } label: { Image(systemName: "square.grid.3x3") }.accessibilityLabel("題號總覽")
                Button("交卷") { confirmSubmit = true }
            }
        }
        .sheet(isPresented: $showOverview) { overview.presentationDetents([.medium, .large]) }
        .alert("確定交卷？", isPresented: $confirmSubmit) {
            Button("繼續作答", role: .cancel) {}
            Button("交卷") { session.submit() }
        } message: {
            let left = session.questions.count - session.answeredCount
            Text(left > 0 ? "還有 \(left) 題未作答，未作答視為答錯。" : "所有題目都已作答。")
        }
        .alert("放棄這次模擬考？", isPresented: $confirmExit) {
            Button("繼續考試", role: .cancel) {}
            Button("放棄", role: .destructive) { app.exam = nil }
        } message: { Text("不會記錄成績與作答。") }
    }

    private var overview: some View {
        NavigationStack {
            ScrollView {
                Text("已作答 \(session.answeredCount) · 未作答 \(session.questions.count - session.answeredCount) · 標記 \(session.flagged.count)")
                    .font(.callout).foregroundStyle(.secondary).padding(.top)
                LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 6), spacing: 12) {
                    ForEach(Array(session.questions.enumerated()), id: \.offset) { i, q in
                        Button {
                            session.goTo(i); showOverview = false
                        } label: {
                            Text("\(i + 1)")
                                .frame(width: 44, height: 44)
                                .background(session.isAnswered(q) ? Color.accentColor.opacity(0.2) : Color(.tertiarySystemFill), in: Circle())
                                .overlay(Circle().stroke(session.flagged.contains(q.id) ? Color.orange : (i == session.index ? Color.accentColor : .clear), lineWidth: 2))
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding()
            }
            .navigationTitle("題號總覽").navigationBarTitleDisplayMode(.inline)
        }
    }
}

struct ExamResultView: View {
    let session: ExamSession
    @Environment(AppModel.self) private var app

    var body: some View {
        let wrongIds = session.wrongIds
        ScrollView {
            VStack(spacing: 14) {
                VStack(spacing: 6) {
                    Text("\(session.score) 分").font(.system(size: 56, weight: .bold, design: .rounded)).foregroundStyle(.tint)
                    Text("答對 \(session.correctCount) / \(session.items.count) 題 · 用時 \(formatClock(session.elapsedSec))")
                    if session.autoSubmitted { Text("時間到，已自動交卷").font(.caption).foregroundStyle(.orange) }
                    if !session.pendingShort.isEmpty {
                        Text("\(session.pendingShort.count) 題簡答題待自評").font(.callout).foregroundStyle(.orange)
                    }
                }
                .frame(maxWidth: .infinity).padding(24)
                .background(Color.cardBackground, in: RoundedRectangle(cornerRadius: 16))

                if !wrongIds.isEmpty {
                    Button {
                        app.startQuizAfterDismiss(QuizRequest(title: "模擬考錯題", questionIds: wrongIds.shuffled(), isReview: true))
                    } label: { Text("練習 \(wrongIds.count) 題錯題").frame(maxWidth: .infinity) }
                        .buttonStyle(.borderedProminent).controlSize(.large)
                }

                ForEach(Array(session.items.enumerated()), id: \.offset) { i, item in
                    ExamItemCard(number: i + 1, item: item, session: session)
                }
            }
            .padding()
        }
        .navigationTitle("模擬考成績")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button { app.exam = nil } label: { Image(systemName: "xmark") }.accessibilityLabel("關閉")
            }
        }
    }
}

struct ExamItemCard: View {
    let number: Int
    let item: ExamItem
    let session: ExamSession

    var body: some View {
        let q = item.question
        let c = session.correctOf(item)
        let color: Color = c == true ? .correct : c == false ? .wrong : .orange
        let order = session.order(for: q)
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("第 \(number) 題 · \(q.chapter)").font(.caption).foregroundStyle(.secondary)
                if item.flagged { Image(systemName: "flag.fill").foregroundStyle(.orange).font(.caption) }
                Spacer()
                Text(c == true ? "✓ 正確" : c == false ? (item.answered ? "✗ 錯誤" : "未作答") : "待自評")
                    .font(.caption.bold()).foregroundStyle(color)
            }
            Text(q.stem)
            Text("你的答案：" + userAnswer(q, order: order)).font(.callout).foregroundStyle(color)
            AnswerReveal(question: q, order: order)
            if q.type == .short && item.answered {
                HStack {
                    Button("我答錯了") { session.gradeShort(q, false) }.buttonStyle(.bordered)
                        .tint(session.selfGrades[q.id] == false ? Color.wrong : .secondary)
                    Button("我答對了") { session.gradeShort(q, true) }.buttonStyle(.bordered)
                        .tint(session.selfGrades[q.id] == true ? Color.correct : .secondary)
                }
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(color.opacity(0.4)))
    }

    private func userAnswer(_ q: Question, order: [Int]) -> String {
        switch q.type {
        case .fill, .short:
            let t = session.text(q)
            return t.isBlankText ? "（未作答）" : t
        case .trueFalse:
            return session.selected[q.id]?.first.map { q.options[$0] } ?? "（未作答）"
        default:
            let s = (session.selected[q.id] ?? []).sorted { OptionShuffle.displayLetter($0, order) < OptionShuffle.displayLetter($1, order) }
            return s.isEmpty ? "（未作答）" : s.map { "(\(OptionShuffle.displayLetter($0, order))) \(q.options[$0])" }.joined(separator: "、")
        }
    }
}
