import SwiftUI
import CramCore

struct WrongBookView: View {
    @Environment(AppModel.self) private var app
    @Environment(Library.self) private var lib
    @State private var open: Set<Int64> = []

    var body: some View {
        NavigationStack {
            let wrong = lib.wrongQuestions
            Group {
                if wrong.isEmpty {
                    ContentUnavailableView("錯題本是空的", systemImage: "checkmark.seal",
                                           description: Text("答錯的題目會自動收進來；錯題連續答對 \(lib.settings.masteryThreshold) 次後自動移出。"))
                } else {
                    List {
                        let byBank = Dictionary(grouping: wrong, by: \.bankId)
                        ForEach(lib.banks.filter { byBank[$0.id] != nil }) { b in
                            Section("\(b.name)（\(byBank[b.id]?.count ?? 0)）") {
                                ForEach(byBank[b.id] ?? []) { q in
                                    QuestionDisclosure(question: q, isOpen: open.contains(q.id),
                                                       subtitle: "\(q.chapter) · 答錯 \(q.wrongCount) 次") {
                                        if open.contains(q.id) { open.remove(q.id) } else { open.insert(q.id) }
                                    }
                                    .swipeActions {
                                        Button { lib.setInWrongBook(q.id, false) } label: { Label("移出", systemImage: "checkmark") }.tint(.green)
                                    }
                                }
                            }
                        }
                    }
                    .safeAreaInset(edge: .bottom) {
                        Button {
                            app.startQuiz(QuizRequest(title: "錯題複習", questionIds: wrong.map(\.id).shuffled(), isReview: true))
                        } label: { Label("開始複習（\(wrong.count) 題）", systemImage: "play.fill").frame(maxWidth: .infinity) }
                            .buttonStyle(.borderedProminent).controlSize(.large).padding().background(.bar)
                    }
                }
            }
            .navigationTitle("錯題本")
        }
    }
}
