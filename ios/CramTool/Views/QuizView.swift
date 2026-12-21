import SwiftUI
import CramCore

/// 刷題：一題一題作答，立即看對錯與解析
struct QuizView: View {
    @Bindable var session: QuizSession
    @Environment(AppModel.self) private var app
    @Environment(Library.self) private var lib
    @State private var confirmExit = false

    var body: some View {
        NavigationStack {
            Group {
                if session.finished {
                    QuizResultView(session: session)
                } else if let q = session.current {
                    question(q)
                } else {
                    ContentUnavailableView("沒有題目", systemImage: "questionmark.folder")
                        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("關閉") { app.quiz = nil } } }
                }
            }
        }
        .onDisappear { session.abandon() }
    }

    private func question(_ q: Question) -> some View {
        let live = lib.question(q.id) ?? q
        return ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("\(q.chapter) · \(q.type.label)").font(.subheadline).foregroundStyle(.tint)
                Text(q.stem).font(.title3).fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("stem")
                answerArea(for: q)
                if session.revealed { FeedbackCard(session: session, question: q) }
            }
            .padding()
        }
        .safeAreaInset(edge: .bottom) { bottomBar(q).padding().background(.bar) }
        .navigationTitle("\(session.index + 1) / \(session.questions.count)")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button { if session.records.isEmpty && !session.revealed { app.quiz = nil } else { confirmExit = true } } label: {
                    Image(systemName: "xmark")
                }
                .accessibilityLabel("結束")
                .accessibilityIdentifier("closeQuiz")
            }
            ToolbarItemGroup(placement: .primaryAction) {
                Button { lib.setInWrongBook(q.id, !live.inWrongBook) } label: {
                    Image(systemName: live.inWrongBook ? "bookmark.fill" : "bookmark")
                        .foregroundStyle(live.inWrongBook ? Color.wrong : Color.accentColor)
                }
                .accessibilityLabel(live.inWrongBook ? "移出錯題本" : "加入錯題本")
                Button { lib.setStarred(q.id, !live.starred) } label: {
                    Image(systemName: live.starred ? "star.fill" : "star").foregroundStyle(live.starred ? .yellow : Color.accentColor)
                }
                .accessibilityLabel(live.starred ? "取消收藏" : "收藏")
            }
        }
        .safeAreaInset(edge: .top, spacing: 0) {
            ProgressView(value: Double(session.index), total: Double(max(session.questions.count, 1)))
                .padding(.horizontal)
        }
        .alert("結束本次練習？", isPresented: $confirmExit) {
            Button("繼續作答", role: .cancel) {}
            Button("結束") {
                if session.records.isEmpty && !session.revealed { app.quiz = nil } else { session.finishEarly() }
            }
        } message: { Text("已作答的題目會保留紀錄。") }
    }

    @ViewBuilder
    private func answerArea(for q: Question) -> some View {
        switch q.type {
        case .single, .multiple, .trueFalse:
            VStack(spacing: 10) {
                ForEach(Array(session.order(for: q).enumerated()), id: \.offset) { display, i in
                    OptionRow(
                        letter: q.type == .trueFalse ? (i == 0 ? "O" : "X") : OptionShuffle.displayLetter(i, session.order(for: q)),
                        text: q.options[i],
                        selected: session.selected.contains(i),
                        revealed: session.revealed,
                        isAnswer: q.correctIndices.contains(i),
                        multi: q.type == .multiple
                    ) { session.toggleOption(i) }
                    .accessibilityIdentifier("option-\(display)")
                }
                if q.type == .multiple && !session.revealed {
                    Text("複選題：選出所有正確的選項").font(.caption).foregroundStyle(.secondary)
                }
            }
        case .fill:
            TextField("你的答案", text: $session.input)
                .textFieldStyle(.roundedBorder)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .disabled(session.revealed)
                .onSubmit { if session.canSubmit { session.submit() } }
                .accessibilityIdentifier("fillInput")
        case .short:
            TextEditor(text: $session.input)
                .frame(minHeight: 120)
                .padding(6)
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color(.separator)))
                .overlay(alignment: .topLeading) {
                    if session.input.isEmpty {
                        Text("在這裡寫下你的答案（可留空，看答案後自評）").foregroundStyle(.tertiary).padding(12).allowsHitTesting(false)
                    }
                }
                .disabled(session.revealed)
        }
    }

    @ViewBuilder
    private func bottomBar(_ q: Question) -> some View {
        VStack(spacing: 8) {
            if !session.revealed {
                Button { session.submit() } label: {
                    Text(q.type == .short ? "看答案" : "確認答案").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .disabled(!session.canSubmit)
                .accessibilityIdentifier("submitAnswer")
            } else {
                if q.type == .short || q.type == .fill {
                    HStack {
                        Button { session.judge(false) } label: { Text("我答錯了").frame(maxWidth: .infinity) }
                            .buttonStyle(.bordered).tint(session.correct == false ? Color.wrong : .secondary)
                        Button { session.judge(true) } label: { Text("我答對了").frame(maxWidth: .infinity) }
                            .buttonStyle(.bordered).tint(session.correct == true ? Color.correct : .secondary)
                    }
                }
                Button { session.next() } label: {
                    Text(session.correct == nil ? "請先自評對錯" : session.isLast ? "完成" : "下一題").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .disabled(session.correct == nil)
                .accessibilityIdentifier("nextQuestion")
            }
        }
        .controlSize(.large)
    }
}

struct OptionRow: View {
    let letter: String
    let text: String
    let selected: Bool
    let revealed: Bool
    let isAnswer: Bool
    let multi: Bool
    let action: () -> Void

    var body: some View {
        let (border, bg): (Color, Color) = {
            if revealed && isAnswer { return (.correct, Color.correct.opacity(0.12)) }
            if revealed && selected { return (.wrong, Color.wrong.opacity(0.12)) }
            if selected { return (.accentColor, Color.accentColor.opacity(0.12)) }
            return (Color(.separator), .clear)
        }()
        let strong = selected || (revealed && isAnswer)
        Button(action: action) {
            HStack(spacing: 12) {
                Text(letter)
                    .font(.headline)
                    .foregroundStyle(strong ? .white : .secondary)
                    .frame(width: 32, height: 32)
                    .background(strong ? border : Color(.tertiarySystemFill), in: multi ? AnyShape(RoundedRectangle(cornerRadius: 6)) : AnyShape(Circle()))
                Text(text).foregroundStyle(.primary).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                if revealed && isAnswer { Image(systemName: "checkmark").foregroundStyle(Color.correct).bold() }
                else if revealed && selected { Image(systemName: "xmark").foregroundStyle(Color.wrong).bold() }
            }
            .padding(12)
            .background(bg, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(border, lineWidth: strong ? 2 : 1))
            .contentShape(RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.plain)
        .disabled(revealed)
        .accessibilityLabel(text)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

struct FeedbackCard: View {
    let session: QuizSession
    let question: Question

    var body: some View {
        let c = session.correct
        let color: Color = c == true ? .correct : c == false ? .wrong : .accentColor
        VStack(alignment: .leading, spacing: 8) {
            Text(c == true ? "答對了！" : c == false ? "答錯了" : "參考答案")
                .font(.headline).foregroundStyle(color)
            if question.type == .short || question.type == .fill || c == false {
                AnswerTextView(question: question, order: session.optionOrder[question.id])
            }
            if !question.explanation.isBlankText {
                Text("解析").font(.subheadline.weight(.semibold)).padding(.top, 4)
                Text(explanationText(question, order: session.optionOrder[question.id]))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
        .background(color.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(color.opacity(0.5)))
    }
}

struct QuizResultView: View {
    let session: QuizSession
    @Environment(AppModel.self) private var app
    @State private var open: Set<Int64> = []

    var body: some View {
        let total = session.records.count
        let right = session.rightCount
        let wrong = session.wrongRecords
        let req = session.request
        ScrollView {
            VStack(spacing: 14) {
                VStack(spacing: 8) {
                    Text(total == 0 ? "—" : "\(Int((Double(right) * 100 / Double(total)).rounded()))%")
                        .font(.system(size: 56, weight: .bold, design: .rounded)).foregroundStyle(.tint)
                    Text("答對 \(right) / \(total) 題").font(.title3)
                    if req.isReview && session.masteredCount > 0 {
                        Text("🎉 \(session.masteredCount) 題已熟練，移出錯題本").foregroundStyle(Color.correct)
                    }
                    if total < session.questions.count {
                        Text("（提前結束，共 \(session.questions.count) 題）").font(.caption).foregroundStyle(.secondary)
                    }
                }
                .frame(maxWidth: .infinity)
                .padding(24)
                .background(Color.cardBackground, in: RoundedRectangle(cornerRadius: 16))

                if let noteId = req.lessonNoteId {
                    Button { app.lessonAdvance = noteId; app.quiz = nil } label: { Text("繼續下一節 →").frame(maxWidth: .infinity) }
                        .buttonStyle(.borderedProminent).accessibilityIdentifier("nextSection")
                }
                if !wrong.isEmpty {
                    let redo = QuizRequest(title: "重做錯題", questionIds: wrong.map(\.question.id).shuffled(), isReview: true, lessonNoteId: req.lessonNoteId)
                    Button { app.startQuizAfterDismiss(redo) } label: { Text("重做這 \(wrong.count) 題錯題").frame(maxWidth: .infinity) }
                        .buttonStyle(.bordered)
                }
                Button {
                    var r = req; r.questionIds = req.questionIds.shuffled()
                    app.startQuizAfterDismiss(r)
                } label: { Text("同一批題目再刷一次").frame(maxWidth: .infinity) }
                    .buttonStyle(.bordered)

                if !wrong.isEmpty {
                    Text("本次錯題").font(.headline).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 8)
                    ForEach(wrong, id: \.question.id) { r in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(r.question.chapter).font(.caption).foregroundStyle(.secondary)
                            Text(r.question.stem)
                            AnswerReveal(question: r.question, order: session.optionOrder[r.question.id])
                        }
                        .padding()
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.cardBackground, in: RoundedRectangle(cornerRadius: 12))
                    }
                }
            }
            .controlSize(.large)
            .padding()
        }
        .navigationTitle("練習結果")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button { app.quiz = nil } label: { Image(systemName: "xmark") }
                    .accessibilityLabel("關閉").accessibilityIdentifier("closeResult")
            }
        }
    }
}
